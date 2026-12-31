import { describe, expect, it } from 'vitest';
import {
    BEST_NONE,
    CHIP_LAYOUT,
    GUIDE_DURATION_MS,
    MARKERS,
    MARKER_COLORS,
    RESULT_CONTINUE,
    RESULT_TITLE_BUTTON,
    firstMoveGuide,
    solutionClicks,
    formatBest,
    gameHud,
    guideAlpha,
    layoutChips,
    layoutRightChip,
    resultStatus,
    scoreLine,
    timeMarkerColor,
    titleStart,
    titleTagline,
} from './game/wordless';
import { BEST_STORAGE_KEY, OPERATION_POOL, loadBest, type HistoryEntry, type Operation, type TurnSlot } from './game/logic';
import { C } from './game/palette';

const japanese = /[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/;

/** String and template literals of a TypeScript source, without comments. */
function stringLiterals(source: string): string[] {
    const out: string[] = [];
    let i = 0;
    while (i < source.length) {
        const c = source[i];
        const n = source[i + 1];
        if (c === '/' && n === '/') {
            while (i < source.length && source[i] !== '\n') i += 1;
        } else if (c === '/' && n === '*') {
            i += 2;
            while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
            i += 2;
        } else if (c === "'" || c === '"') {
            const quote = c;
            i += 1;
            let s = '';
            while (i < source.length && source[i] !== quote) {
                if (source[i] === '\\') {
                    s += source[i + 1] ?? '';
                    i += 2;
                } else {
                    s += source[i];
                    i += 1;
                }
            }
            i += 1;
            out.push(s);
        } else if (c === '`') {
            i += 1;
            let s = '';
            while (i < source.length && source[i] !== '`') {
                if (source[i] === '\\') {
                    s += source[i + 1] ?? '';
                    i += 2;
                } else {
                    s += source[i];
                    i += 1;
                }
            }
            i += 1;
            out.push(s);
        } else {
            i += 1;
        }
    }
    return out;
}

describe('screen text has no Japanese', () => {
    const sources = import.meta.glob('./**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const files = Object.entries(sources).filter(([path]) => !path.endsWith('.test.ts'));

    it('finds the game sources (not a vacuous pass)', () => {
        expect(files.length).toBeGreaterThan(5);
        expect(files.map(([path]) => path)).toContain('./game/scenes/Game.ts');
    });

    it('the scanner reads strings and templates but not comments', () => {
        const sample = "const a = 'あ'; // 'い'\nconst b = `う${x}`; /* 'え' */";
        expect(stringLiterals(sample)).toEqual(['あ', 'う${x}']);
    });

    it('no string literal of the game sources (excluding tests) contains Japanese', () => {
        let literals = 0;
        const offenders: string[] = [];
        for (const [path, source] of files) {
            for (const literal of stringLiterals(source)) {
                literals += 1;
                if (japanese.test(literal)) offenders.push(`${path}: ${literal}`);
            }
        }
        expect(literals).toBeGreaterThan(20);
        expect(offenders).toEqual([]);
    });
});

describe('markers', () => {
    it('has five kinds with distinct colours (target, start, current, time, hint)', () => {
        expect(MARKERS).toEqual(['target', 'start', 'current', 'time', 'hint']);
        expect(new Set(MARKERS).size).toBe(5);
        expect(new Set(MARKERS.map((marker) => MARKER_COLORS[marker])).size).toBe(5);
    });

    it('target, current, time and hint are told apart by different marker kinds and colours', () => {
        const kinds = [MARKER_COLORS.target, MARKER_COLORS.current, timeMarkerColor(false), MARKER_COLORS.hint];
        const shapes = ['target', 'current', 'time', 'hint'];
        expect(new Set(kinds).size).toBe(4);
        expect(new Set(shapes).size).toBe(4);
    });

    it('the start marker is its own shape and colour too', () => {
        expect(MARKER_COLORS.start).not.toBe(MARKER_COLORS.target);
        expect(MARKER_COLORS.start).not.toBe(MARKER_COLORS.current);
        expect(MARKER_COLORS.start).not.toBe(MARKER_COLORS.time);
        expect(MARKER_COLORS.start).not.toBe(MARKER_COLORS.hint);
    });

    it('the time marker colour follows the timer colours of the palette', () => {
        expect(timeMarkerColor(false)).toBe(parseInt(C.TIMER_OK.slice(1), 16));
        expect(timeMarkerColor(true)).toBe(parseInt(C.TIMER_WARN.slice(1), 16));
    });
});

describe('gameHud', () => {
    it('builds the level, the three marker chips and the numeric time', () => {
        const hud = gameHud({ level: 3, target: 36, initial: 4, current: 12, restMs: 41400 });
        expect(hud.level).toBe('Lv. 3');
        expect(hud.chips).toEqual([
            { marker: 'target', text: '36' },
            { marker: 'start', text: '4' },
            { marker: 'current', text: '12' },
        ]);
        expect(hud.time).toEqual({ marker: 'time', text: '41.4' });
        expect(hud.warn).toBe(false);
    });

    it('warns at 10 seconds left and clamps negative time to 0.0', () => {
        expect(gameHud({ level: 1, target: 20, initial: 1, current: 5, restMs: 10001 }).warn).toBe(false);
        expect(gameHud({ level: 1, target: 20, initial: 1, current: 5, restMs: 10000 }).warn).toBe(true);
        const over = gameHud({ level: 1, target: 20, initial: 1, current: 5, restMs: -500 });
        expect(over.time.text).toBe('0.0');
        expect(over.warn).toBe(true);
    });

    it('never has Japanese in any of its display texts', () => {
        const hud = gameHud({ level: 12, target: -300, initial: 4, current: 998001, restMs: 0 });
        const texts = [hud.level, hud.time.text, ...hud.chips.map((chip) => chip.text)];
        for (const text of texts) expect(japanese.test(text)).toBe(false);
    });
});

describe('titleTagline', () => {
    it('shows the target icon and a clock with 60, in numbers and shapes only', () => {
        const chips = titleTagline();
        expect(chips.map((chip) => chip.marker)).toEqual(['target', 'time']);
        expect(chips[1].text).toBe('60');
        for (const chip of chips) expect(japanese.test(chip.text)).toBe(false);
    });
});

describe('titleStart', () => {
    it('keeps the single START button when there is no record or the saved level is 1', () => {
        expect(titleStart(null)).toEqual({ primary: { label: 'START', level: 1 }, secondary: null });
        expect(titleStart(1)).toEqual({ primary: { label: 'START', level: 1 }, secondary: null });
    });

    it('shows the resume button and Lv.1 when the saved level is 2 or more', () => {
        expect(titleStart(2)).toEqual({
            primary: { label: '▶ Lv.2', level: 2 },
            secondary: { label: 'Lv.1', level: 1 },
        });
        expect(titleStart(12)).toEqual({
            primary: { label: '▶ Lv.12', level: 12 },
            secondary: { label: 'Lv.1', level: 1 },
        });
    });

    it('keeps the labels free of Japanese', () => {
        for (const label of [titleStart(null).primary.label, titleStart(3).primary.label, titleStart(3).secondary?.label]) {
            expect(label).toBeDefined();
            expect(japanese.test(label ?? '')).toBe(false);
        }
    });
});

describe('layoutChips', () => {
    const chips = [
        { marker: 'target' as const, text: '300', textWidth: 44 },
        { marker: 'start' as const, text: '20', textWidth: 30 },
        { marker: 'current' as const, text: '-48828125', textWidth: 130 },
    ];

    it('centres the row and places each icon left of its number without overlap', () => {
        const { placements, scale } = layoutChips(chips, 240);
        expect(scale).toBe(1);
        const natural = 3 * (CHIP_LAYOUT.iconSize + CHIP_LAYOUT.iconGap) + (44 + 30 + 130) + 2 * CHIP_LAYOUT.chipGap;
        expect(natural).toBe(356);
        expect(placements[0].iconCenterX - CHIP_LAYOUT.iconSize / 2).toBeCloseTo(240 - natural / 2, 6);
        for (let i = 0; i < placements.length; i += 1) {
            const p = placements[i];
            expect(p.textX).toBeGreaterThan(p.iconCenterX + CHIP_LAYOUT.iconSize / 2);
            if (i > 0) {
                const prev = placements[i - 1];
                expect(prev.textX + prev.textWidth).toBeLessThan(p.iconCenterX - CHIP_LAYOUT.iconSize / 2);
            }
        }
        const last = placements[placements.length - 1];
        expect(last.textX + last.textWidth).toBeCloseTo(240 + natural / 2, 6);
    });

    it('scales down to maxWidth when the content would overflow', () => {
        const wide = [{ marker: 'current' as const, text: 'x'.repeat(30), textWidth: 600 }];
        const { placements, scale } = layoutChips(wide, 240, { maxWidth: 456 });
        expect(scale).toBeCloseTo(456 / (24 + 8 + 600), 9);
        expect(placements[0].iconCenterX).toBeGreaterThanOrEqual(12);
        expect(placements[0].textX + 600 * scale).toBeLessThanOrEqual(468);
    });

    it('returns no placements for an empty row', () => {
        expect(layoutChips([], 240)).toEqual({ placements: [], scale: 1 });
    });
});

describe('layoutRightChip', () => {
    it('right-aligns the number and puts the icon left of it', () => {
        const layout = layoutRightChip(60, 468);
        expect(layout.scale).toBe(1);
        expect(layout.textX).toBe(408);
        expect(layout.iconCenterX).toBe(408 - CHIP_LAYOUT.iconGap - CHIP_LAYOUT.iconSize / 2);
    });

    it('scales down when wider than maxWidth', () => {
        const layout = layoutRightChip(200, 468, { maxWidth: 100 });
        expect(layout.scale).toBeCloseTo(100 / 232, 9);
        expect(layout.textX).toBeCloseTo(468 - 200 * layout.scale, 6);
        expect(layout.iconCenterX).toBeGreaterThanOrEqual(468 - 100);
    });
});

describe('result labels and score line', () => {
    it('uses CLEAR / GAME OVER and TITLE / CONTINUE', () => {
        expect(resultStatus(true)).toBe('CLEAR');
        expect(resultStatus(false)).toBe('GAME OVER');
        expect(RESULT_TITLE_BUTTON).toBe('TITLE');
        expect(RESULT_CONTINUE).toBe('CONTINUE');
    });

    it('formats a valid best and the score', () => {
        expect(formatBest({ score: 120, label: 'Lv.7' })).toBe('BEST Lv.7 / 120');
        expect(scoreLine(78, { score: 120, label: 'Lv.7' })).toBe('SCORE 78 / BEST Lv.7 / 120');
    });

    it('shows BEST — with no best or an unexpected label (even a Japanese one)', () => {
        expect(formatBest(null)).toBe(BEST_NONE);
        const label = String.fromCharCode(0x30af, 0x30ea, 0x30a2);
        expect(formatBest({ score: 80, label })).toBe(BEST_NONE);
        expect(formatBest({ score: 80, label: 'WAVE 8' })).toBe(BEST_NONE);
        expect(scoreLine(78, { score: 80, label })).toBe('SCORE 78 / BEST —');
        expect(japanese.test(scoreLine(78, { score: 80, label }))).toBe(false);
    });

    it('a saved record with a Japanese label (or an old-shape record) never puts Japanese on the screen', () => {
        const label = String.fromCharCode(0x30af, 0x30ea, 0x30a2);
        const storage = {
            getItem: (key: string) => (key === BEST_STORAGE_KEY ? JSON.stringify({ score: 120, label }) : null),
        };
        const best = loadBest(storage);
        expect(best).toEqual({ score: 120, label });
        expect(scoreLine(78, best)).toBe('SCORE 78 / BEST —');
        expect(japanese.test(scoreLine(78, best))).toBe(false);
        const oldShape = loadBest({ getItem: () => JSON.stringify({ level: 7, score: 120 }) });
        expect(scoreLine(78, oldShape)).toBe('SCORE 78 / BEST —');
    });
});

describe('firstMoveGuide', () => {
    const op = (label: string): Operation => OPERATION_POOL.find((o) => o.label === label)!;
    const slots = (): TurnSlot[] => [
        { options: [op('+1'), op('+2'), op('×2'), op('×3')], selected: null },
        { options: [op('-1'), op('-2'), op('-5'), op('/2')], selected: null },
    ];

    it('points at the button of the first operation of the shortest path in the first row', () => {
        const path: HistoryEntry[] = [{ operation: op('×2'), resultValue: 8 }];
        expect(firstMoveGuide(slots(), path)).toEqual({ turn: 0, optionIndex: 2 });
    });

    it('points at the skip button (index 4) when the shortest path starts with a skip', () => {
        const path: HistoryEntry[] = [{ operation: null, resultValue: 4 }];
        expect(firstMoveGuide(slots(), path)).toEqual({ turn: 0, optionIndex: 4 });
    });

    it('falls back to the first operation when the path is empty or unknown, and null with no rows', () => {
        expect(firstMoveGuide(slots(), [])).toEqual({ turn: 0, optionIndex: 0 });
        const unknown: HistoryEntry[] = [{ operation: op('+10'), resultValue: 14 }];
        expect(firstMoveGuide(slots(), unknown)).toEqual({ turn: 0, optionIndex: 0 });
        expect(firstMoveGuide([], [{ operation: op('+1'), resultValue: 5 }])).toBeNull();
    });

    it('lists the buttons of the whole shortest solution in order, with skip at index 4', () => {
        const path: HistoryEntry[] = [
            { operation: op('×2'), resultValue: 8 },
            { operation: null, resultValue: 8 },
            { operation: op('-5'), resultValue: 3 },
        ];
        expect(solutionClicks(slots(), path)).toEqual([
            { turn: 0, optionIndex: 2 },
            { turn: 1, optionIndex: 4 },
            { turn: 2, optionIndex: 0 },
        ]);
        expect(solutionClicks([], path)).toEqual([
            { turn: 0, optionIndex: 0 },
            { turn: 1, optionIndex: 0 },
            { turn: 2, optionIndex: 0 },
        ]);
    });

    it('lasts a few seconds and pulses within 0.6..1.0', () => {
        expect(GUIDE_DURATION_MS).toBe(4000);
        let min = Infinity;
        let max = -Infinity;
        for (let t = 0; t <= 4000; t += 50) {
            const a = guideAlpha(t);
            expect(a).toBeGreaterThanOrEqual(0.6);
            expect(a).toBeLessThanOrEqual(1);
            min = Math.min(min, a);
            max = Math.max(max, a);
        }
        expect(max - min).toBeGreaterThan(0.3);
    });
});
