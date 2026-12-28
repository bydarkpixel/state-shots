import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkHtml } from './support.js';

const STYLE = `<style>
    body { background: #fff }
    button, input { font: 16px sans-serif; color: #111; background: #eee; border: 1px solid #555; padding: 12px }
    input::placeholder { color: #ccc }
</style>`;

function icon(attributes) {
    return `<svg width="20" height="20"><rect width="20" height="20" ${attributes} /></svg>`;
}

test('a faint control is not taken for a twin of a readable one with the same class', async () => {
    const pairs = {
        opacity: ['<button>Good</button>', '<button style="opacity: 0.25">Faint</button>'],
        'opacity of a parent': ['<button>Good</button>', '<div style="opacity: 0.25"><button>Faint</button></div>'],
        'colour of a child': [
            '<button><span>Good</span></button>',
            '<button><span style="color: #ccc">Faint</span></button>',
        ],
        'background of a child': [
            '<button><span>Good</span></button>',
            '<button><span style="background: #222">Faint</span></button>',
        ],
        icon: [
            `<button aria-label="Good">${icon('fill="#111"')}</button>`,
            `<button aria-label="Faint">${icon('fill="#ddd"')}</button>`,
        ],
        placeholder: ['<input value="Good">', '<input placeholder="Faint">'],
    };

    for (const [name, pair] of Object.entries(pairs)) {
        const { controls } = await checkHtml(STYLE + pair.join(''));
        const labelsWithIssues = controls
            .filter(({ themes }) => themes.light.rest.issues.length > 0)
            .map(({ label }) => label);

        assert.deepEqual(labelsWithIssues, ['Faint'], name);
    }
});

test('controls that differ only in words are still shown once', async () => {
    const { controls } = await checkHtml(`${STYLE}
        <button>${icon('fill="#111"')} <span>One</span></button>
        <button>${icon('fill="#111"')} <span>Two</span> <span>words</span> <span hidden>and more</span></button>
        <select><option>One</option></select>
        <select><option disabled style="color: #999">Choose</option><option selected>Two</option></select>`);

    assert.deepEqual(
        controls.map(({ count }) => count),
        [2, 2],
    );
});
