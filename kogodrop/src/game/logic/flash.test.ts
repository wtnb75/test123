import { describe, expect, it } from 'vitest';
import { kogoList } from '../data/kogoList';
import { exampleSentences } from '../data/exampleSentences';
import {
    FLASH_DURATION_CORRECT_MS,
    FLASH_DURATION_WRONG_MS,
    FLASH_DURATION_WRONG_WITH_EXAMPLE_MS,
    FLASH_EXAMPLE_FONT_PX,
    planFlash,
} from './flash';
import { computeScreenSize, fitScale } from './screen';
import type { ExampleSentence } from './types';

const example = (word: string, verified: boolean, sentence = `sample ${word}`): ExampleSentence => ({
    sentence,
    translation: 'translation',
    highlights: [{ word, form: word }],
    verified,
});

describe('planFlash (docs/spec.md "正誤フラッシュ表示のルール")', () => {
    it('shows the verified example and holds a wrong flash for 4 seconds', () => {
        const ex = example('あはれ', true);
        const plan = planFlash(false, 'あはれ', [ex]);
        expect(plan.example).toBe(ex);
        expect(plan.durationMs).toBe(4000);
        expect(FLASH_DURATION_WRONG_WITH_EXAMPLE_MS).toBe(4000);
    });

    it('shows no example and keeps 2.5 seconds for a wrong answer with no example', () => {
        const plan = planFlash(false, 'あはれ', []);
        expect(plan.example).toBeUndefined();
        expect(plan.durationMs).toBe(2500);
        expect(FLASH_DURATION_WRONG_MS).toBe(2500);
    });

    it('shows no example and keeps 2.5 seconds when only unverified examples match', () => {
        const plan = planFlash(false, 'あはれ', [example('あはれ', false)]);
        expect(plan.example).toBeUndefined();
        expect(plan.durationMs).toBe(2500);
    });

    it('picks the first verified example when an unverified one comes first', () => {
        const bad = example('あはれ', false, 'unverified');
        const good = example('あはれ', true, 'verified');
        const plan = planFlash(false, 'あはれ', [bad, good]);
        expect(plan.example).toBe(good);
        expect(plan.durationMs).toBe(4000);
    });

    it('shows no example for a correct answer even when an example exists', () => {
        const plan = planFlash(true, 'あはれ', [example('あはれ', true)]);
        expect(plan.example).toBeUndefined();
    });

    it('keeps the correct-answer duration as it is', () => {
        const plan = planFlash(true, 'あはれ', []);
        expect(plan.example).toBeUndefined();
        expect(plan.durationMs).toBe(1200);
        expect(FLASH_DURATION_CORRECT_MS).toBe(1200);
    });

    it('looks up a real word in the shipped example data', () => {
        const withExample = kogoList.find((e) => e.verified && e.word === 'あはれ')!;
        const withoutExample = kogoList.find(
            (e) => e.verified && !exampleSentences.some((ex) => ex.highlights.some((h) => h.word === e.word))
        )!;
        expect(planFlash(false, withExample.word, exampleSentences).durationMs).toBe(4000);
        expect(planFlash(false, withExample.word, exampleSentences).example).toBeDefined();
        expect(planFlash(false, withoutExample.word, exampleSentences).example).toBeUndefined();
        expect(planFlash(false, withoutExample.word, exampleSentences).durationMs).toBe(2500);
    });
});

describe('flash example text size on the smallest screen (375 x 550)', () => {
    it('shows the example sentence at 11px or more after scaling', () => {
        const scale = fitScale(computeScreenSize(375, 550), 375, 550);
        expect(FLASH_EXAMPLE_FONT_PX * scale).toBeGreaterThanOrEqual(11);
    });
});
