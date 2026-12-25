import { test } from 'node:test';
import { contrastRatio } from '../src/contrast.js';
import { assertClose } from './support.js';

test('formula matches WCAG', () => {
    const white = [255, 255, 255];

    assertClose(contrastRatio([0, 0, 0], white), 21, 0.001);
    assertClose(contrastRatio([0x77, 0x77, 0x77], white), 4.478, 0.001);
});
