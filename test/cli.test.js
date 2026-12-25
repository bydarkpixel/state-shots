import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { readArguments } from '../src/arguments.js';
import { main } from '../src/cli.js';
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
