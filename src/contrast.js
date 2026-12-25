import { PNG } from 'pngjs';

export const decode = (buffer) => PNG.sync.read(buffer);

const channel = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export const luminance = (r, g, b) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export const ratio = (a, b) => {
  const [x, y] = [luminance(...a), luminance(...b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const rgb = (png, i) => [png.data[i], png.data[i + 1], png.data[i + 2]];

/** Calls `visit(byteIndex)` for each pixel of a CSS-pixel rect inside the image. */
function eachPixel(png, rect, scale, visit) {
  const x0 = Math.max(0, Math.ceil(rect.x * scale));
  const y0 = Math.max(0, Math.ceil(rect.y * scale));
  const x1 = Math.min(png.width, Math.floor((rect.x + rect.width) * scale));
  const y1 = Math.min(png.height, Math.floor((rect.y + rect.height) * scale));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) visit((y * png.width + x) * 4);
}

const percentile = (values, p) => {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor(values.length * p))];
};

/**
 * Text contrast. `paint` has the text colour painted as solid boxes, `ground` has the text removed.
 * The 5th percentile is the worst real area of a gradient or photo, without single-pixel noise.
 */
export function textContrast(paint, ground, rects, scale) {
  const values = [];
  for (const rect of rects) eachPixel(ground, rect, scale, (i) => values.push(ratio(rgb(paint, i), rgb(ground, i))));
  return percentile(values, 0.05);
}

/** Icon contrast: only pixels that the icon paints count; soft edges are left out. */
export function iconContrast(shown, hidden, rect, scale) {
  const values = [];
  let area = 0;
  eachPixel(shown, rect, scale, (i) => {
    area++;
    const value = ratio(rgb(shown, i), rgb(hidden, i));
    if (value > 1.02) values.push(value);
  });
  if (!area) return null;
  return values.length < area * 0.005 ? 1 : percentile(values, 0.8);
}

/** Number of pixels that differ between two shots of the same size. */
export function changedPixels(a, b, tolerance = 8) {
  if (a.width !== b.width || a.height !== b.height) return Infinity;
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) > tolerance
      || Math.abs(a.data[i + 1] - b.data[i + 1]) > tolerance
      || Math.abs(a.data[i + 2] - b.data[i + 2]) > tolerance) count++;
  }
  return count;
}
