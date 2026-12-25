import { PNG } from 'pngjs';
import { contrastRatio } from './contrast.js';

const BYTES_PER_PIXEL = 4;
const COLOR_TOLERANCE = 8;
const FAINTEST_ICON_CONTRAST = 1.02;
const SMALLEST_ICON_SHARE = 0.005;

export function decodeImage(buffer) {
    return PNG.sync.read(buffer);
}

function colorAt(image, offset) {
    return [image.data[offset], image.data[offset + 1], image.data[offset + 2]];
}

/** Compares two images inside a rect given in CSS pixels and returns one contrast ratio per image pixel. */
function contrastPerPixel(firstImage, secondImage, rect, scale) {
    const left = Math.max(0, Math.ceil(rect.x * scale));
    const top = Math.max(0, Math.ceil(rect.y * scale));
    const right = Math.min(firstImage.width, Math.floor((rect.x + rect.width) * scale));
    const bottom = Math.min(firstImage.height, Math.floor((rect.y + rect.height) * scale));
    const ratios = [];

    for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
            const offset = (y * firstImage.width + x) * BYTES_PER_PIXEL;
            ratios.push(contrastRatio(colorAt(firstImage, offset), colorAt(secondImage, offset)));
        }
    }

    return ratios;
}

function percentile(values, share) {
    if (values.length === 0) {
        return null;
    }

    const sorted = values.toSorted((a, b) => a - b);

    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

/**
 * Compares the text colour, painted as solid boxes, with the background behind the text.
 * The 5th percentile is the worst real area of a gradient or photo, without single-pixel noise.
 */
export function measureTextContrast({ textColor, background }, rects, scale) {
    const ratios = rects.flatMap((rect) => contrastPerPixel(textColor, background, rect, scale));

    return percentile(ratios, 0.05);
}

/** Compares shots with and without the icon. Only pixels that the icon paints count, without its soft edges. */
export function measureIconContrast({ withIcon, withoutIcon }, rect, scale) {
    const ratios = contrastPerPixel(withIcon, withoutIcon, rect, scale);

    if (ratios.length === 0) {
        return null;
    }

    const paintedRatios = ratios.filter((ratio) => ratio > FAINTEST_ICON_CONTRAST);

    if (paintedRatios.length < ratios.length * SMALLEST_ICON_SHARE) {
        return 1;
    }

    return percentile(paintedRatios, 0.8);
}

export function countChangedPixels(before, after) {
    let count = 0;

    for (let offset = 0; offset < before.data.length; offset += BYTES_PER_PIXEL) {
        const colorAfter = colorAt(after, offset);
        const hasChanged = colorAt(before, offset).some(
            (channel, index) => Math.abs(channel - colorAfter[index]) > COLOR_TOLERANCE,
        );

        if (hasChanged) {
            count++;
        }
    }

    return count;
}
