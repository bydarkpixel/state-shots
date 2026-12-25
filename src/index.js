import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { capturePage, DEFAULT_SELECTOR, launch, STATES } from './capture.js';
import { renderReport } from './report.js';

export { DEFAULT_SELECTOR, STATES };

export const DEFAULTS = {
  out: 'state-shots', select: DEFAULT_SELECTOR, states: STATES, themes: ['light', 'dark'], width: 1280, height: 900,
  max: 20, wait: 500, timeout: 45000, hide: [], css: '', themeClass: '', themeAttr: '', storage: '', browser: '',
};

/** Checks the pages, writes the report folder and returns the same data as report.json. */
export async function stateShots(urls, given = {}, log) {
  const options = { ...DEFAULTS, ...given };
  const browser = await launch(options.browser);
  try {
    const pages = [];
    for (const url of urls) pages.push(await capturePage(browser, url, options, log));

    const shots = join(options.out, 'shots');
    // Only our own subfolder is cleared, never the folder the user named.
    await rm(shots, { recursive: true, force: true });
    await mkdir(shots, { recursive: true });
    let problems = 0;
    let controls = 0;
    for (const [p, page] of pages.entries()) for (const [c, control] of page.controls.entries()) {
      controls++;
      let bad = false;
      for (const [theme, cells] of Object.entries(control.themes)) for (const [state, cell] of Object.entries(cells)) {
        cell.file = `shots/${p + 1}-${c + 1}-${theme}-${state}.png`;
        await writeFile(join(options.out, cell.file), cell.png);
        delete cell.png;
        bad ||= cell.issues.length > 0;
      }
      if (bad) problems++;
    }
    const { select, states, themes, width, height } = options;
    const data = { createdAt: new Date().toISOString(), options: { select, states, themes, width, height }, summary: { controls, problems }, pages };
    await writeFile(join(options.out, 'report.json'), `${JSON.stringify(data, null, 2)}\n`);
    await writeFile(join(options.out, 'index.html'), renderReport(data));

    const sheet = await browser.newPage({ viewport: { width: 1800, height: 900 } });
    await sheet.goto(pathToFileURL(join(options.out, 'index.html')).href);
    await sheet.addStyleTag({ content: 'label{display:none!important}' });
    await sheet.screenshot({ path: join(options.out, 'sheet.png'), fullPage: true });
    return data;
  } finally {
    await browser.close();
  }
}
