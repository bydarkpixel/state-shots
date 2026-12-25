import { STATES } from './options.js';

const CONTROL_PSEUDO_CLASSES = {
    hover: ['hover'],
    focus: ['focus', 'focus-visible', 'focus-within'],
    active: ['hover', 'active'],
};

const PARENT_PSEUDO_CLASSES = {
    hover: ['hover'],
    focus: ['focus-within'],
    active: ['hover', 'active'],
};

/**
 * Rest always comes first, even if nobody asked for it: the other states are compared with it.
 * A control that is already disabled has no other state.
 */
export function statesToVisit(spot, requestedStates) {
    if (spot.isDisabled) {
        return ['disabled'];
    }

    return STATES.filter((state) => {
        if (state === 'disabled' && !spot.canBeDisabled) {
            return false;
        }

        return state === 'rest' || requestedStates.includes(state);
    });
}

/** Puts the control in a state, runs the callback and puts the control back. */
export async function withState(session, spot, state, callback) {
    await switchState(session, spot, state, true);

    try {
        return await callback();
    } finally {
        await switchState(session, spot, state, false);
    }
}

async function switchState({ page, cdp }, spot, state, isOn) {
    if (state === 'rest' || spot.isDisabled) {
        return;
    }

    if (state === 'disabled') {
        await page.evaluate(setDisabled, { selector: spot.path, isDisabled: isOn });

        return;
    }

    await forcePseudoClasses(cdp, spot.path, isOn ? state : 'rest');
}

/** Runs inside the page. */
function setDisabled({ selector, isDisabled }) {
    document.querySelector(selector).disabled = isDisabled;
}

/** Uses the browser's own switch, as in DevTools, so no script on the page reacts. */
async function forcePseudoClasses(cdp, path, state) {
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });

    for (const [index, selector] of listSelectors(path).entries()) {
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        const pseudoClasses = index === 0 ? CONTROL_PSEUDO_CLASSES : PARENT_PSEUDO_CLASSES;

        if (nodeId) {
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: pseudoClasses[state] ?? [] });
        }
    }
}

/** Selectors of the control and all its parents, the control first. */
function listSelectors(path) {
    const steps = path.split(' > ');

    return steps.map((_, index) => steps.slice(0, steps.length - index).join(' > '));
}
