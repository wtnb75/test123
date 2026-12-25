import { describe, expect, it } from 'vitest';
import { BUTTON_HIT_RADIUS, BUTTON_RADIUS, HALF_BUTTON_GAP } from './constants';
import { releaseButtons } from './buttons';
import { computeScreenSize } from './screen';

// Expected positions from docs/spec.md ("レイアウト方針"): the release button's centre sits
// BUTTON_INSET (90 px) in from the right and bottom edges; the half button is HALF_BUTTON_GAP
// (180 px) to its left, on the same bottom inset. Hit circles (radius 88) do not overlap.
describe('release button layout', () => {
    it('puts the half button to the left of the release button, both 90 px in from their edges', () => {
        const buttons = releaseButtons({ width: 768, height: 1126 });
        expect(buttons).toEqual({
            full: { x: 768 - 90, y: 1126 - 90 },
            half: { x: 768 - 90 - HALF_BUTTON_GAP, y: 1126 - 90 }
        });
    });

    it('keeps the two hit circles apart', () => {
        const { full, half } = releaseButtons({ width: 1024, height: 768 });
        const distance = Math.hypot(full.x - half.x, full.y - half.y);
        expect(distance).toBe(180);
        expect(distance).toBeGreaterThan(BUTTON_HIT_RADIUS * 2);
    });

    it('draws buttons at least 44 px across on a 375×550 viewport after FIT scaling', () => {
        const viewport = { width: 375, height: 550 };
        const size = computeScreenSize(viewport.width, viewport.height);
        const scale = Math.min(viewport.width / size.width, viewport.height / size.height);
        const drawnDiameter = BUTTON_RADIUS * 2 * scale;
        expect(drawnDiameter).toBeGreaterThanOrEqual(44);
        const { full, half } = releaseButtons(size);
        expect(drawnDiameter).toBeLessThan(HALF_BUTTON_GAP * scale);
        expect(full.x - BUTTON_RADIUS).toBeGreaterThan(0);
        expect(half.x - BUTTON_RADIUS).toBeGreaterThan(0);
    });
});
