import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { readArguments } from '../src/arguments.js';
import { main } from '../src/cli.js';
import { stateShots } from '../src/index.js';
import { browser, createOutputFolder, fixturePath } from './support.js';

const fixture = fixturePath('page.html');

test('arguments', () => {
    assert.deepEqual(readArguments(['example.com', '--states', 'hover,rest']).options.states, ['rest', 'hover']);
    assert.equal(readArguments(['localhost:3000']).urls[0], 'http://localhost:3000');
    assert.equal(readArguments([fixture]).urls[0], pathToFileURL(fixture).href);

    assert.throws(() => readArguments(['nope.html']), /not a web address/);
    assert.throws(() => readArguments(['example.com', '--states', 'glow']), /got "glow"/);
    assert.throws(() => readArguments(['example.com', '--max', '0']), /whole number/);
    assert.throws(() => readArguments(['example.com', '--max=']), /whole number/);
    assert.throws(() => readArguments(['example.com', '--states=']), /--states: use rest/);
});

test('local addresses open via http, all others via https', () => {
    const localAddresses = [
        'localhost?x=1',
        'localhost/a#b',
        'shop.localhost:3000',
        'my-app.test',
        'api.my-app.test/a?x=1',
        '0.0.0.0:3000',
        '127.0.0.2',
        '10.0.0.5:8080',
        '172.16.0.1',
        '172.31.255.1/a',
        '192.168.1.5:3000',
        '[::1]:3000',
    ];
    const publicAddresses = [
        'example.com',
        'test.com',
        'localhost.com',
        '172.32.0.1',
        '10.0.0.5.example.com',
        '8.8.8.8',
    ];

    assert.deepEqual(
        readArguments(localAddresses).urls,
        localAddresses.map((address) => `http://${address}`),
    );
    assert.deepEqual(
        readArguments(publicAddresses).urls,
        publicAddresses.map((address) => `https://${address}`),
    );
});

test('--fail sets the exit code', async () => {
    const folder = createOutputFolder();

    function check(name, selector, ...flags) {
        const limits = ['--themes', 'light', '--states', 'rest'];

        return main([
            fixture,
            '--select',
            selector,
            '--out',
            join(folder, name),
            '--browser',
            browser,
            ...limits,
            ...flags,
        ]);
    }

    const exitCodes = await Promise.all([
        check('problem-with-fail', '#grey', '--fail'),
        check('problem-without-fail', '#grey'),
        check('no-problem', '#good', '--fail'),
        check('no-controls', '#wrong', '--fail'),
    ]);

    assert.deepEqual(exitCodes, [1, 0, 0, 2]);
});

test('an invalid --hide selector is named and does not switch off the others', async () => {
    function check(...hide) {
        return stateShots([pathToFileURL(fixture).href], {
            out: createOutputFolder(),
            browser,
            wait: 0,
            select: '#good, #grey, #hover',
            themes: ['light'],
            states: ['rest'],
            hide,
        });
    }

    for (const selector of ['..oops', '[class*=chat', '']) {
        await assert.rejects(check('#grey', selector), {
            message: `--hide: "${selector}" is not a valid CSS selector`,
        });
    }

    const { pages } = await check('#grey', '#nope, #hover::before, #hover');

    assert.deepEqual(
        pages[0].controls.map(({ label }) => label),
        ['Good'],
    );
});

test('--fail does not pass when a control could not be checked', async (context) => {
    const folder = createOutputFolder();
    const page = join(folder, 'page.html');
    const log = context.mock.method(console, 'log', () => {});

    function check(html, ...flags) {
        writeFileSync(page, `<!doctype html><style>button { position: relative; color: #000 }</style>${html}`);

        return main([page, '--out', join(folder, 'report'), '--browser', browser, '--wait', '0', ...flags]);
    }

    const cover = '<div style="position: fixed; inset: 0; background: #0008">Cookies</div>';
    const coverInDarkTheme = `<style>@media (prefers-color-scheme: light) { div { display: none } }</style>${cover}`;
    const partialCover = '<div style="position: fixed; inset: 100px 0 0; background: #0008">Cookies</div>';
    const button = '<button>Buy</button>';
    const lowButton = '<button class="low" style="position: fixed; top: 300px">Cart</button>';
    const faintButton = '<button style="color: #eee; background: #fff">Faint</button>';
    const picture = '<button><img alt="Logo" width="20" height="20"></button>';
    const states = ['--states', 'rest'];

    assert.equal(await check(button + cover, '--fail', ...states), 2, 'covered');
    assert.ok(
        log.mock.calls.some(({ arguments: [line] }) => line.startsWith('1 could not be checked')),
        'the reason is printed',
    );
    assert.match(readFileSync(join(folder, 'report', 'index.html'), 'utf8'), /1 could not be checked/);

    assert.equal(await check(button + cover, ...states), 0, 'covered, without --fail');
    assert.equal(await check(button + coverInDarkTheme, '--fail', ...states), 2, 'covered in one theme');
    assert.equal(await check(button + lowButton + partialCover, '--fail', ...states), 2, 'one of two is covered');
    assert.equal(await check(faintButton + lowButton + partialCover, '--fail', ...states), 1, 'a problem comes first');
    assert.equal(await check(button + cover, '--fail', '--hide', 'div', ...states), 0, 'the cover is hidden');
    assert.equal(await check(button + picture, '--fail', ...states), 0, 'only a check by eye is left');
    assert.equal(await check('<button disabled>Sold</button>', '--fail', ...states), 0, 'a disabled control is exempt');
});
