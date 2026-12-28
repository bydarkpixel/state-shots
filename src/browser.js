import { chromium } from 'playwright-core';
import { installControlTools } from './in-page/controls.js';
import { installRepaintTools } from './in-page/repaint.js';

/** Image pixels per CSS pixel. */
export const SCALE = 2;

// The :not() part only adds weight, so that a site's own "transition: ... !important" loses.
const EVERY_ELEMENT = ['', '::before', '::after', '::placeholder'].map((part) => `*:not(#_#_#_)${part}`).join(',');

const FREEZE_CSS = `
    ${EVERY_ELEMENT} {
        transition: none !important;
        animation-duration: 0s !important;
        animation-delay: 0s !important;
    }

    * {
        scroll-behavior: auto !important;
        caret-color: transparent !important;
    }
`;

/** Uses a browser that is already on the computer, so nothing big is downloaded. */
export async function launchBrowser(executablePath) {
    if (executablePath) {
        return chromium.launch({ executablePath });
    }

    const failures = [];

    for (const options of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
        try {
            return await chromium.launch(options);
        } catch (error) {
            const [firstLine] = String(error.message).split('\n');
            failures.push(firstLine);
        }
    }

    throw new Error(
        'No browser found. Install Google Chrome, run "npx playwright-core install chromium", or pass --browser <path>.' +
            `\n  ${failures.join('\n  ')}`,
    );
}

/** Opens the page in its own window with the theme switched on and all motion stopped. */
export async function openPage(browser, url, theme, options) {
    const context = await browser.newContext({
        colorScheme: theme,
        reducedMotion: 'reduce',
        viewport: { width: options.width, height: options.height },
        deviceScaleFactor: SCALE,
        bypassCSP: true,
    });

    await context.addInitScript(installControlTools);
    await context.addInitScript(installRepaintTools);

    if (options.storage) {
        await context.addInitScript(storeTheme, { key: options.storage, theme });
    }

    const page = await context.newPage();
    const invalidSelector = await page.evaluate(findInvalidSelector, options.hide);

    if (invalidSelector !== undefined) {
        throw new Error(`--hide: "${invalidSelector}" is not a valid CSS selector`);
    }

    const response = await page.goto(url, { waitUntil: 'load', timeout: options.timeout });

    if (response && !response.ok()) {
        throw new Error(`${url} answered ${response.status()}`);
    }

    await page.evaluate(switchTheme, { theme, className: options.themeClass, attribute: options.themeAttr });
    await page.addStyleTag({ content: buildPageCss(options) });
    await page.evaluate(() => window.__stateShots.scrollThroughPage());
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    await page.waitForTimeout(options.wait);

    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');

    return { context, page, cdp };
}

function buildPageCss({ hide, css }) {
    const hideCss = hide.length > 0 ? `${hide.join(',')} { display: none !important; }` : '';

    return [FREEZE_CSS, hideCss, css].join('\n');
}

/** Runs inside the page. One invalid selector would switch off the whole rule in the page CSS. */
function findInvalidSelector(selectors) {
    return selectors.find((selector) => {
        try {
            new CSSStyleSheet().insertRule(`${selector} { display: none; }`);

            return false;
        } catch {
            return true;
        }
    });
}

/** Runs inside the page. */
function storeTheme({ key, theme }) {
    try {
        localStorage.setItem(key, theme);
    } catch {
        // The page does not allow storage.
    }
}

/** Runs inside the page. */
function switchTheme({ theme, className, attribute }) {
    if (className) {
        document.documentElement.classList.toggle(className, theme === 'dark');
    }

    if (attribute) {
        document.documentElement.setAttribute(attribute, theme);
    }
}
