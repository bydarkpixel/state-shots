export const STATES = ['rest', 'hover', 'focus', 'active', 'disabled'];

export const THEMES = ['light', 'dark'];

const DEFAULT_SELECTOR = [
    'a[href]',
    'button',
    '[role="button"]',
    'input',
    'select',
    'textarea',
    'summary',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

export const DEFAULTS = {
    out: 'state-shots',
    select: DEFAULT_SELECTOR,
    states: STATES,
    themes: THEMES,
    width: 1280,
    height: 900,
    max: 20,
    wait: 500,
    timeout: 45000,
    hide: [],
    css: '',
    themeClass: '',
    themeAttr: '',
    storage: '',
    browser: '',
};
