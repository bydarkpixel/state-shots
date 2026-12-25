import { launchBrowser } from './browser.js';
import { capturePage } from './capture-page.js';
import { DEFAULTS } from './options.js';
import { assertFolderIsFree, saveReport } from './save-report.js';

export { DEFAULTS, STATES, THEMES } from './options.js';

/** Checks the pages, writes the report folder and returns the same data as report.json. */
export async function stateShots(urls, givenOptions = {}, onProgress) {
    const options = { ...DEFAULTS, ...givenOptions };

    assertFolderIsFree(options.out);

    const browser = await launchBrowser(options.browser);

    try {
        const pages = [];

        for (const url of urls) {
            pages.push(await capturePage(browser, url, options, onProgress));
        }

        return await saveReport(browser, pages, options);
    } finally {
        await browser.close();
    }
}
