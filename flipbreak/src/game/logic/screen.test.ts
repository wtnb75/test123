import { describe, expect, it } from 'vitest';
import { H, ROTATE_ICON, W } from '../params';
import { fitScale, rotateIconSize, rotatePromptScale } from './screen';

describe('fitScale', () => {
    it('is the smaller of width / 360 and height / 640', () => {
        expect(fitScale(390, 844)).toBeCloseTo(1.0833, 4);
        expect(fitScale(375, 550)).toBeCloseTo(0.8594, 4);
        expect(fitScale(1280, 720)).toBeCloseTo(1.125, 4);
        expect(fitScale(667, 310)).toBeCloseTo(0.4844, 4);
        expect(fitScale(844, 390)).toBeCloseTo(0.6094, 4);
    });
});

describe('rotatePromptScale', () => {
    it('shows the notice on small landscape viewports: SE landscape (0.484) and phone landscape (0.609)', () => {
        expect(rotatePromptScale(667, 310)).toBeCloseTo(0.4844, 4);
        expect(rotatePromptScale(844, 390)).toBeCloseTo(0.6094, 4);
    });

    it('does not show it on portrait phones or the PC window', () => {
        expect(rotatePromptScale(390, 844)).toBeNull();
        expect(rotatePromptScale(375, 550)).toBeNull();
        expect(rotatePromptScale(1280, 720)).toBeNull();
    });

    it('does not show it at a scale of exactly 0.7 (500 x 448) and shows it just under (500 x 447)', () => {
        expect(rotatePromptScale(500, 448)).toBeNull();
        expect(rotatePromptScale(500, 447)).toBeCloseTo(0.6984, 4);
    });

    it('does not show it for a square viewport, however small (not landscape)', () => {
        expect(rotatePromptScale(448, 448)).toBeNull();
        expect(rotatePromptScale(100, 100)).toBeNull();
    });

    it('does not show it for a portrait viewport at any scale', () => {
        expect(rotatePromptScale(100, 200)).toBeNull();
    });

    it('shows it for a landscape viewport of height 0 (scale 0)', () => {
        expect(rotatePromptScale(500, 0)).toBe(0);
    });
});

describe('rotateIconSize (the notice is a phone with a turning arrow, no text)', () => {
    it('is centred in the logical screen and fits inside it with a margin on all sides', () => {
        const size = rotateIconSize();
        expect(size.width).toBe(2 * (ROTATE_ICON.arrowRadius + ROTATE_ICON.stroke + ROTATE_ICON.arrowHead));
        expect(size.height).toBe(Math.max(ROTATE_ICON.phoneHeight, size.width));
        expect(size.width).toBeLessThanOrEqual(W - 40);
        expect(size.height).toBeLessThanOrEqual(H - 40);
    });

    it('stays readable on the smallest landscape viewport (SE landscape, scale 0.484)', () => {
        const scale = rotatePromptScale(667, 310)!;
        const size = rotateIconSize();
        expect(size.width * scale).toBeGreaterThanOrEqual(100);
        expect(ROTATE_ICON.phoneWidth * scale).toBeGreaterThanOrEqual(30);
    });

    it('draws the phone inside the arrow circle and the arrow outside the phone', () => {
        expect(ROTATE_ICON.phoneWidth).toBeLessThan(2 * ROTATE_ICON.arrowRadius);
        expect(ROTATE_ICON.phoneHeight).toBeLessThan(2 * ROTATE_ICON.arrowRadius);
        expect(ROTATE_ICON.arrowRadius).toBeGreaterThan(ROTATE_ICON.phoneWidth / 2 + ROTATE_ICON.stroke);
    });
});
