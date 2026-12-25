import assert from 'node:assert/strict';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { stateShots } from '../src/index.js';
import { assertClose, browser, createOutputFolder, fixturePath } from './support.js';

const url = pathToFileURL(fixturePath('edge-cases.html')).href;
const folder = createOutputFolder();
let page;

before(async () => {
    mkdirSync(join(folder, 'shots'));
    writeFileSync(join(folder, 'shots', 'mine.txt'), '');
    writeFileSync(join(folder, 'shots', '9-9-light-rest.png'), '');

    const report = await stateShots([url], { out: folder, browser, wait: 0 });

    page = report.pages[0];
});

function getStates(name, theme = 'light') {
    return page.controls.find((control) => control.name.includes(name)).themes[theme];
}

function hasWarning(text) {
    return page.warnings.some((warning) => warning.includes(text));
}

test('the same button on another background is checked separately', () => {
    const [onWhite, onDark] = page.controls.filter((control) => control.name === 'button.ghost');

    assertClose(onWhite.themes.light.rest.text.ratio, 7.46);
    assertClose(onDark.themes.light.rest.text.ratio, 1.31);
});

test('a solid colour that ends with zero is not taken for transparent', () => {
    assertClose(getStates('#yellow').rest.text.ratio, 1.07);
});

test('controls that are already disabled have only that state and never fail', () => {
    for (const name of ['#native', '#inherited']) {
        const states = getStates(name);

        assert.deepEqual(Object.keys(states), ['disabled']);
        assertClose(states.disabled.text.ratio, 1.61);
        assert.deepEqual(states.disabled.issues, []);
    }
});

test('a picture button and a covered button are left for the eye', () => {
    assert.equal(getStates('#picture').rest.note, 'not measured');

    assert.equal(getStates('#covered').rest.note, 'covered');
    assert.deepEqual(getStates('#covered').focus.issues, []);
    assert.ok(hasWarning('is covered by div#cover'));
});

test('a control that disappears does not stop the check', () => {
    assert.deepEqual(getStates('#vanishing'), {});
    assert.ok(hasWarning('"Gone" was not found in the light theme'));
});

test('a control is still found after the page removes something before it', async () => {
    // Two controls share one window, so the first one is gone when the second one is checked.
    const { pages } = await stateShots([url], {
        out: createOutputFolder(),
        browser,
        wait: 0,
        select: '#vanishing, .buy',
        themes: ['light'],
    });
    const buy = pages[0].controls.find(({ label }) => label === 'Buy');

    assert.deepEqual(Object.keys(buy.themes.light), ['rest', 'hover', 'focus', 'active', 'disabled']);
    assert.ok(!pages[0].warnings.some((warning) => warning.includes('"Buy"')));
});

test('a different control in the same place is pointed out', () => {
    assert.ok(hasWarning('"Buy" reads "Promo" in the dark theme'));
});

test('files of the user survive', async () => {
    assert.ok(existsSync(join(folder, 'shots', 'mine.txt')));
    assert.ok(!existsSync(join(folder, 'shots', '9-9-light-rest.png')));

    const site = createOutputFolder();
    writeFileSync(join(site, 'index.html'), 'My site');

    await assert.rejects(stateShots([url], { out: site, browser }), /another index\.html/);
});
