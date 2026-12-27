import { describe, expect, it, vi } from 'vitest';
import { computeScreenSize, fitScale } from '../logic/screen';

// Vitest runs without a DOM and Phaser cannot load there: replace what the Scene import touches.
vi.mock('phaser', () => ({
    Scene: class {},
}));

import { CLEAR_RECORDS_FONT_PX, SUBTITLE_FONT_PX, WEAK_TOGGLE_FONT_PX } from './Title';

const SE_375x550_SCALE = fitScale(computeScreenSize(375, 550), 375, 550);

describe('Title text sizes on the smallest screen (375 x 550)', () => {
    it('shows the subtitle at 11px or more after scaling', () => {
        expect(SUBTITLE_FONT_PX * SE_375x550_SCALE).toBeGreaterThanOrEqual(11);
    });

    it('shows the weak-words toggle label at 11px or more after scaling', () => {
        expect(WEAK_TOGGLE_FONT_PX * SE_375x550_SCALE).toBeGreaterThanOrEqual(11);
    });

    it('shows the clear-records label at 11px or more after scaling', () => {
        expect(CLEAR_RECORDS_FONT_PX * SE_375x550_SCALE).toBeGreaterThanOrEqual(11);
    });
});
