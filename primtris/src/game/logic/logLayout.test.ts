import { describe, expect, it } from 'vitest';

import { DEMO_HINT_FONT_PX, DEMO_HINT_Y_RATIO } from './titleDemo';
import {
    LOG_BOX_GAP,
    LOG_FONT_PX,
    LOG_LIMIT,
    LOG_LINE_SPACING,
    LOG_TOP_OFFSET,
    NEXT_FONT_PX,
    countFittingItems,
    logBottomLimit,
    logTop
} from './logLayout';

/** Smallest phone portrait (375 x 550) fit scale of the 540 x 960 canvas. */
const SE_SCALE = Math.min(375 / 540, 550 / 960);
const H = 960;
const BOX_REGION = 180;
const ONE_LINE = 23;

describe('text sizes on the smallest phone', () => {
    it('NEXT is at least 14 px after FIT (main information)', () => {
        expect(NEXT_FONT_PX).toBe(26);
        expect(NEXT_FONT_PX * SE_SCALE).toBeGreaterThanOrEqual(14);
    });

    it('the log is at least 11 px after FIT (auxiliary text)', () => {
        expect(LOG_FONT_PX).toBe(20);
        expect(LOG_FONT_PX * SE_SCALE).toBeGreaterThanOrEqual(11);
    });

    it('the Title hint is at least 11 px after FIT and keeps its position ratio', () => {
        expect(DEMO_HINT_FONT_PX).toBe(20);
        expect(DEMO_HINT_FONT_PX * SE_SCALE).toBeGreaterThanOrEqual(11);
        expect(DEMO_HINT_Y_RATIO).toBe(0.92);
    });

    it('the main information is not smaller than the auxiliary log', () => {
        expect(NEXT_FONT_PX).toBeGreaterThanOrEqual(LOG_FONT_PX);
    });
});

describe('log placement', () => {
    it('keeps four items with an 8 px gap between them', () => {
        expect(LOG_LIMIT).toBe(4);
        expect(LOG_LINE_SPACING).toBe(8);
    });

    it('the Title hint stays clear of START (bottom 842) at 20 px', () => {
        const hintCenter = Math.round(DEMO_HINT_Y_RATIO * H);
        const startBottom = 0.84 * H + 36;

        expect(hintCenter - (DEMO_HINT_FONT_PX * 1.15) / 2).toBeGreaterThan(startBottom);
    });

    it('starts at y = 584 on the 960-high canvas', () => {
        expect(LOG_TOP_OFFSET).toBe(376);
        expect(logTop(H)).toBe(584);
    });

    it('may reach 8 px above the boxes top (y = 772)', () => {
        expect(LOG_BOX_GAP).toBe(8);
        expect(logBottomLimit(H, BOX_REGION)).toBe(772);
    });

    it('four one-line items end above the drop zone top (708)', () => {
        const bottom = logTop(H) + LOG_LIMIT * ONE_LINE + (LOG_LIMIT - 1) * LOG_LINE_SPACING;

        expect(bottom).toBeLessThanOrEqual(H - BOX_REGION - 72);
    });
});

describe('countFittingItems', () => {
    const top = 584;
    const limit = 772;
    const gap = 8;

    it('shows all four one-line items', () => {
        expect(countFittingItems([23, 23, 23, 23], gap, top, limit)).toBe(4);
    });

    it('never shows more than LOG_LIMIT items', () => {
        expect(countFittingItems([23, 23, 23, 23, 23, 23], gap, top, limit)).toBe(LOG_LIMIT);
    });

    it('shows nothing for an empty log', () => {
        expect(countFittingItems([], gap, top, limit)).toBe(0);
    });

    it('keeps an item whose bottom is exactly the limit', () => {
        // 584 + 94 + 8 + 86 = 772
        expect(countFittingItems([94, 86], gap, top, limit)).toBe(2);
    });

    it('drops an item that would end 1 px past the limit', () => {
        expect(countFittingItems([94, 87], gap, top, limit)).toBe(1);
    });

    it('drops the oldest items when wrapped items are tall', () => {
        // 46 + 8 + 46 + 8 + 46 = 154 -> 738; a fourth 46-px item would end at 792
        expect(countFittingItems([46, 46, 46, 46], gap, top, limit)).toBe(3);
        expect(countFittingItems([55, 55, 55, 55], gap, top, limit)).toBe(3);
    });

    it('always shows the newest item even if it alone is taller than the room', () => {
        expect(countFittingItems([400, 23], gap, top, limit)).toBe(1);
    });

    it('stops at the first item that does not fit, not skipping to a smaller one', () => {
        expect(countFittingItems([90, 100, 10], gap, top, limit)).toBe(1);
    });
});
