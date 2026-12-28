import { availableParallelism } from 'node:os';
import { openPage } from './browser.js';
import { captureControl } from './capture-control.js';

// A heavy page can load two processor cores per window.
const MAX_WINDOWS = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)));
const CONTROLS_WORTH_A_WINDOW = 6;

/** Finds the controls of one page and captures them in every theme, in several windows at once. */
export async function capturePage(browser, url, options, onProgress = () => {}) {
    const firstWindow = await openPage(browser, url, options.themes[0], options);
    const result = await discoverControls(firstWindow, url, options);
    const total = result.controls.length * options.themes.length;
    let done = 0;

    const windows = planWindows(result.controls, options.themes).map(async ({ theme, controls }, index) => {
        const session = index === 0 ? firstWindow : await openPage(browser, url, theme, options);
        const warnings = [];

        try {
            await rememberControls(session.page, controls);

            for (const control of controls) {
                const captured = await captureControl(session, control, options.states);

                control.themes[theme] = captured.cells ?? {};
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

async function discoverControls({ context, page }, url, options) {
    try {
        const { total, looks, controls } = await page.evaluate((args) => window.__stateShots.discover(args), {
            selector: options.select,
            max: options.max,
        });
        const warnings = [];

        if (looks > controls.length) {
            warnings.push(`Showing ${controls.length} of ${looks} different controls. Use --max to see more.`);
        }

        return {
            url,
            controls: controls.map((control) => ({ ...control, themes: emptyThemes(options.themes) })),
            warnings,
            title: await page.title(),
            total,
            looks,
        };
    } catch (error) {
        await context.close();

        throw error;
    }
}

function rememberControls(page, controls) {
    const selectors = controls.map(({ path }) => path);

    return page.evaluate((args) => window.__stateShots.remember(args), selectors);
}

/** Windows finish in any order, so the order of the themes is set in advance. */
function emptyThemes(themes) {
    return Object.fromEntries(themes.map((theme) => [theme, {}]));
}

/** Shares the controls of each theme between its windows. The first window has the first theme. */
function planWindows(controls, themes) {
    const allowed = Math.floor(MAX_WINDOWS / themes.length);
    const useful = Math.ceil(controls.length / CONTROLS_WORTH_A_WINDOW);
    const windowsPerTheme = Math.max(1, Math.min(allowed, useful));

    return themes.flatMap((theme) =>
        Array.from({ length: windowsPerTheme }, (_, windowIndex) => ({
            theme,
            controls: controls.filter((_control, index) => index % windowsPerTheme === windowIndex),
        })),
    );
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
