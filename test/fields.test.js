import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertClose, checkHtml } from './support.js';

test('the gradient beside the label of a submit field does not count', async () => {
    const { controls } = await checkHtml(`<style>
            input {
                display: block; width: 600px; height: 50px; margin: 10px; border: 0; font: 16px sans-serif; color: #fff;
                background: linear-gradient(90deg, #fff 0 20%, #003 35% 65%, #fff 80%);
            }
            .left { text-align: left; background: linear-gradient(90deg, #003 0 20%, #fff 30%) }
            .right { text-align: end; background: linear-gradient(90deg, #fff 70%, #003 80%) }
            .bad { background: linear-gradient(90deg, #003 45%, #fff 50%) }
        </style>
        <input type="submit" value="Send">
        <input type="submit" value="Send" class="left">
        <input type="submit" value="Send" class="right">
        <input type="submit" value="Send" class="bad">`);
    const [center, left, right, bad] = controls.map(({ themes }) => themes.light.rest.text.ratio);

    assertClose(center, 19.9, 0.5);
    assertClose(left, 19.9, 0.5);
    assertClose(right, 19.9, 0.5);
    assert.ok(bad < 2, `${bad} is too high`);
});
