import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasIssues, listCells } from './cells.js';
import { renderReport } from './render-report.js';

const SHOT_NAME = /^\d+-\d+-(light|dark)-[a-z]+\.png$/;

/** Chromium cannot paint a taller picture. */
const TALLEST_SHEET = 16000;

/** Stops before the work starts if the folder has a page that is not our report. */
export function assertFolderIsFree(folder) {
    if (existsSync(join(folder, 'index.html')) && !existsSync(join(folder, 'report.json'))) {
        throw new Error(`"${folder}" already has another index.html. Choose a different folder with --out.`);
    }
}

export async function saveReport(browser, pages, options) {
    await saveShots(pages, options.out);

    const report = buildReport(pages, options);
    const htmlPath = join(options.out, 'index.html');

    await writeFile(join(options.out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    await writeFile(htmlPath, renderReport(report));
    await saveSheet(browser, htmlPath, join(options.out, 'sheet.png'));

    return report;
}

/** Writes each shot to its own file and leaves only the file name in the cell. */
async function saveShots(pages, folder) {
    const shotsFolder = join(folder, 'shots');

    await mkdir(shotsFolder, { recursive: true });
    await removeOldShots(shotsFolder);

    for (const [pageIndex, page] of pages.entries()) {
        for (const [controlIndex, control] of page.controls.entries()) {
            for (const { theme, state, cell } of listCells(control)) {
                cell.file = `shots/${pageIndex + 1}-${controlIndex + 1}-${theme}-${state}.png`;
                await writeFile(join(folder, cell.file), cell.png);
                delete cell.png;
            }
        }
    }
}

/** Removes only files with our names, because the user may keep other files there. */
async function removeOldShots(shotsFolder) {
    const names = await readdir(shotsFolder);

    await Promise.all(names.filter((name) => SHOT_NAME.test(name)).map((name) => rm(join(shotsFolder, name))));
}

function buildReport(pages, { select, states, themes, width, height }) {
    const controls = pages.flatMap((page) => page.controls);

    return {
        createdAt: new Date().toISOString(),
        options: { select, states, themes, width, height },
        summary: {
            controls: controls.length,
            problems: controls.filter(hasIssues).length,
            unchecked: controls.filter(({ isUnchecked }) => isUnchecked).length,
        },
        pages,
    };
}

/** Saves the report as one picture, without the filter. */
async function saveSheet(browser, htmlPath, imagePath) {
    const page = await browser.newPage({ viewport: { width: 1800, height: 900 } });

    await page.goto(pathToFileURL(htmlPath).href);
    await page.addStyleTag({ content: 'label { display: none !important; }' });

    const { width, height } = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
    }));
    const clip = { x: 0, y: 0, width, height: Math.min(height, TALLEST_SHEET) };

    await page.screenshot({ path: imagePath, fullPage: true, clip });
}
