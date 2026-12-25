import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Set STATE_SHOTS_BROWSER to run the tests with a certain browser. */
export const browser = process.env.STATE_SHOTS_BROWSER ?? '';

export function fixturePath(name) {
    return fileURLToPath(new URL(`./${name}`, import.meta.url));
}

export function createOutputFolder() {
    return mkdtempSync(join(tmpdir(), 'state-shots-'));
}

export function assertClose(actual, expected, tolerance = 0.15) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);
}
