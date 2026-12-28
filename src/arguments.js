import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULTS, STATES, THEMES } from './options.js';

export const HELP = `state-shots: see every control in every state, with measured contrast

Usage
  npx state-shots <url or html file> [more pages] [options]

What to check
  --select <css>        controls to check (default: links, buttons, fields)
  --states <list>       ${STATES.join(',')} (default: all)
  --themes <list>       ${THEMES.join(',')} (default: both)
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
  --fail                for CI: exit with code 1 when problems are found,
                        2 when a control could not be checked
  --help, --version
`;

const ARGUMENTS = {
    select: { type: 'string' },
    states: { type: 'string' },
    themes: { type: 'string' },
    max: { type: 'string' },
    width: { type: 'string' },
    'theme-class': { type: 'string' },
    'theme-attr': { type: 'string' },
    storage: { type: 'string' },
    hide: { type: 'string', multiple: true },
    css: { type: 'string' },
    wait: { type: 'string' },
    browser: { type: 'string' },
    out: { type: 'string' },
    fail: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' },
};

/** The computer itself, a private network, or a name kept for development. They rarely have a certificate. */
const LOCAL_HOSTS = [
    /^([\w-]+\.)*localhost$/i,
    /^([\w-]+\.)+test$/i,
    /^0\.0\.0\.0$/,
    /^127(\.\d+){3}$/,
    /^10(\.\d+){3}$/,
    /^192\.168(\.\d+){2}$/,
    /^172\.(1[6-9]|2\d|3[01])(\.\d+){2}$/,
    /^\[::1\]$/,
];

export function readArguments(argv) {
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: ARGUMENTS });

    if (values.help || values.version) {
        return { help: values.help, version: values.version };
    }

    const options = {
        select: values.select,
        states: parseList('states', values.states, STATES),
        themes: parseList('themes', values.themes, THEMES),
        max: parseWholeNumber('max', values.max, 1),
        width: parseWholeNumber('width', values.width, 240),
        themeClass: values['theme-class'],
        themeAttr: values['theme-attr'],
        storage: values.storage,
        hide: values.hide,
        css: values.css && readFileSync(values.css, 'utf8'),
        wait: parseWholeNumber('wait', values.wait, 0),
        browser: values.browser,
        out: values.out,
    };

    return {
        urls: positionals.map(toUrl),
        options: withoutUndefined(options),
        fail: Boolean(values.fail),
    };
}

/** Returns the chosen items in the order of the allowed ones. */
function parseList(name, value, allowed) {
    if (value === undefined) {
        return undefined;
    }

    const items = value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    const unknownItem = items.find((item) => !allowed.includes(item));

    if (unknownItem) {
        throw new Error(`--${name}: use ${allowed.join(', ')} (got "${unknownItem}")`);
    }

    if (items.length === 0) {
        throw new Error(`--${name}: use ${allowed.join(', ')}`);
    }

    return allowed.filter((item) => items.includes(item));
}

function parseWholeNumber(name, value, min) {
    if (value === undefined) {
        return undefined;
    }

    const number = Number(value);

    if (value.trim() === '' || !Number.isInteger(number) || number < min) {
        throw new Error(`--${name}: use a whole number from ${min} (got "${value}")`);
    }

    return number;
}

function toUrl(target) {
    if (/^(https?|file):\/\//i.test(target)) {
        return target;
    }

    if (existsSync(target)) {
        return pathToFileURL(resolve(target)).href;
    }

    if (isLocalAddress(target)) {
        return `http://${target}`;
    }

    const isDomain = /^[\w-]+(\.[\w-]+)+(:\d+)?(\/|$)/.test(target);
    const isHtmlFile = /\.html?$/i.test(target);

    if (isDomain && !isHtmlFile) {
        return `https://${target}`;
    }

    throw new Error(`"${target}" is not a web address or an existing file`);
}

function isLocalAddress(target) {
    const [, host] = target.match(/^(\[[\da-f:]+\]|[\w.-]+)(:\d+)?([/?#]|$)/i) ?? [];

    return LOCAL_HOSTS.some((pattern) => pattern.test(host));
}

function withoutUndefined(object) {
    return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}
