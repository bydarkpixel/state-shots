import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertClose, checkHtml } from './support.js';

const STYLE = `<style>
    body { background: #fff }
    button { font: 16px sans-serif; color: #111; background: #eee; border: 0; padding: 12px }
    .dark { display: none; color: #333; background: #222 }
    @media (prefers-color-scheme: dark) {
        body { background: #111 }
        .light { display: none }
        .dark { display: inline-block }
        #faint { color: #ccc }
    }
</style>`;

test('a control that is visible in one theme is checked in that theme only', async () => {
    const html = `${STYLE}<button>Always</button><button class="light">Sun</button><button class="dark">Moon</button>`;
    const { controls, warnings } = await checkHtml(html, { themes: ['light', 'dark'], states: ['rest', 'focus'] });
    const [always, sun, moon] = controls;

    assert.deepEqual(Object.keys(always.themes), ['light', 'dark']);
    assert.deepEqual(Object.keys(sun.themes), ['light']);
    assert.deepEqual(Object.keys(moon.themes), ['dark']);
    assertClose(moon.themes.dark.rest.text.ratio, 1.26);
    assert.equal(moon.themes.dark.rest.issues.length, 1);
    assert.deepEqual(warnings.toSorted(), [
        '"Moon" was not found in the light theme.',
        '"Sun" was not found in the dark theme.',
    ]);
});

test('controls that look the same only in the light theme are both checked', async () => {
    const html = `${STYLE}<button>Good</button><button id="faint">Faint</button><button>Good too</button>`;
    const { controls } = await checkHtml(html, { themes: ['light', 'dark'] });

    assert.deepEqual(
        controls.map(({ label, count }) => [label, count]),
        [
            ['Good', 2],
            ['Faint', 1],
        ],
    );
    assert.equal(controls[1].themes.dark.rest.issues.length, 1);
});
