import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULTS, STATES, stateShots } from './index.js';

const HELP = `state-shots: see every control in every state, with measured contrast

Usage
  npx state-shots <url or html file> [more pages] [options]

What to check
  --select <css>        controls to check (default: links, buttons, fields)
  --states <list>       ${STATES.join(',')} (default: all)
  --themes <list>       light,dark (default: both)
  --max <n>             different controls per page (default: ${DEFAULTS.max})
  --width <px>          window width (default: ${DEFAULTS.width})

How the site switches theme (prefers-color-scheme always works)
  --theme-class <name>  class on <html> for the dark theme, for example: dark
  --theme-attr <name>   attribute on <html>, for example: data-theme
  --storage <key>       localStorage key that holds "light" or "dark"

Page setup
  --hide <css>          remove cookie banners and chat widgets (can repeat)
  --css <file>          extra CSS to add to the page
  --wait <ms>           pause after loading (default: ${DEFAULTS.wait})
  --browser <path>      browser program to use (default: found by itself)

Result
  --out <folder>        where to save (default: ${DEFAULTS.out})
  --fail                exit with code 1 when problems are found, for CI
  --help, --version
`;

const list = (value, allowed, name) => {
  const items = value.split(',').map((s) => s.trim()).filter(Boolean);
  const wrong = items.find((s) => !allowed.includes(s));
  if (wrong || !items.length) throw new Error(`--${name}: use ${allowed.join(', ')}${wrong ? ` (got "${wrong}")` : ''}`);
  return allowed.filter((s) => items.includes(s));
};

const number = (value, name, min) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name}: use a whole number from ${min} (got "${value}")`);
  return n;
};

const toUrl = (target) => {
  if (/^(https?|file):\/\//i.test(target)) return target;
  if (existsSync(target)) return pathToFileURL(resolve(target)).href;
  if (/^localhost(:|\/|$)|^127\.0\.0\.1(:|\/|$)/.test(target)) return `http://${target}`;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/|$)/.test(target) && !/\.html?$/i.test(target)) return `https://${target}`;
  throw new Error(`"${target}" is not a web address or an existing file`);
};

export function readArgs(argv) {
  const text = { type: 'string' };
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      select: text, states: text, themes: text, max: text, width: text, 'theme-class': text, 'theme-attr': text, storage: text,
      hide: { type: 'string', multiple: true }, css: text, wait: text, browser: text, out: text,
      fail: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    },
  });
  if (v.help || v.version) return { help: v.help, version: v.version };
  const options = {
    select: v.select, browser: v.browser, out: v.out, hide: v.hide, storage: v.storage,
    themeClass: v['theme-class'], themeAttr: v['theme-attr'],
    states: v.states && list(v.states, STATES, 'states'),
    themes: v.themes && list(v.themes, ['light', 'dark'], 'themes'),
    max: v.max && number(v.max, 'max', 1),
    width: v.width && number(v.width, 'width', 240),
    wait: v.wait && number(v.wait, 'wait', 0),
    css: v.css && readFileSync(v.css, 'utf8'),
  };
  for (const key of Object.keys(options)) if (options[key] === undefined) delete options[key];
  return { urls: positionals.map(toUrl), options, fail: Boolean(v.fail) };
}

export async function main(argv) {
  try {
    const { help, version, urls, options, fail } = readArgs(argv);
    if (version) {
      console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
      return 0;
    }
    if (help || !urls.length) {
      console.log(HELP);
      return help ? 0 : 2;
    }
    const live = process.stderr.isTTY;
    const data = await stateShots(urls, options, live ? (line) => process.stderr.write(`\r\x1b[K${line}`) : undefined);
    if (live) process.stderr.write('\r\x1b[K');

    for (const page of data.pages) {
      console.log(page.url);
      for (const warning of page.warnings) console.log(`  ! ${warning}`);
      if (!page.controls.length) console.log('  ! No visible controls matched. Try --select.');
      for (const control of page.controls) for (const [theme, cells] of Object.entries(control.themes)) for (const [state, cell] of Object.entries(cells)) {
        for (const issue of cell.issues) console.log(`  x ${control.label || control.name} [${theme}, ${state}]: ${issue.message}`);
      }
    }
    const { controls, problems } = data.summary;
    console.log(`\n${controls} controls checked, ${problems} with problems.`);
    console.log(`Report: ${resolve(options.out ?? DEFAULTS.out, 'index.html')}`);
    return fail && problems ? 1 : 0;
  } catch (error) {
    console.error(`state-shots: ${error.message}`);
    return 2;
  }
}
