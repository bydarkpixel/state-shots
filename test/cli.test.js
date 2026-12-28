import assert from 'node:assert/strict';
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
