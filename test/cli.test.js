import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { main, readArgs } from '../src/cli.js';
import { ratio } from '../src/contrast.js';

const fixture = fileURLToPath(new URL('./page.html', import.meta.url));
const browser = process.env.STATE_SHOTS_BROWSER || '';
const out = mkdtempSync(join(tmpdir(), 'state-shots-cli-'));
const near = (actual, expected, by) => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not close to ${expected}`);

test('formula matches WCAG', () => {
  near(ratio([0, 0, 0], [255, 255, 255]), 21, 0.001);
  near(ratio([0x77, 0x77, 0x77], [255, 255, 255]), 4.478, 0.001);
});
test('arguments', async () => {
  assert.deepEqual(readArgs(['example.com', '--states', 'hover,rest']).options.states, ['rest', 'hover']);
  assert.equal(readArgs(['localhost:3000']).urls[0], 'http://localhost:3000');
  assert.equal(readArgs([fixture]).urls[0], pathToFileURL(fixture).href);
  assert.throws(() => readArgs(['nope.html']), /not a web address/);
  assert.throws(() => readArgs(['example.com', '--states', 'glow']), /got "glow"/);
  assert.throws(() => readArgs(['example.com', '--max', '0']), /whole number/);
});
test('--fail sets the exit code', async () => {
  const run = (id, ...more) => main([fixture, '--select', id, '--out', join(out, `${id.slice(1)}${more.length}`), '--themes', 'light', '--states', 'rest', '--browser', browser, ...more]);
  assert.deepEqual(await Promise.all([run('#grey', '--fail'), run('#grey'), run('#good', '--fail')]), [1, 0, 0]);
});
