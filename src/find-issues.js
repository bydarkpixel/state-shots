import { roundDown } from './contrast.js';

const FEWEST_CHANGED_PIXELS = 4;

/** WCAG exempts disabled controls, so they never have issues. */
export function findIssues(state, cell) {
    if (state === 'disabled') {
        return [];
    }

    const issues = [];

    if (isTooFaint(cell.text)) {
        issues.push({ type: 'text-contrast', message: `text contrast ${describeContrast(cell.text)}` });
    }

    if (isTooFaint(cell.icon) && !isIconDecorative(cell)) {
        issues.push({ type: 'icon-contrast', message: `icon contrast ${describeContrast(cell.icon)}` });
    }

    if (state === 'focus' && cell.changed < FEWEST_CHANGED_PIXELS) {
        issues.push({ type: 'no-focus', message: 'nothing changes on keyboard focus' });
    }

    return issues;
}

export function isTooFaint(contrast) {
    return contrast !== null && contrast.ratio < contrast.need;
}

/** For WCAG an icon next to text is decoration, so only icon-only controls can fail. */
export function isIconDecorative({ text, note }) {
    return text !== null || note !== null;
}

function describeContrast({ ratio, need }) {
    return `${roundDown(ratio, 2)}, needs ${need}`;
}
