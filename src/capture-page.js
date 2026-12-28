import { availableParallelism } from 'node:os';
import { openPage } from './browser.js';
import { captureControl } from './capture-control.js';

// A heavy page can load two processor cores per window.
const MAX_WINDOWS = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)));
const CONTROLS_WORTH_A_WINDOW = 6;

/** Finds the controls of one page and captures them in every theme, in several windows at once. */
export async function capturePage(browser, url, options, onProgress = () => {}) {
    const firstWindows = await waitForAll(options.themes.map((theme) => openPage(browser, url, theme, options)));
    const result = await discoverControls(firstWindows, url, options);
    const total = result.controls.length * options.themes.length;
    let done = 0;

    const windows = planWindows(result.controls, options.themes).map(async ({ theme, controls, isFirst }) => {
        const session = isFirst
            ? firstWindows[options.themes.indexOf(theme)]
            : await openPage(browser, url, theme, options);
        const warnings = [];

        try {
            await rememberControls(session.page, controls);

            for (const control of controls) {
                const isShown = theme in control.themes;
                const captured = isShown ? await captureControl(session, control, options.states) : { isMissing: true };

                if (isShown) {
                    control.themes[theme] = captured.cells ?? {};
                    control.isUnchecked ||= wasNotChecked(captured);
                }

                warnings.push(...describeTrouble(control, theme, captured));
                done++;
                onProgress(`${done}/${total}`);
            }
        } finally {
            await session.context.close();
        }

        return warnings;
    });

    result.warnings.push(...(await waitForAll(windows)).flat());

    return result;
}

/** Looks in every theme, because a control may be visible in only one of them. */
async function discoverControls(windows, url, options) {
    const controlsPerTheme = await waitForAll(
        windows.map(({ page }) => page.evaluate((selector) => window.__stateShots.discover(selector), options.select)),
    );
    const allControls = joinThemes(controlsPerTheme, options.themes);
    const differentControls = groupByLook(allControls);
    const controls = differentControls.slice(0, options.max);
    const warnings = [];

    if (differentControls.length > controls.length) {
        warnings.push(
            `Showing ${controls.length} of ${differentControls.length} different controls. Use --max to see more.`,
        );
    }

    return {
        url,
        controls,
        warnings,
        title: await windows[0].page.title(),
        total: allControls.length,
        looks: differentControls.length,
    };
}

/** A control in the same place of the page is the same control in every theme. */
function joinThemes(controlsPerTheme, themes) {
    const controlsByPath = new Map();

    for (const [index, theme] of themes.entries()) {
        for (const { look, ...control } of controlsPerTheme[index]) {
            const known = controlsByPath.get(control.path) ?? { ...control, looks: {} };

            known.looks[theme] = look;
            controlsByPath.set(control.path, known);
        }
    }

    return [...controlsByPath.values()];
}

/** Keeps one of the controls that look the same in every theme. */
function groupByLook(allControls) {
    const controlsByLook = new Map();

    for (const { looks, ...control } of allControls) {
        const look = JSON.stringify(looks);
        const twin = controlsByLook.get(look);

        if (twin) {
            twin.count++;
            continue;
        }

        controlsByLook.set(look, {
            ...control,
            count: 1,
            isUnchecked: false,
            themes: emptyThemes(Object.keys(looks)),
        });
    }

    return [...controlsByLook.values()];
}

function rememberControls(page, controls) {
    const selectors = controls.map(({ path }) => path);

    return page.evaluate((args) => window.__stateShots.remember(args), selectors);
}

/** Only the themes that show the control. Windows finish in any order, so the order is set in advance. */
function emptyThemes(themes) {
    return Object.fromEntries(themes.map((theme) => [theme, {}]));
}

/** Shares the controls of each theme between its windows. The first window of each theme is already open. */
function planWindows(controls, themes) {
    const allowed = Math.floor(MAX_WINDOWS / themes.length);
    const useful = Math.ceil(controls.length / CONTROLS_WORTH_A_WINDOW);
    const windowsPerTheme = Math.max(1, Math.min(allowed, useful));

    return themes.flatMap((theme) =>
        Array.from({ length: windowsPerTheme }, (_, windowIndex) => ({
            theme,
            isFirst: windowIndex === 0,
            controls: controls.filter((_control, index) => index % windowsPerTheme === windowIndex),
        })),
    );
}

/** Numbers of a covered or a moving control would be false, so there are none. */
function wasNotChecked({ isMissing, hasMoved, coveredBy }) {
    return Boolean(isMissing || hasMoved || coveredBy);
}

function describeTrouble(control, theme, captured) {
    const { isMissing, hasMoved, coveredBy, label } = captured;
    const note = findNote(captured);
    const name = `"${control.label || control.name}"`;
    const warnings = [];

    if (isMissing) {
        warnings.push(`${name} was not found in the ${theme} theme.`);
    }

    if (!isMissing && label !== control.label) {
        warnings.push(`${name} reads "${label}" in the ${theme} theme. Check that it is the same control.`);
    }

    if (hasMoved) {
        warnings.push(`${name} keeps moving or resizing by itself in the ${theme} theme, so it was not measured.`);
    }

    if (coveredBy) {
        warnings.push(
            `${name} is covered by ${coveredBy} in the ${theme} theme. Use --hide to remove the cover and measure it.`,
        );
    }

    if (note) {
        warnings.push(`${name} needs a check by eye in the ${theme} theme: ${note}.`);
    }

    return warnings;
}

/** Why the numbers are not complete. A control that moves or is covered has its own warning. */
function findNote({ cells = {}, hasMoved, coveredBy }) {
    if (hasMoved || coveredBy) {
        return null;
    }

    return Object.values(cells)
        .map(({ note }) => note)
        .find(Boolean);
}

/** Like Promise.all, but lets every window close before the first error is thrown. */
async function waitForAll(promises) {
    const results = await Promise.allSettled(promises);
    const failure = results.find(({ status }) => status === 'rejected');

    if (failure) {
        throw failure.reason;
    }

    return results.map(({ value }) => value);
}
