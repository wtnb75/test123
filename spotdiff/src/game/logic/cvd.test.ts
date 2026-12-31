import { describe, expect, it } from 'vitest';
import { CVD_KINDS, CVD_MATRICES, deltaE2000, hslToLab, srgbToLinear } from './cvd';
import type { CvdKind } from './cvd';

const KINDS: CvdKind[] = ['normal', 'protan', 'deutan', 'tritan'];

describe('srgbToLinear', () => {
    it('uses the linear segment up to 0.04045 and the power curve above it', () => {
        expect(srgbToLinear(0)).toBe(0);
        expect(srgbToLinear(0.04045)).toBeCloseTo(0.04045 / 12.92, 12);
        expect(srgbToLinear(0.5)).toBeCloseTo(0.21404114, 8);
        expect(srgbToLinear(1)).toBe(1);
    });
});

describe('CVD simulation matrices', () => {
    it('lists the four vision kinds (normal plus P, D and T) and keeps white/grey neutral under all of them', () => {
        expect(CVD_KINDS).toEqual(KINDS);
        for (const kind of KINDS) {
            expect(CVD_MATRICES[kind]).toHaveLength(3);
            CVD_MATRICES[kind].forEach((row) => expect(row.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 5));
            const [L, a, b] = hslToLab(210, 0, 0.5, kind);
            expect(L, kind).toBeCloseTo(53.59, 1);
            expect(Math.abs(a), kind).toBeLessThan(1e-3);
            expect(Math.abs(b), kind).toBeLessThan(1e-3);
        }
    });

    it('converts HSL to CIELAB (D65) as the unmodified sRGB colour under normal vision', () => {
        const red = hslToLab(0, 1, 0.5, 'normal');
        expect(red[0]).toBeCloseTo(53.24, 1);
        expect(red[1]).toBeCloseTo(80.09, 1);
        expect(red[2]).toBeCloseTo(67.2, 1);
        const green = hslToLab(120, 1, 0.5, 'normal');
        expect(green[0]).toBeCloseTo(87.73, 1);
        expect(green[1]).toBeCloseTo(-86.18, 1);
        expect(green[2]).toBeCloseTo(83.18, 1);
    });

    it('collapses red and green under protanopia and deuteranopia, and blue and yellow under tritanopia', () => {
        const de = (kind: CvdKind, h1: number, h2: number) =>
            deltaE2000(hslToLab(h1, 1, 0.5, kind), hslToLab(h2, 1, 0.5, kind));
        const redGreen = (kind: CvdKind) => de(kind, 0, 120);
        const blueYellow = (kind: CvdKind) => de(kind, 240, 60);
        // red and green are the P/D axis pair: protanopia and deuteranopia bring them close, tritanopia keeps them apart
        expect(redGreen('protan')).toBeLessThan(redGreen('normal') * 0.5);
        expect(redGreen('deutan')).toBeLessThan(redGreen('normal') * 0.5);
        expect(redGreen('tritan')).toBeGreaterThan(redGreen('deutan') * 2);
        // blue and yellow are the T axis pair: tritanopia brings them close, protanopia and deuteranopia keep them apart
        expect(blueYellow('tritan')).toBeLessThan(blueYellow('normal') * 0.6);
        expect(blueYellow('protan')).toBeGreaterThan(blueYellow('tritan') * 1.5);
        expect(blueYellow('deutan')).toBeGreaterThan(blueYellow('tritan') * 1.5);
    });
});

describe('deltaE2000', () => {
    it('is 0 for identical colours and symmetric', () => {
        expect(deltaE2000([50, 10, -20], [50, 10, -20])).toBeCloseTo(0, 12);
        expect(deltaE2000([50, 10, -20], [70, -10, 30])).toBeCloseTo(deltaE2000([70, -10, 30], [50, 10, -20]), 12);
    });

    it('reproduces published CIEDE2000 reference pairs (Sharma et al.)', () => {
        // pair 1, pair 7, pair 9 and pair 17 of Sharma, Wu, Dalal (2005)
        expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
        expect(deltaE2000([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 4);
        expect(deltaE2000([50, 2.49, -0.001], [50, -2.49, 0.001])).toBeCloseTo(7.1792, 4);
        expect(deltaE2000([50, 2.5, 0], [50, 0, -2.5])).toBeCloseTo(4.3065, 4);
    });

    it('handles achromatic pairs (zero chroma) and both hue-wrapping directions', () => {
        expect(deltaE2000([50, 0, 0], [60, 0, 0])).toBeGreaterThan(5);
        expect(deltaE2000([50, 0, 0], [50, 12, -8])).toBeGreaterThan(0);
        expect(deltaE2000([50, 30, 0], [50, -30, 1])).toBeGreaterThan(0);
    });
});
