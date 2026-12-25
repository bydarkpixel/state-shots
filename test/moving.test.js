import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { stateShots } from '../src/index.js';
import { assertClose, browser, createOutputFolder, fixturePath } from './support.js';

test('late content moves the button; a button that never stops is not judged', async () => {
    const { pages } = await stateShots([pathToFileURL(fixturePath('moving.html')).href], {
        out: createOutputFolder(),
        browser,
        wait: 0,
        themes: ['light'],
        states: ['rest', 'hover'],
    });
    const [late, restless] = pages[0].controls;

    assertClose(late.themes.light.rest.text.ratio, 21);
    assertClose(late.themes.light.hover.text.ratio, 21);

    assert.equal(restless.themes.light.rest.note, 'changes by itself');
    assert.deepEqual(restless.themes.light.rest.issues, []);
    assert.equal(pages[0].warnings.length, 1);
});
