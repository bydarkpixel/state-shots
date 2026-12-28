import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stateShots } from '../src/index.js';

/** Set STATE_SHOTS_BROWSER to run the tests with a certain browser. */
export const browser = process.env.STATE_SHOTS_BROWSER ?? '';

export function fixturePath(name) {
    return fileURLToPath(new URL(`./${name}`, import.meta.url));
}

export function createOutputFolder() {
    return mkdtempSync(join(tmpdir(), 'state-shots-'));
}

/** Checks a small page that is given as HTML and returns its part of the report. */
export async function checkHtml(html, options) {
    const { pages } = await stateShots([`data:text/html,${encodeURIComponent(`<!doctype html>${html}`)}`], {
        out: createOutputFolder(),
        browser,
        wait: 0,
        themes: ['light'],
        states: ['rest'],
        ...options,
    });

    return pages[0];
}

export function assertClose(actual, expected, tolerance = 0.15) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);
}
