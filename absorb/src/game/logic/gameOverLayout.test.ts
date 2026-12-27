import { describe, expect, it } from 'vitest';
import { BREAKDOWN_LINES } from './breakdown';
import {
    GAMEOVER_BEST_FONT_SIZE, GAMEOVER_HEADER_FONT_SIZE, GAMEOVER_HINT_FONT_SIZE, GAMEOVER_NAME_X,
    GAMEOVER_POINTS_X, GAMEOVER_ROW_FONT_SIZE, GAMEOVER_ROW_SPACING, GAMEOVER_TOTAL_FONT_SIZE,
    computeGameOverLayout
} from './gameOverLayout';
import { computeScreenSize } from './screen';

// The game-over layout (docs/spec.md, GameOver 画面 / 配置): larger rows and two columns in landscape.
const MAX_TABLE_LINES = 10;
const VIEWS: readonly (readonly [number, number])[] = [
    [375, 550],
    [667, 310],
    [390, 844],
    [1280, 720]
];

interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

function checkFit(viewWidth: number, viewHeight: number, lineCount: number): void {
    const screen = computeScreenSize(viewWidth, viewHeight);
    const layout = computeGameOverLayout(screen, lineCount);
    const rowBoxes: Box[] = layout.rows.map((row) => ({
        left: row.x + GAMEOVER_NAME_X,
        right: row.x + GAMEOVER_POINTS_X,
        top: row.y - GAMEOVER_ROW_FONT_SIZE / 2,
        bottom: row.y + GAMEOVER_ROW_FONT_SIZE / 2
    }));

    for (const box of rowBoxes) {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(screen.width);
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(screen.height);
    }
    for (let i = 0; i < rowBoxes.length; i++) {
        for (let j = i + 1; j < rowBoxes.length; j++) {
            const a = rowBoxes[i];
            const b = rowBoxes[j];
            const shareX = a.left < b.right && b.left < a.right;
            if (!shareX) continue;
            expect(a.bottom <= b.top || b.bottom <= a.top).toBe(true);
        }
    }

    const header: Box = {
        left: 0,
        right: 0,
        top: layout.headerY - GAMEOVER_HEADER_FONT_SIZE / 2,
        bottom: layout.headerY + GAMEOVER_HEADER_FONT_SIZE / 2
    };
    const tableTop = Math.min(...rowBoxes.map((b) => b.top));
    const tableBottom = Math.max(...rowBoxes.map((b) => b.bottom));
    expect(header.top).toBeGreaterThanOrEqual(0);
    expect(header.bottom).toBeLessThan(tableTop);

    const below: Box[] = [
        { left: 0, right: 0, top: layout.totalY - GAMEOVER_TOTAL_FONT_SIZE / 2, bottom: layout.totalY + GAMEOVER_TOTAL_FONT_SIZE / 2 },
        { left: 0, right: 0, top: layout.bestY - GAMEOVER_BEST_FONT_SIZE / 2, bottom: layout.bestY + GAMEOVER_BEST_FONT_SIZE / 2 },
        { left: 0, right: 0, top: layout.newBestY - GAMEOVER_BEST_FONT_SIZE / 2, bottom: layout.newBestY + GAMEOVER_BEST_FONT_SIZE / 2 },
        { left: 0, right: 0, top: layout.hintY - GAMEOVER_HINT_FONT_SIZE / 2, bottom: layout.hintY + GAMEOVER_HINT_FONT_SIZE / 2 },
        {
            left: layout.titleLeft,
            right: layout.titleLeft + layout.titleWidth,
            top: layout.titleTop,
            bottom: layout.titleTop + layout.titleHeight
        }
    ];
    let previousBottom = tableBottom;
    for (const box of below) {
        expect(box.top).toBeGreaterThan(previousBottom);
        expect(box.bottom).toBeLessThanOrEqual(screen.height);
        previousBottom = box.bottom;
    }
    expect(below[4].left).toBeGreaterThanOrEqual(0);
    expect(below[4].right).toBeLessThanOrEqual(screen.width);
}

describe('GameOver breakdown row size', () => {
    it('the largest table has 10 lines (nine kinds and the bonus)', () => {
        expect(MAX_TABLE_LINES).toBe(10);
        expect(BREAKDOWN_LINES - 1).toBe(MAX_TABLE_LINES);
    });

    it.each([[667, 310], [375, 550]])('renders breakdown rows at 14 real px or more on %i×%i', (viewWidth, viewHeight) => {
        const screen = computeScreenSize(viewWidth, viewHeight);
        const scale = Math.min(viewWidth / screen.width, viewHeight / screen.height);
        expect(GAMEOVER_ROW_FONT_SIZE * scale).toBeGreaterThanOrEqual(14);
    });

    it('spaces rows more widely than the row font', () => {
        expect(GAMEOVER_ROW_SPACING).toBeGreaterThan(GAMEOVER_ROW_FONT_SIZE);
    });
});

describe('GameOver layout keeps a 10-line breakdown on screen', () => {
    it.each(VIEWS)('fits on %i×%i', (viewWidth, viewHeight) => {
        checkFit(viewWidth, viewHeight, MAX_TABLE_LINES);
    });

    it('also fits the shortest portrait and widest-compatible landscape sizes', () => {
        checkFit(768, 1024, MAX_TABLE_LINES);
        checkFit(1024, 768, MAX_TABLE_LINES);
    });

    it('fits fewer lines (NO KILLS and the bonus)', () => {
        checkFit(375, 550, 2);
        checkFit(667, 310, 2);
    });
});

describe('GameOver breakdown columns', () => {
    it('splits into two balanced columns in landscape, left column read first', () => {
        const layout = computeGameOverLayout(computeScreenSize(667, 310), 10);
        expect(layout.twoColumns).toBe(true);
        const xs = layout.rows.map((row) => row.x);
        expect(xs.slice(0, 5).every((x) => x === xs[0])).toBe(true);
        expect(xs.slice(5).every((x) => x === xs[5])).toBe(true);
        expect(xs[5]).toBeGreaterThan(xs[0]);
        for (let i = 1; i < 5; i++) {
            expect(layout.rows[i].y - layout.rows[i - 1].y).toBe(GAMEOVER_ROW_SPACING);
        }
        expect(layout.rows[5].y).toBe(layout.rows[0].y);
        expect(layout.totalY).toBeGreaterThan(layout.rows[4].y);
    });

    it('gives the left column the odd line when they cannot be split evenly', () => {
        const layout = computeGameOverLayout(computeScreenSize(667, 310), 3);
        expect(layout.rows[0].x).toBe(layout.rows[1].x);
        expect(layout.rows[1].y).toBe(layout.rows[0].y + GAMEOVER_ROW_SPACING);
        expect(layout.rows[2].x).toBeGreaterThan(layout.rows[0].x);
        expect(layout.rows[2].y).toBe(layout.rows[0].y);
        expect(layout.totalY).toBeGreaterThan(layout.rows[1].y);
    });

    it('keeps one centred column in portrait', () => {
        const layout = computeGameOverLayout(computeScreenSize(375, 550), 10);
        expect(layout.twoColumns).toBe(false);
        expect(new Set(layout.rows.map((row) => row.x)).size).toBe(1);
        for (let i = 1; i < layout.rows.length; i++) {
            expect(layout.rows[i].y - layout.rows[i - 1].y).toBe(GAMEOVER_ROW_SPACING);
        }
    });
});

describe('GameOver layout places the rest of the screen below the table', () => {
    it('places the TITLE button 60 px below the hint at the spec size', () => {
        const layout = computeGameOverLayout(computeScreenSize(1280, 720), 10);
        const titleCenterY = layout.titleTop + layout.titleHeight / 2;
        expect(titleCenterY - layout.hintY).toBe(60);
        expect(layout.titleWidth).toBe(200);
        expect(layout.titleHeight).toBe(48);
        expect(layout.titleLeft).toBe(layout.centerX - 100);
    });

    it('starts the table at the same height whatever the line count', () => {
        const screen = computeScreenSize(375, 550);
        const two = computeGameOverLayout(screen, 2);
        const ten = computeGameOverLayout(screen, 10);
        expect(two.rows[0].y).toBe(ten.rows[0].y);
        expect(ten.totalY).toBeGreaterThan(two.totalY);
    });
});
