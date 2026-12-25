import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stateShots } from '../src/index.js';

const fixture = fileURLToPath(new URL('./page.html', import.meta.url));
const browser = process.env.STATE_SHOTS_BROWSER || '';
const out = mkdtempSync(join(tmpdir(), 'state-shots-'));
let data;
const control = (id) => data.pages[0].controls.find((c) => c.name.includes(`#${id}`));
const cell = (id, state = 'rest', theme = 'light') => control(id).themes[theme][state];
const near = (actual, expected, by = 0.15) => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not close to ${expected}`);
const types = (c) => c.issues.map((i) => i.type);

before(async () => { data = await stateShots([pathToFileURL(fixture).href], { out, browser, max: 50, wait: 0, themeClass: 'night' }); });

test('solid colours', () => { near(cell('good').text.ratio, 21); assert.deepEqual(types(cell('good')), []); near(cell('oklch').text.ratio, 21); });
test('4.48 fails, not rounded up', () => { near(cell('grey').text.ratio, 4.48, 0.01); assert.deepEqual(types(cell('grey')), ['text-contrast']); });
test('text that disappears on hover', () => { near(cell('hover', 'hover').text.ratio, 1); assert.deepEqual(types(cell('hover')), []); assert.deepEqual(types(cell('hover', 'hover')), ['text-contrast']); });
test('missing focus style', () => { assert.deepEqual(types(cell('nofocus', 'focus')), ['no-focus']); assert.deepEqual(types(cell('good', 'focus')), []); });
test('transparent colour and opacity', () => { near(cell('alpha').text.ratio, 3.95); near(cell('fade').text.ratio, 3.95); });
test('gradient takes the worst area', () => assert.ok(cell('grad').text.ratio < 2));
test('gradient text is left for the eye', () => { assert.equal(cell('clip').text, null); assert.equal(cell('clip').note, 'gradient text'); assert.deepEqual(cell('clip').issues, []); });
test('screen reader text is ignored', () => { near(cell('sr').text.ratio, 21); assert.equal(cell('sr').text.sample, 'Shown'); });
test('large text needs 3', () => { near(cell('big').text.ratio, 3.54); assert.deepEqual(types(cell('big')), []); });
test('icon-only button', () => { assert.deepEqual(types(cell('icon')), ['icon-contrast']); near(cell('icon', 'hover').icon.ratio, 21); });
test('pressed state', () => assert.deepEqual(types(cell('press', 'active')), ['text-contrast']));
test('hover of a parent group', () => near(cell('child', 'hover').text.ratio, 1));
test('disabled is shown but not judged', () => { near(cell('off', 'disabled').text.ratio, 1.6); assert.deepEqual(cell('off', 'disabled').issues, []); assert.equal(control('xss').themes.light.disabled, undefined); });
test('placeholder and select', () => { near(cell('hint').text.ratio, 2.32); assert.ok(cell('native').text.ratio > 10, String(cell('native').text.ratio)); });
test('both ways to switch the theme', () => {
  assert.deepEqual(types(cell('theme', 'rest', 'light')), []);
  assert.deepEqual(types(cell('theme', 'rest', 'dark')), ['text-contrast']);
  near(cell('cls', 'rest', 'light').text.ratio, 21);
  near(cell('cls', 'rest', 'dark').text.ratio, 1);
});
test('same looks are grouped, hidden controls are left out', () => {
  const twins = data.pages[0].controls.filter((c) => c.name === 'button.t');
  assert.equal(twins.length, 1);
  assert.equal(twins[0].count, 2);
  assert.ok(!data.pages[0].controls.some((c) => c.label === 'Never'));
});
test('report files exist and page text cannot inject markup', () => {
  for (const f of ['index.html', 'report.json', 'sheet.png', cell('good').file]) assert.ok(existsSync(join(out, f)), f);
  assert.ok(!readFileSync(join(out, 'index.html'), 'utf8').includes('<img src=x'));
});
test('forced transitions do not blur the numbers', () => { near(cell('slow').text.ratio, 4.54); near(cell('ease', 'hover').text.ratio, 21); });
test('placeholder hidden behind a floating label', () => { assert.equal(cell('float').text, null); assert.deepEqual(types(cell('float')), []); near(cell('float', 'focus').text.ratio, 2.85); });
