import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HELP, readArguments } from './arguments.js';
import { listCells } from './cells.js';
import { stateShots } from './index.js';
import { DEFAULTS } from './options.js';

const CLEAR_LINE = '\r\x1b[K';

const EXIT_CODE = { ok: 0, problemsFound: 1, error: 2 };

/** Runs the command and returns its exit code. */
export async function main(argv) {
    try {
        return await run(readArguments(argv));
    } catch (error) {
        console.error(`state-shots: ${error.message}`);

        return EXIT_CODE.error;
    }
}

async function run({ help, version, urls, options, fail }) {
    if (version) {
        console.log(readVersion());

        return EXIT_CODE.ok;
    }

    if (help) {
        console.log(HELP);

        return EXIT_CODE.ok;
    }

    if (urls.length === 0) {
        console.log(HELP);

        return EXIT_CODE.error;
    }

    const { pages, summary } = await runWithProgress(urls, options);

    pages.forEach(printPage);
    console.log(`\n${summary.controls} controls found, ${summary.problems} with problems.`);

    if (summary.unchecked > 0) {
        console.log(`${summary.unchecked} could not be checked, so the result is not complete. See the warnings.`);
    }

    console.log(`Report: ${resolve(options.out ?? DEFAULTS.out, 'index.html')}`);

    return fail ? getExitCode(pages, summary) : EXIT_CODE.ok;
}

/** A wrong selector or a cookie banner over the page must not look like a clean result. */
function getExitCode(pages, summary) {
    if (pages.some(({ controls }) => controls.length === 0)) {
        return EXIT_CODE.error;
    }

    if (summary.problems > 0) {
        return EXIT_CODE.problemsFound;
    }

    return summary.unchecked > 0 ? EXIT_CODE.error : EXIT_CODE.ok;
}

function readVersion() {
    const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');

    return JSON.parse(manifest).version;
}

/** Shows a counter while the pages are checked, but only to a person, not in a log file. */
async function runWithProgress(urls, options) {
    if (!process.stderr.isTTY) {
        return stateShots(urls, options);
    }

    try {
        return await stateShots(urls, options, (progress) => process.stderr.write(CLEAR_LINE + progress));
    } finally {
        process.stderr.write(CLEAR_LINE);
    }
}

function printPage({ url, warnings, controls }) {
    console.log(url);
    warnings.forEach((warning) => console.log(`  ! ${warning}`));

    if (controls.length === 0) {
        console.log('  ! No visible controls matched. Try --select.');
    }

    controls.forEach(printIssues);
}

function printIssues(control) {
    for (const { theme, state, cell } of listCells(control)) {
        for (const issue of cell.issues) {
            console.log(`  x ${control.label || control.name} [${theme}, ${state}]: ${issue.message}`);
        }
    }
}
