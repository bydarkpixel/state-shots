/**
 * Adds functions for finding controls to the inspected page.
 * The browser gets this function as text, so it must not use anything from outside.
 */
export function installControlTools() {
    const SMALLEST_SIZE = 8;
    const LONGEST_LABEL = 60;
    const MAX_SCROLL_STEPS = 60;

    const knownControls = new Map();

    /** Finds the visible controls and keeps one of each look. */
    function discover({ selector, max }) {
        const controlsByLook = new Map();
        const visibleControls = [...document.querySelectorAll(selector)].filter(isVisible);

        for (const element of visibleControls) {
            const look = describeLook(element);
            const twin = controlsByLook.get(look);

            if (twin) {
                twin.count++;
                continue;
            }

            controlsByLook.set(look, {
                path: getSelector(element),
                label: getLabel(element),
                name: getName(element, 2),
                count: 1,
            });
        }

        return {
            total: visibleControls.length,
            looks: controlsByLook.size,
            controls: [...controlsByLook.values()].slice(0, max),
        };
    }

    function isVisible(element) {
        const { width, height, left, right, bottom } = element.getBoundingClientRect();
        const isTooSmall = width < SMALLEST_SIZE || height < SMALLEST_SIZE;
        const isOutsidePage = right <= 0 || left >= innerWidth || bottom + scrollY <= 0;

        if (isTooSmall || isOutsidePage) {
            return false;
        }

        return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    }

    /** Controls with the same description look the same at rest. */
    function describeLook(element) {
        const style = getComputedStyle(element);

        return [
            element.localName,
            element.type,
            getClassName(element),
            isDisabled(element),
            Boolean(element.innerText?.trim()),
            element.matches(':placeholder-shown'),
            describeBackdrop(element.parentElement),
            getOpacity(element),
            style.color,
            style.backgroundColor,
            style.backgroundImage,
            style.borderColor,
            style.borderRadius,
            style.fontSize,
            style.fontWeight,
            ...describeContent(element),
        ].join('|');
    }

    /** The different looks of the texts and icons inside, without repeats: a longer text is not another look. */
    function describeContent(control) {
        const looks = [control, ...control.querySelectorAll('*')].filter(isPainted).map((element) => {
            const { color, fill, stroke, fontSize, fontWeight } = getComputedStyle(element);

            return [color, fill, stroke, fontSize, fontWeight, getOpacity(element), describeBackdrop(element)].join(
                ' ',
            );
        });

        return [...new Set(looks)].sort();
    }

    /** True for an element with its own text and for every part of an icon. */
    function isPainted(element) {
        const hasOwnText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());

        return (
            (hasOwnText || element instanceof SVGElement) &&
            element.localName !== 'option' &&
            element.checkVisibility({ visibilityProperty: true })
        );
    }

    /** Opacity multiplies on the way down, so the parents count too. */
    function getOpacity(element) {
        let opacity = 1;

        for (let current = element; current; current = current.parentElement) {
            opacity *= Number(getComputedStyle(current).opacity);
        }

        return opacity;
    }

    /** The background of the element, or the one that shows through it. */
    function describeBackdrop(element) {
        for (let current = element; current; current = current.parentElement) {
            const { backgroundColor, backgroundImage } = getComputedStyle(current);

            if (backgroundColor !== 'rgba(0, 0, 0, 0)' || backgroundImage !== 'none') {
                return `${backgroundColor} ${backgroundImage}`;
            }
        }

        return '';
    }

    /** True also for a control inside a disabled fieldset. */
    function isDisabled(element) {
        return element.matches(':disabled, [aria-disabled="true"]');
    }

    function getSelector(element) {
        const steps = [];

        for (let current = element; current.parentElement; current = current.parentElement) {
            const position = [...current.parentElement.children].indexOf(current) + 1;
            steps.unshift(`${CSS.escape(current.localName)}:nth-child(${position})`);
        }

        return ['html', ...steps].join(' > ');
    }

    function getLabel(element) {
        const label =
            element.getAttribute('aria-label') ||
            element.innerText ||
            element.value ||
            element.placeholder ||
            element.title ||
            element.name ||
            '';

        return String(label).replace(/\s+/g, ' ').trim().slice(0, LONGEST_LABEL);
    }

    /** A short name for people, for example: button#buy.primary */
    function getName(element, maxClasses) {
        const id = element.id ? `#${element.id}` : '';
        const classes = getClassName(element).split(/\s+/).filter(Boolean).slice(0, maxClasses);

        return element.localName + id + classes.map((name) => `.${name}`).join('');
    }

    function getClassName(element) {
        return element.getAttribute('class') ?? '';
    }

    /** Walks down the page so that lazy content and scroll reveals appear. */
    async function scrollThroughPage() {
        const root = document.scrollingElement;

        for (let step = 0; step < MAX_SCROLL_STEPS; step++) {
            if (root.scrollTop + innerHeight >= root.scrollHeight - 1) {
                break;
            }

            root.scrollTo({ top: root.scrollTop + innerHeight * 0.8, behavior: 'instant' });
            await new Promise((resolve) => setTimeout(resolve, 60));
        }

        root.scrollTo({ top: 0, behavior: 'instant' });
    }

    /** Keeps the elements themselves: a path no longer fits when the page removes something before the control. */
    function remember(selectors) {
        for (const selector of selectors) {
            knownControls.set(selector, document.querySelector(selector));
        }
    }

    function findControl(selector) {
        const known = knownControls.get(selector);

        if (known?.isConnected) {
            return known;
        }

        // The page may have drawn the control again, or another control may have taken its place.
        const element = document.querySelector(selector);

        return [...knownControls.values()].includes(element) ? null : element;
    }

    function locate({ selector, shouldScroll }) {
        const element = findControl(selector);

        if (!element) {
            return null;
        }

        if (shouldScroll) {
            element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        }

        const { x, y, width, height } = element.getBoundingClientRect();
        const cover = findCover(element);

        return {
            path: getSelector(element),
            label: getLabel(element),
            box: { x, y, width, height },
            scroll: { x: scrollX, y: scrollY },
            coveredBy: cover && getName(cover, 1),
            canBeDisabled: 'disabled' in element,
            isDisabled: isDisabled(element),
        };
    }

    /** Finds a foreign element that lies over the middle of the control, such as a cookie banner. */
    function findCover(element) {
        const { x, y, width, height } = element.getBoundingClientRect();
        const middleX = Math.min(innerWidth - 1, Math.max(0, x + width / 2));
        const middleY = Math.min(innerHeight - 1, Math.max(0, y + height / 2));
        const top = document.elementFromPoint(middleX, middleY);

        if (!top || getComputedStyle(element).pointerEvents === 'none') {
            return null;
        }

        const isRelated = element.contains(top) || top.contains(element);
        const isOwnLabel = [...(element.labels ?? [])].some((label) => label.contains(top));

        return isRelated || isOwnLabel ? null : top;
    }

    window.__stateShots = { ...window.__stateShots, discover, remember, locate, scrollThroughPage };
}
