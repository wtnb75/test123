import { BestStore, type KeyValueStorage } from 'best-store';
import { describe, expect, it } from 'vitest';
import { bestSaveLabel, loadBest, saveBest } from './game/logic/best';
import { STAGE_COUNT } from './game/logic/stages';
import { FIGURE_BOUNDS } from './game/logic/titleFigure';
import {
    GAME_NAME,
    PAUSE_TITLE,
    POPUP_COLORS,
    RESULT_HEADING_CLEAR,
    RESULT_HEADING_HIT,
    RESULT_MARKERS,
    RESULT_MARKER_COLORS,
    RESULT_NEW_BEST,
    RESULT_RETRY,
    RESULT_TITLE,
    bestText,
    hudTexts,
    popupText,
    resultView,
    scoreText,
    stageBannerText,
    stageText,
} from './game/logic/wordless';

// The game screens show no Japanese (AGENTS.md 4.7): only numbers, symbols and common English words.
// The game name is ASCII, so scanning the whole non-test source (comments included) is stricter than
// checking string literals only and catches stray text too.
const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const rawSources = import.meta.glob('./**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const memory = (): KeyValueStorage => {
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('screen text has no Japanese', () => {
    const entries = Object.entries(rawSources).filter(([path]) => !path.endsWith('.test.ts') && !path.endsWith('.d.ts'));

    it('finds the game sources (not a vacuous pass)', () => {
        expect(entries.length).toBeGreaterThan(10);
        const paths = entries.map(([path]) => path);
        expect(paths.some((path) => path.endsWith('/scenes/Game.ts'))).toBe(true);
        expect(paths.some((path) => path.endsWith('/scenes/Title.ts'))).toBe(true);
    });

    it('has no Japanese anywhere in the non-test source (comments included)', () => {
        const bad: { path: string; line: number; text: string }[] = [];
        for (const [path, content] of entries) {
            content.split('\n').forEach((text, i) => {
                if (JAPANESE.test(text)) bad.push({ path, line: i + 1, text });
            });
        }
        expect(bad).toEqual([]);
    });

    it('keeps the game name and the Start button on the Title', () => {
        expect(GAME_NAME).toBe('BRICK DODGE');
        const title = Object.entries(rawSources).find(([path]) => path.endsWith('/scenes/Title.ts'))?.[1] ?? '';
        expect(title).toContain('GAME_NAME');
        expect(title).toContain('START');
    });
});

describe('best record text', () => {
    it('builds BEST from the score only and shows a dash with no record', () => {
        expect(bestText(null)).toBe('BEST -');
        expect(bestText(0)).toBe('BEST 0');
        expect(bestText(4560)).toBe('BEST 4560');
    });

    it('keeps a legacy Japanese record off the screen and saves a Japanese-free label', () => {
        const storage = memory();
        // What the previous version saved: the label "4560 点".
        const legacyLabel = '4560 ' + String.fromCharCode(0x70b9);
        storage.setItem('brickdodge.best', JSON.stringify({ score: 4560, label: legacyLabel }));
        const store = new BestStore('brickdodge', { storage: () => storage });
        const best = loadBest(store);
        expect(best).toBe(4560);
        const shown = [bestText(best), hudTexts(0, best, 1, STAGE_COUNT).best].join('\n');
        expect(shown).not.toMatch(JAPANESE);
        expect(bestText(best)).toBe('BEST 4560');

        expect(saveBest(5000, store)).toBe(true);
        const saved = storage.getItem('brickdodge.best') ?? '';
        expect(saved).toContain(`"label":"${bestSaveLabel(5000)}"`);
        expect(bestSaveLabel(5000)).toBe('SCORE 5000');
        expect(saved).not.toMatch(JAPANESE);
    });
});

describe('HUD and banner texts', () => {
    it('builds SCORE, BEST and STAGE from numbers only', () => {
        expect(hudTexts(1230, 4560, 1, 3)).toEqual({ score: 'SCORE 1230', best: 'BEST 4560', stage: 'STAGE 1/3' });
        expect(hudTexts(0, null, 2, 3)).toEqual({ score: 'SCORE 0', best: 'BEST -', stage: 'STAGE 2/3' });
        expect(scoreText(10)).toBe('SCORE 10');
        expect(stageText(3, 3)).toBe('STAGE 3/3');
        expect(stageBannerText(2, 3)).toBe('STAGE 2/3');
    });

    it('has no Japanese in any of them', () => {
        const texts = [
            ...Object.values(hudTexts(12345, 67890, 3, 3)),
            scoreText(99999),
            stageText(1, 3),
            stageBannerText(1, 3),
            PAUSE_TITLE,
        ];
        for (const text of texts) expect(JAPANESE.test(text)).toBe(false);
        expect(PAUSE_TITLE).toBe('PAUSED');
    });
});

describe('score popups', () => {
    it('shows the points with a plus and no words', () => {
        expect(popupText('stomp')).toBe('+50');
        expect(popupText('stepOver')).toBe('+100');
        expect(POPUP_COLORS.stomp).not.toBe(POPUP_COLORS.stepOver);
        for (const text of [popupText('stomp'), popupText('stepOver')]) expect(JAPANESE.test(text)).toBe(false);
    });
});

describe('result view', () => {
    const all = { survival: 120, stepOver: 200, stomp: 150, escape: 1000, total: 1470 };

    it('uses common English words, markers and numbers', () => {
        const clear = resultView(true, all, true);
        expect(clear.heading).toBe(RESULT_HEADING_CLEAR);
        expect(RESULT_HEADING_CLEAR).toBe('ALL CLEAR');
        expect(RESULT_HEADING_HIT).toBe('GAME OVER');
        expect(clear.rows).toEqual([
            { marker: 'survival', text: '+120' },
            { marker: 'stepOver', text: '+200' },
            { marker: 'stomp', text: '+150' },
            { marker: 'escape', text: '+1000' },
        ]);
        expect(clear.total).toBe('SCORE 1470');
        expect(clear.newBest).toBe(true);
        expect(clear.retry).toBe('RETRY');
        expect(clear.title).toBe('TITLE');
        expect(RESULT_NEW_BEST).toBe('NEW BEST!');
        expect(RESULT_RETRY).toBe('RETRY');
        expect(RESULT_TITLE).toBe('TITLE');
    });

    it('omits the escape row when there is no escape and sums the rows to the total', () => {
        const points = { survival: 70, stepOver: 0, stomp: 50, escape: 0, total: 120 };
        const hit = resultView(false, points, false);
        expect(hit.heading).toBe('GAME OVER');
        expect(hit.rows.map((row) => row.marker)).toEqual(['survival', 'stepOver', 'stomp']);
        expect(hit.newBest).toBe(false);
        const sum = hit.rows.reduce((total, row) => total + Number(row.text.slice(1)), 0);
        expect(sum).toBe(points.total);
        const sumAll = resultView(true, all, false).rows.reduce((total, row) => total + Number(row.text.slice(1)), 0);
        expect(sumAll).toBe(all.total);
    });

    it('has no Japanese in any string it shows', () => {
        for (const cleared of [true, false]) {
            for (const points of [all, { survival: 0, stepOver: 0, stomp: 0, escape: 0, total: 0 }]) {
                const view = resultView(cleared, points, true);
                const texts = [view.heading, view.total, view.retry, view.title, RESULT_NEW_BEST, ...view.rows.map((r) => r.text)];
                for (const text of texts) expect(JAPANESE.test(text)).toBe(false);
            }
        }
    });

    it('has four distinct result markers with distinct colours', () => {
        expect(RESULT_MARKERS).toEqual(['survival', 'stepOver', 'stomp', 'escape']);
        expect(new Set(RESULT_MARKERS.map((marker) => RESULT_MARKER_COLORS[marker])).size).toBe(4);
    });
});

describe('title figure bounds', () => {
    it('fits the figure horizontally on the 540 px screen', () => {
        expect(270 + FIGURE_BOUNDS.minX).toBeGreaterThanOrEqual(0);
        expect(270 + FIGURE_BOUNDS.maxX).toBeLessThanOrEqual(540);
        expect(FIGURE_BOUNDS.maxX - FIGURE_BOUNDS.minX).toBeLessThan(540);
    });
});
