import { describe, expect, it } from 'vitest';

import {
    inRect,
    resultKeyExit,
    resultTapExit,
    retryButtonRect,
    titleButtonRect
} from './resultButtons';

// Worked by hand from docs/spec.md "Result の操作" at the logical 540 x 960: TITLE centre y = 960 * 0.92 = 883.2,
// 72 high (847.2..919.2), 540 * 0.68 = 367.2 wide (86.4..453.6); RETRY centre y = 768, bottom 804.
const W = 540;
const H = 960;

describe('Result TITLE button layout', () => {
    it('has the rectangle the spec gives', () => {
        const r = titleButtonRect(W, H);
        expect(r.cx).toBe(270);
        expect(r.cy).toBeCloseTo(883.2);
        expect(r.width).toBeCloseTo(367.2);
        expect(r.height).toBe(72);
        expect(r.cy - r.height / 2).toBeCloseTo(847.2);
        expect(r.cy + r.height / 2).toBeCloseTo(919.2);
    });

    it('fits the canvas and stays clear of the RETRY button', () => {
        const title = titleButtonRect(W, H);
        const retry = retryButtonRect(W, H);
        expect(retry.cy + retry.height / 2).toBeCloseTo(804);
        expect(title.cy - title.height / 2).toBeGreaterThan(retry.cy + retry.height / 2);
        expect(title.cy + title.height / 2).toBeLessThanOrEqual(H);
    });

    it('is as wide as the RETRY button', () => {
        expect(titleButtonRect(W, H).width).toBe(retryButtonRect(W, H).width);
    });
});

describe('inRect', () => {
    const r = { cx: 100, cy: 100, width: 40, height: 20 };

    it('counts the centre and the edge as inside', () => {
        expect(inRect(r, 100, 100)).toBe(true);
        expect(inRect(r, 80, 90)).toBe(true);
        expect(inRect(r, 120, 110)).toBe(true);
    });

    it('treats one pixel outside as outside', () => {
        expect(inRect(r, 79, 100)).toBe(false);
        expect(inRect(r, 121, 100)).toBe(false);
        expect(inRect(r, 100, 89)).toBe(false);
        expect(inRect(r, 100, 111)).toBe(false);
    });
});

describe('Result tap routing', () => {
    it('goes to the Title inside the TITLE button, edge included', () => {
        expect(resultTapExit(W, H, 270, 883.2)).toBe('title');
        expect(resultTapExit(W, H, 86.4, 847.2)).toBe('title');
        expect(resultTapExit(W, H, 453.6, 919.2)).toBe('title');
    });

    it('retries one pixel outside the TITLE button and everywhere else', () => {
        expect(resultTapExit(W, H, 85, 883)).toBe('retry');
        expect(resultTapExit(W, H, 270, 846)).toBe('retry');
        expect(resultTapExit(W, H, 270, 921)).toBe('retry');
        expect(resultTapExit(W, H, 270, 768)).toBe('retry'); // the RETRY button
        expect(resultTapExit(W, H, 0, 0)).toBe('retry');
    });

    it('routes by the actual canvas size, not by a fixed one', () => {
        // 375 x 550-style short canvas: centre y = 550 * 0.92 = 506
        expect(resultTapExit(540, 550, 270, 506)).toBe('title');
        expect(resultTapExit(540, 550, 270, 440)).toBe('retry');
    });
});

describe('Result key routing', () => {
    it('retries on Enter (main and numpad)', () => {
        expect(resultKeyExit('Enter')).toBe('retry');
        expect(resultKeyExit('NumpadEnter')).toBe('retry');
    });

    it('goes to the Title on T', () => {
        expect(resultKeyExit('KeyT')).toBe('title');
    });

    it('ignores other keys', () => {
        expect(resultKeyExit('Space')).toBeNull();
        expect(resultKeyExit('KeyR')).toBeNull();
    });
});
