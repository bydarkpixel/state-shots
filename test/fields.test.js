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

test('fields that show a text without a value are measured', async () => {
    const { controls, warnings } = await checkHtml(`<style>
            input, select { font: 16px sans-serif; color: #ddd; background: #fff; border: 1px solid #555; padding: 12px }
        </style>
        <select><option value="">Choose country</option><option>Slovakia</option></select>
        <input type="date">
        <input type="time">
        <input type="month">
        <input type="week">
        <input type="datetime-local">
        <input type="submit">
        <input type="reset">`);
    const cells = controls.map(({ themes }) => themes.light.rest);

    assert.deepEqual(
        cells.map(({ text }) => text?.sample),
        [
            'Choose country',
            'empty date',
            'empty time',
            'empty month',
            'empty week',
            'empty datetime-local',
            'Submit',
            'Reset',
        ],
    );

    for (const { text, issues } of cells) {
        assertClose(text.ratio, 1.35, 0.02);
        assert.equal(issues.length, 1);
    }

    assert.deepEqual(warnings, []);
});

test('fields without any style of the page are measured too', async () => {
    const { controls } = await checkHtml(`
        <select><option value="">Choose</option></select><input type="date"><input type="submit"><input type="time">`);

    for (const { themes } of controls) {
        assert.ok(themes.light.rest.text.ratio > 15);
    }
});

test('fields that cannot be measured are left for the eye with a warning', async () => {
    const { controls, warnings } = await checkHtml(`
        <input type="file" name="file">
        <input type="image" name="picture" width="40" height="40">
        <select name="several" multiple><option>One</option></select>
        <select name="list" size="3"><option selected>One</option></select>
        <input type="submit" name="blank" value="">`);

    for (const { themes, name } of controls) {
        assert.equal(themes.light.rest.text, null, name);
        assert.equal(themes.light.rest.note, 'not measured', name);
    }

    assert.equal(controls.length, 5);
    assert.equal(warnings.length, 5);
    assert.match(warnings[0], /^"file" needs a check by eye in the light theme: not measured\.$/);
});

test('fields with nothing to read need no check', async () => {
    const { controls, warnings } = await checkHtml(`<style>
            .floating, .floating::placeholder { color: transparent }
        </style>
        <input>
        <textarea></textarea>
        <input type="checkbox">
        <input type="radio">
        <input type="range">
        <input type="color">
        <input class="floating" placeholder="Name">
        <input class="floating" type="date">`);

    for (const { themes, name } of controls) {
        assert.equal(themes.light.rest.text, null, name);
        assert.equal(themes.light.rest.note, null, name);
    }

    assert.equal(controls.length, 8);
    assert.deepEqual(warnings, []);
});
