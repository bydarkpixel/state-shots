import { SCALE } from './browser.js';
import { findIssues } from './find-issues.js';
import { countChangedPixels, decodeImage } from './image.js';
import { measureContrast } from './measure-contrast.js';
import { statesToVisit, withState } from './states.js';

const MARGIN = 14;
const SMALLEST_CLIP = 4;
const MAX_ATTEMPTS = 3;
const MAX_STEADY_CHECKS = 25;
const STEADY_CHECKS_NEEDED = 2;
const STEADY_CHECK_PAUSE = 80;

/**
 * Takes a shot of the control in each state and measures it.
 * A control that moves meanwhile gives false numbers, so it is captured again.
 */
export async function captureControl(session, control, requestedStates) {
    try {
        return await captureSteadily(session, control, requestedStates);
    } catch (error) {
        // The page may remove a control at any moment. Every other error is real.
        if (await locate(session.page, control.path)) {
            throw error;
        }

        return { isMissing: true };
    }
}

async function captureSteadily(session, control, requestedStates) {
    let result;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        result = await captureStates(session, control, requestedStates);

        if (!result.hasMoved) {
            break;
        }
    }

    if (result.hasMoved) {
        leaveForTheEye(result.cells, 'changes by itself');
    } else if (result.coveredBy) {
        leaveForTheEye(result.cells, 'covered');
    }

    return result;
}

/** Keeps the shots but drops the numbers, because they would be false. */
function leaveForTheEye(cells, note) {
    for (const cell of Object.values(cells)) {
        Object.assign(cell, { text: null, icon: null, note, issues: [] });
    }
}

async function captureStates(session, control, requestedStates) {
    const { page } = session;
    const spot = await scrollToControl(page, control.path);

    if (!spot) {
        return { isMissing: true };
    }

    const clip = getClip(spot.box, page.viewportSize());

    if (clip.width < SMALLEST_CLIP || clip.height < SMALLEST_CLIP) {
        return { isMissing: true };
    }

    const { label, coveredBy } = spot;
    const cells = {};
    let restImage = null;

    for (const state of statesToVisit(spot, requestedStates)) {
        const { cell, image } = await withState(session, spot, state, () =>
            captureCell(session, { spot, clip, state, restImage }),
        );

        restImage ??= image;

        if (requestedStates.includes(state)) {
            cells[state] = cell;
        }

        await waitForRepaint(page);
        const spotNow = await locate(page, control.path);

        if (!spotNow) {
            return { isMissing: true };
        }

        if (hasMoved(spot.box, spotNow.box)) {
            return { cells, label, coveredBy, hasMoved: true };
        }
    }

    return { cells, label, coveredBy };
}

async function captureCell({ page, cdp }, { spot, clip, state, restImage }) {
    const takeShot = ({ isFast }) => takeScreenshot(cdp, clip, spot.scroll, isFast);

    await waitForRepaint(page);

    const png = await takeShot({ isFast: false });
    const image = decodeImage(png);
    const cell = {
        png,
        width: clip.width,
        height: clip.height,
        changed: restImage && countChangedPixels(restImage, image),
        ...(await measureContrast(page, spot.path, clip, takeShot)),
    };

    cell.issues = findIssues(state, cell);

    return { cell, image };
}

/** Scrolls to the control and waits until late content stops pushing it around. */
async function scrollToControl(page, selector) {
    let spot = await locate(page, selector, { shouldScroll: true });
    let steadyChecks = 0;

    for (let check = 0; spot && check < MAX_STEADY_CHECKS && steadyChecks < STEADY_CHECKS_NEEDED; check++) {
        await page.waitForTimeout(STEADY_CHECK_PAUSE);

        const nextSpot = await locate(page, selector, { shouldScroll: true });
        const isSteady = nextSpot && !hasMoved(spot.box, nextSpot.box);

        steadyChecks = isSteady ? steadyChecks + 1 : 0;
        spot = nextSpot;
    }

    return spot;
}

function locate(page, selector, { shouldScroll = false } = {}) {
    return page.evaluate((args) => window.__stateShots.locate(args), { selector, shouldScroll });
}

function hasMoved(before, after) {
    return ['x', 'y', 'width', 'height'].some((side) => Math.abs(before[side] - after[side]) > 1);
}

/** The part of the window to take: the control with a margin, so that outlines and shadows fit in. */
function getClip(box, viewport) {
    const x = Math.max(0, Math.floor(box.x - MARGIN));
    const y = Math.max(0, Math.floor(box.y - MARGIN));
    const right = Math.min(viewport.width, Math.ceil(box.x + box.width + MARGIN));
    const bottom = Math.min(viewport.height, Math.ceil(box.y + box.height + MARGIN));

    return { x, y, width: right - x, height: bottom - y };
}

async function takeScreenshot(cdp, clip, scroll, isFast) {
    const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        optimizeForSpeed: isFast,
        clip: { ...clip, x: clip.x + scroll.x, y: clip.y + scroll.y, scale: SCALE },
    });

    return Buffer.from(data, 'base64');
}

function waitForRepaint(page) {
    return page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
}
