import { describe, expect, it } from 'vitest';
import { CANVAS_H, CANVAS_W } from './config';
import { contains, type Rect } from './layout';
import { MAPS } from './maps';
import { MAP_CARDS, RESULT_BUTTONS, TITLE_START, resultActionAt, titleActionAt } from './menu';

// Scale of the smallest supported screen (375 x 550), and the on-screen size of the game list link.
const MIN_SCALE = Math.min(375 / CANVAS_W, 550 / CANVAS_H);
const LINK = { w: 100, h: 44 };

const center = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const allTitle = [...MAP_CARDS, TITLE_START];
const allResult = [RESULT_BUTTONS.retry, RESULT_BUTTONS.title];

describe('menu layout', () => {
    it('has one card per map', () => {
        expect(MAP_CARDS).toHaveLength(MAPS.length);
    });

    it('keeps every button at least 44 px on the smallest screen, on the canvas and apart from each other', () => {
        for (const group of [allTitle, allResult]) {
            group.forEach((r, i) => {
                expect(r.w * MIN_SCALE).toBeGreaterThanOrEqual(44);
                expect(r.h * MIN_SCALE).toBeGreaterThanOrEqual(44);
                expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= CANVAS_W && r.y + r.h <= CANVAS_H).toBe(true);
                for (const other of group.slice(i + 1)) expect(overlaps(r, other)).toBe(false);
            });
        }
    });

    it('leaves the area under the game list link free on the smallest screen', () => {
        const left = (375 - CANVAS_W * MIN_SCALE) / 2;
        const link: Rect = { x: 0, y: 0, w: (LINK.w - left) / MIN_SCALE, h: LINK.h / MIN_SCALE };
        for (const r of allTitle) expect(overlaps(r, link)).toBe(false);
    });

    it('does not put "back to Title" over START, so a double tap cannot skip the Title', () => {
        expect(overlaps(RESULT_BUTTONS.title, TITLE_START)).toBe(false);
    });

    it('puts the main action in the lower third', () => {
        expect(TITLE_START.y).toBeGreaterThanOrEqual((CANVAS_H * 2) / 3);
        expect(RESULT_BUTTONS.retry.y).toBeGreaterThanOrEqual((CANVAS_H * 2) / 3);
    });
});

describe('titleActionAt', () => {
    it('picks the map of the tapped card', () => {
        MAPS.forEach((map, i) => {
            expect(titleActionAt(...center(MAP_CARDS[i]))).toEqual({ type: 'select', mapId: map.id });
        });
    });

    it('starts on the START button and ignores taps elsewhere', () => {
        expect(titleActionAt(...center(TITLE_START))).toEqual({ type: 'start' });
        expect(titleActionAt(2, 2)).toBeNull();
        expect(titleActionAt(TITLE_START.x + TITLE_START.w, TITLE_START.y)).toBeNull();
    });
});

describe('resultActionAt', () => {
    it('returns retry or title for the tapped button and null elsewhere', () => {
        expect(resultActionAt(...center(RESULT_BUTTONS.retry))).toBe('retry');
        expect(resultActionAt(...center(RESULT_BUTTONS.title))).toBe('title');
        expect(resultActionAt(5, 5)).toBeNull();
        expect(contains(RESULT_BUTTONS.retry, ...center(RESULT_BUTTONS.title))).toBe(false);
    });
});
