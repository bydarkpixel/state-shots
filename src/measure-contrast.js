import { SCALE } from './browser.js';
import { REQUIRED_CONTRAST } from './contrast.js';
import { decodeImage, measureIconContrast, measureTextContrast } from './image.js';

/**
 * Measures the control on the screen, not from its CSS. Two extra shots are compared: one without the text,
 * and one where the text colour fills the place of the text and the icons are hidden.
 */
export async function measureContrast(page, selector, clip, takeShot) {
    const targets = await page.evaluate((args) => window.__stateShots.prepareRepaint(args), { selector, clip });
    const contrast = { text: null, icon: null, note: targets.note };

    try {
        if (targets.texts.length > 0 || targets.icons.length > 0) {
            const withoutText = await takeRepaintedShot(page, 'without-text', takeShot);
            const textColor = await takeRepaintedShot(page, 'text-color', takeShot);

            contrast.text = findWorstText(targets.texts, { textColor, background: withoutText });
            contrast.icon = findWorstIcon(targets.icons, { withIcon: withoutText, withoutIcon: textColor });
        }
    } finally {
        await page.evaluate(() => window.__stateShots.repaint('off'));
    }

    return contrast;
}

async function takeRepaintedShot(page, mode, takeShot) {
    await page.evaluate((name) => window.__stateShots.repaint(name), mode);

    return decodeImage(await takeShot({ isFast: true }));
}

function findWorstText(texts, images) {
    const measured = texts.map(({ sample, isLarge, rects }) => ({
        ratio: measureTextContrast(images, rects, SCALE),
        need: isLarge ? REQUIRED_CONTRAST.largeText : REQUIRED_CONTRAST.text,
        sample,
    }));

    return findWorst(measured);
}

function findWorstIcon(iconRects, images) {
    const measured = iconRects.map((rect) => ({
        ratio: measureIconContrast(images, rect, SCALE),
        need: REQUIRED_CONTRAST.icon,
    }));

    return findWorst(measured);
}

function findWorst(measured) {
    const [worst = null] = measured
        .filter(({ ratio }) => ratio !== null)
        .toSorted((a, b) => a.ratio / a.need - b.ratio / b.need);

    return worst;
}
