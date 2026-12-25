/** The lowest contrast that WCAG 2.2 level AA accepts (1.4.3 for text, 1.4.11 for icons). */
export const REQUIRED_CONTRAST = { text: 4.5, largeText: 3, icon: 3 };

function linearize(channel) {
    const value = channel / 255;

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance([red, green, blue]) {
    return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

export function contrastRatio(firstColor, secondColor) {
    const first = luminance(firstColor);
    const second = luminance(secondColor);

    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Rounds down, never up: 4.499 must not read as a passing 4.5. */
export function roundDown(value, digits) {
    const factor = 10 ** digits;

    return Math.floor(value * factor) / factor;
}
