import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stateShots } from '../src/index.js';

const browser = process.env.STATE_SHOTS_BROWSER || '';
const out = mkdtempSync(join(tmpdir(), 'state-shots-moving-'));
const near = (actual, expected, by = 0.15) => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not close to ${expected}`);

test('late content moves the button; a button that never stops is not judged', async () => {
  const page = pathToFileURL(fileURLToPath(new URL('./moving.html', import.meta.url))).href;
  const moving = await stateShots([page], { out, browser, wait: 0, themes: ['light'], states: ['rest', 'hover'] });
  const [late, restless] = moving.pages[0].controls;
  near(late.themes.light.rest.text.ratio, 21);
  near(late.themes.light.hover.text.ratio, 21);
  assert.equal(restless.themes.light.rest.note, 'changes by itself');
  assert.deepEqual(restless.themes.light.rest.issues, []);
  assert.equal(moving.pages[0].warnings.length, 1);
});
