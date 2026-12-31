import { describe, expect, it } from 'vitest';
import {
    clearHeading, fitFontSize, FIRST_STAGE, GAME_OVER_HEADING, HEADING_MAX_SIZE, HEADING_MAX_WIDTH,
    HEADING_MIN_SIZE, heightText, hudText, stageAfter, tetrisScoreText, titleStart, type StageStart,
} from './stage';

const JAPANESE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;

describe('stageAfter (docs/spec/stages.md "stage number")', () => {
    it('starts at stage 1 from the Title whatever stage was being played', () => {
        expect(FIRST_STAGE).toBe(1);
        expect(stageAfter('start', 1)).toBe(1);
        expect(stageAfter('start', 7)).toBe(1);
    });

    it('goes on to stage n + 1 after a clear: 1 -> 2, 2 -> 3, 998 -> 999', () => {
        expect(stageAfter('next', 1)).toBe(2);
        expect(stageAfter('next', 2)).toBe(3);
        expect(stageAfter('next', 998)).toBe(999);
    });

    it('keeps the stage for "again" (a retry after a loss, or R after a clear), at stage 1 and at stage 5', () => {
        expect(stageAfter('again', 1)).toBe(1);
        expect(stageAfter('again', 5)).toBe(5);
    });

    it('forgets the stage when going back to the Title', () => {
        expect(stageAfter('title', 12)).toBe(1);
    });

    it('walks a whole session: START, clear, clear, lose and retry, back to the Title, START', () => {
        const path: [StageStart, number][] = [
            ['start', 1], ['next', 2], ['next', 3], ['again', 3], ['again', 3], ['title', 1], ['start', 1],
        ];
        let stage = 1;
        for (const [how, expected] of path) {
            stage = stageAfter(how, stage);
            expect(stage).toBe(expected);
        }
    });
});

describe('titleStart (docs/spec.md "進行の保存")', () => {
    it('keeps the single START button (stage 1) when there is no record or the saved stage is 1', () => {
        expect(titleStart(null)).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
        expect(titleStart(1)).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
    });

    it('shows the resume button and STAGE 1 when the saved stage is 2 or more', () => {
        expect(titleStart(2)).toEqual({
            primary: { label: '▶ STAGE 2', stage: 2 },
            secondary: { label: 'STAGE 1', stage: 1 },
        });
        expect(titleStart(12)).toEqual({
            primary: { label: '▶ STAGE 12', stage: 12 },
            secondary: { label: 'STAGE 1', stage: 1 },
        });
    });

    it('keeps the start labels free of Japanese', () => {
        for (const label of [titleStart(null).primary.label, titleStart(3).primary.label, titleStart(3).secondary?.label]) {
            expect(label).toBeDefined();
            expect(label).not.toMatch(JAPANESE);
        }
    });
});

describe('texts (docs/spec/stages.md テスト観点)', () => {
    it('builds the HUD line with the stage and the height with an up arrow', () => {
        expect(heightText(7, 15)).toBe('↑ 7 / 15');
        expect(hudText(1, 0, 15)).toBe('STAGE 1  ↑ 0 / 15');
        expect(hudText(12, 7, 15)).toBe('STAGE 12  ↑ 7 / 15');
    });

    it('builds the demo HUD without a stage', () => {
        expect(hudText(null, 7, 15)).toBe('↑ 7 / 15');
    });

    it('builds the stacking-side tetris score line under the HUD', () => {
        expect(tetrisScoreText(0)).toBe('SCORE 0');
        expect(tetrisScoreText(1300)).toBe('SCORE 1300');
    });

    it('builds the cleared heading with the stage that was cleared, and the game-over heading', () => {
        expect(clearHeading(1)).toBe('STAGE 1 CLEAR');
        expect(clearHeading(12)).toBe('STAGE 12 CLEAR');
        expect(GAME_OVER_HEADING).toBe('GAME OVER');
    });

    it('keeps every screen label free of Japanese', () => {
        const labels = [
            heightText(0, 15), hudText(1, 0, 15), hudText(null, 0, 15), tetrisScoreText(100),
            clearHeading(1), GAME_OVER_HEADING,
        ];
        for (const label of labels) expect(label).not.toMatch(JAPANESE);
    });
});

describe('fitFontSize (the cleared heading must fit 340 px, 18.3 to 40 px)', () => {
    // Independent model of the text width: letters 0.7 em, digits 0.6 em, spaces 0.3 em.
    const widthOf = (text: string) => (size: number) => {
        let em = 0;
        for (const ch of text) em += /[0-9]/.test(ch) ? 0.6 : ch === ' ' ? 0.3 : 0.7;
        return em * size;
    };
    // Brute force written separately from the implementation: scan every whole size upwards.
    const oracle = (measure: (s: number) => number): number => {
        let best = HEADING_MIN_SIZE;
        for (let s = 19; s <= HEADING_MAX_SIZE; s++) if (measure(s) <= HEADING_MAX_WIDTH) best = s;
        return best;
    };

    it('has the numbers the spec states', () => {
        expect(HEADING_MAX_SIZE).toBe(40);
        expect(HEADING_MIN_SIZE).toBe(18.3);
        expect(HEADING_MAX_WIDTH).toBe(340);
    });

    it('keeps "STAGE 1 CLEAR" at 40 px, and shrinks "STAGE 999 CLEAR" below it to fit', () => {
        expect(widthOf(clearHeading(1))(40)).toBeLessThanOrEqual(HEADING_MAX_WIDTH);
        const measure = widthOf(clearHeading(999));
        expect(measure(40)).toBeGreaterThan(HEADING_MAX_WIDTH);
        const size = fitFontSize(measure, HEADING_MAX_WIDTH);
        expect(size).toBeLessThan(40);
        expect(measure(size)).toBeLessThanOrEqual(HEADING_MAX_WIDTH);
        expect(measure(size + 1)).toBeGreaterThan(HEADING_MAX_WIDTH);
    });

    it('fits stages 1, 99 and 999 within 340 px and never under the 18.3 px floor', () => {
        for (const stage of [1, 9, 10, 99, 100, 999]) {
            const measure = widthOf(clearHeading(stage));
            const size = fitFontSize(measure, HEADING_MAX_WIDTH);
            expect(size).toBeGreaterThanOrEqual(HEADING_MIN_SIZE);
            expect(size).toBeLessThanOrEqual(HEADING_MAX_SIZE);
            expect(measure(size)).toBeLessThanOrEqual(HEADING_MAX_WIDTH);
        }
    });

    it('agrees with the brute-force oracle for many text widths, and exercises both the shrinking and the floor', () => {
        let shrunk = 0;
        let atFloor = 0;
        for (let em = 4; em <= 40; em += 0.5) {
            const measure = (s: number) => em * s;
            const size = fitFontSize(measure, HEADING_MAX_WIDTH);
            if (size !== oracle(measure)) expect.fail(`em ${em}: ${size} != ${oracle(measure)}`);
            if (size < HEADING_MAX_SIZE) shrunk++;
            if (size === HEADING_MIN_SIZE) atFloor++;
        }
        expect(shrunk).toBeGreaterThan(0);
        expect(atFloor).toBeGreaterThan(0);
    });

    it('returns the largest size when the text already fits, and the floor when nothing fits', () => {
        expect(fitFontSize(() => 100, 340)).toBe(40);
        expect(fitFontSize(() => 1000, 340)).toBe(HEADING_MIN_SIZE);
    });

    it('accepts the width exactly equal to the limit', () => {
        expect(fitFontSize((s) => (s === 33 ? 340 : s < 33 ? 100 : 400), 340)).toBe(33);
    });
});
