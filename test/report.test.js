import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { stateShots } from '../src/index.js';
import { assertClose, browser, createOutputFolder, fixturePath } from './support.js';

const folder = createOutputFolder();
let controls;

before(async () => {
    const report = await stateShots([pathToFileURL(fixturePath('page.html')).href], {
        out: folder,
        browser,
        max: 50,
        wait: 0,
        themeClass: 'night',
    });

    controls = report.pages[0].controls;
});

function getControl(id) {
    return controls.find((control) => control.name.includes(`#${id}`));
}

function getCell(id, state = 'rest', theme = 'light') {
    return getControl(id).themes[theme][state];
}

function assertIssues(cell, expectedTypes) {
    assert.deepEqual(
        cell.issues.map((issue) => issue.type),
        expectedTypes,
    );
}

test('solid colours', () => {
    assertClose(getCell('good').text.ratio, 21);
    assertIssues(getCell('good'), []);
    assertClose(getCell('oklch').text.ratio, 21);
});

test('4.48 fails, not rounded up', () => {
    assertClose(getCell('grey').text.ratio, 4.48, 0.01);
    assertIssues(getCell('grey'), ['text-contrast']);
});

test('text that disappears on hover', () => {
    assertIssues(getCell('hover'), []);
    assertClose(getCell('hover', 'hover').text.ratio, 1);
    assertIssues(getCell('hover', 'hover'), ['text-contrast']);
});

test('missing focus style', () => {
    assertIssues(getCell('nofocus', 'focus'), ['no-focus']);
    assertIssues(getCell('good', 'focus'), []);
});

test('transparent colour and opacity', () => {
    assertClose(getCell('alpha').text.ratio, 3.95);
    assertClose(getCell('fade').text.ratio, 3.95);
});

test('gradient takes the worst area', () => {
    assert.ok(getCell('grad').text.ratio < 2);
});

test('gradient text is left for the eye', () => {
    const cell = getCell('clip');

    assert.equal(cell.text, null);
    assert.equal(cell.note, 'gradient text');
    assertIssues(cell, []);
});

test('screen reader text is ignored', () => {
    const { text } = getCell('sr');

    assertClose(text.ratio, 21);
    assert.equal(text.sample, 'Shown');
});

test('large text needs 3', () => {
    assertClose(getCell('big').text.ratio, 3.54);
    assertIssues(getCell('big'), []);
});

test('icon-only button', () => {
    assertIssues(getCell('icon'), ['icon-contrast']);
    assertClose(getCell('icon', 'hover').icon.ratio, 21);
});

test('pressed state', () => {
    assertIssues(getCell('press', 'active'), ['text-contrast']);
});

test('hover of a parent group', () => {
    assertClose(getCell('child', 'hover').text.ratio, 1);
});

test('disabled is shown but not judged', () => {
    assertClose(getCell('off', 'disabled').text.ratio, 1.6);
    assertIssues(getCell('off', 'disabled'), []);
    assert.equal(getCell('xss', 'disabled'), undefined);
});

test('placeholder and select', () => {
    assertClose(getCell('hint').text.ratio, 2.32);
    assert.ok(getCell('native').text.ratio > 10);
});

test('both ways to switch the theme', () => {
    assertIssues(getCell('theme', 'rest', 'light'), []);
    assertIssues(getCell('theme', 'rest', 'dark'), ['text-contrast']);
    assertClose(getCell('cls', 'rest', 'light').text.ratio, 21);
    assertClose(getCell('cls', 'rest', 'dark').text.ratio, 1);
});

test('same looks are grouped, hidden controls are left out', () => {
    const twins = controls.filter((control) => control.name === 'button.t');

    assert.equal(twins.length, 1);
    assert.equal(twins[0].count, 2);
    assert.ok(!controls.some((control) => control.label === 'Never'));
});

test('report files exist and page text cannot inject markup', () => {
    for (const file of ['index.html', 'report.json', 'sheet.png', getCell('good').file]) {
        assert.ok(existsSync(join(folder, file)), file);
    }

    assert.ok(!readFileSync(join(folder, 'index.html'), 'utf8').includes('<img src=x'));
});

test('forced transitions do not blur the numbers', () => {
    assertClose(getCell('slow').text.ratio, 4.54);
    assertClose(getCell('ease', 'hover').text.ratio, 21);
});

test('placeholder hidden behind a floating label', () => {
    assert.equal(getCell('float').text, null);
    assertIssues(getCell('float'), []);
    assertClose(getCell('float', 'focus').text.ratio, 2.85);
});
