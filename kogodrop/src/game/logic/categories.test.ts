import { describe, expect, it } from 'vitest';
import { POS_CATEGORY_VALUES, POS_VALUES, type PosCategory } from './types';
import {
    POS_CATEGORY_LABELS,
    categoriesOrDefault,
    getPosCategory,
    toggleCategory,
} from './categories';
import { createQuestionSequence, generateSlots, getPool, isCorrect } from './kogodrop';
import { recordWordAnswer, weightFromRecords } from './weakWords';
import { kogoList } from '../data/kogoList';

const NON_EMPTY_SUBSETS: PosCategory[][] = [];
for (let mask = 1; mask < 1 << POS_CATEGORY_VALUES.length; mask++) {
    NON_EMPTY_SUBSETS.push(POS_CATEGORY_VALUES.filter((_, i) => (mask & (1 << i)) !== 0));
}

const seededRng = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 0x100000000;
    };
};

describe('getPosCategory', () => {
    it('maps every pos value to one of the four categories', () => {
        for (const pos of POS_VALUES) {
            const category = getPosCategory(pos);
            if (pos.startsWith('形容詞')) expect(category).toBe('adjective');
            else if (pos.startsWith('動詞')) expect(category).toBe('verb');
            else if (pos === '副詞') expect(category).toBe('adverb');
            else expect(category).toBe('other');
        }
    });

    it('matches the shipped data counts (adjective 57, verb 38, adverb 20, other 21)', () => {
        const counts: Record<PosCategory, number> = { adjective: 0, verb: 0, adverb: 0, other: 0 };
        for (const entry of kogoList) counts[getPosCategory(entry.pos)]++;
        expect(counts).toEqual({ adjective: 57, verb: 38, adverb: 20, other: 21 });
    });
});

describe('categoriesOrDefault', () => {
    it('returns all categories when omitted or empty', () => {
        expect(categoriesOrDefault()).toEqual([...POS_CATEGORY_VALUES]);
        expect(categoriesOrDefault([])).toEqual([...POS_CATEGORY_VALUES]);
    });

    it('normalizes a subset into the canonical order without duplicates', () => {
        expect(categoriesOrDefault(['adverb', 'adjective', 'adverb'])).toEqual(['adjective', 'adverb']);
    });

    it('falls back to all categories when nothing valid is selected', () => {
        expect(categoriesOrDefault(['unknown' as PosCategory])).toEqual([...POS_CATEGORY_VALUES]);
    });
});

describe('toggleCategory', () => {
    it('removes a selected category when more than one is selected', () => {
        expect(toggleCategory([...POS_CATEGORY_VALUES], 'verb')).toEqual(['adjective', 'adverb', 'other']);
    });

    it('adds an unselected category in canonical order', () => {
        expect(toggleCategory(['adverb', 'other'], 'adjective')).toEqual(['adjective', 'adverb', 'other']);
    });

    it('never allows the last selected category to be removed', () => {
        expect(toggleCategory(['adverb'], 'adverb')).toEqual(['adverb']);
    });

    it('treats an empty/invalid selection as all categories before toggling', () => {
        expect(toggleCategory([], 'adjective')).toEqual(['verb', 'adverb', 'other']);
    });
});

describe('POS_CATEGORY_LABELS', () => {
    it('has the four Japanese labels', () => {
        expect(POS_CATEGORY_LABELS).toEqual({
            adjective: '形容詞',
            verb: '動詞',
            adverb: '副詞',
            other: 'その他',
        });
    });
});

describe('category selection on the shipped data', () => {
    const modes = [
        { slot: 'jp' as const, tile: 'kogo' as const },
        { slot: 'en' as const, tile: 'kogo' as const },
        { slot: 'kogo' as const, tile: 'en' as const },
    ] as const;

    it('keeps the same pool and question sequence when all categories are selected', () => {
        const noSelection = getPool(kogoList, 'normal');
        const allSelected = getPool(kogoList, 'normal', false, [...POS_CATEGORY_VALUES]);
        expect(allSelected).toEqual(noSelection);

        const before = createQuestionSequence(noSelection, 20, seededRng(42));
        const after = createQuestionSequence(allSelected, 20, seededRng(42));
        expect(after).toEqual(before);
    });

    it('produces a 30-question sequence for every selection on every difficulty', () => {
        for (const categories of NON_EMPTY_SUBSETS) {
            for (const difficulty of ['easy', 'normal', 'hard'] as const) {
                const pool = getPool(kogoList, difficulty, false, categories);
                expect(pool.length, `${categories.join('+')} ${difficulty}`).toBeGreaterThan(0);
                for (const entry of pool) {
                    expect(categories).toContain(getPosCategory(entry.pos));
                }
                const sequence = createQuestionSequence(pool, 30, seededRng(7));
                expect(sequence).toHaveLength(30);
                for (const entry of sequence) {
                    expect(categories).toContain(getPosCategory(entry.pos));
                }
                if (pool.length > 1) {
                    for (let i = 1; i < sequence.length; i++) {
                        expect(sequence[i].id).not.toBe(sequence[i - 1].id);
                    }
                }
            }
        }
    });

    it('produces four slots with one correct answer for every selection, difficulty and mode', () => {
        for (const categories of NON_EMPTY_SUBSETS) {
            for (const difficulty of ['easy', 'normal', 'hard'] as const) {
                const pool = getPool(kogoList, difficulty, false, categories);
                for (const { slot, tile } of modes) {
                    const rng = seededRng(11);
                    for (const correct of pool) {
                        const slots = generateSlots(correct, pool, slot, rng, 4, tile);
                        expect(slots).toHaveLength(4);
                        expect(slots.filter((s) => isCorrect(correct, s, slot))).toHaveLength(1);
                        for (const choice of slots) {
                            expect(categories).toContain(getPosCategory(choice.pos));
                        }
                    }
                }
            }
        }
    });

    it('keeps one correct slot at 4, 5 and 6 slots with adaptive pools for every selection', () => {
        const adaptivePairs = [
            ['easy', 'easy'], ['easy', 'normal'], ['easy', 'hard'],
            ['normal', 'normal'], ['normal', 'hard'], ['hard', 'hard'],
        ] as const;
        for (const categories of NON_EMPTY_SUBSETS) {
            for (const [questionDifficulty, poolDifficulty] of adaptivePairs) {
                const questions = getPool(kogoList, questionDifficulty, false, categories);
                const pool = getPool(kogoList, poolDifficulty, false, categories);
                for (const { slot, tile } of modes) {
                    for (const slotCount of [4, 5, 6]) {
                        const rng = seededRng(11);
                        for (const correct of questions) {
                            const slots = generateSlots(correct, pool, slot, rng, slotCount, tile);
                            const label = `${correct.id} ${categories.join('+')} ${questionDifficulty}->${poolDifficulty} ${slot} ${slotCount}`;
                            expect(slots, label).toHaveLength(slotCount);
                            expect(slots.filter((s) => isCorrect(correct, s, slot)), label).toHaveLength(1);
                            for (const choice of slots) {
                                expect(categories, label).toContain(getPosCategory(choice.pos));
                            }
                        }
                    }
                }
            }
        }
    });

    it('records answers by word id and weights the filtered pool with those records', () => {
        for (const categories of NON_EMPTY_SUBSETS) {
            const pool = getPool(kogoList, 'normal', false, categories);
            const heavy = pool[pool.length - 1];
            const records = recordWordAnswer({}, heavy.id, false);
            expect(Object.keys(records)).toEqual([heavy.id]);
            const weightOf = weightFromRecords(() => records);
            expect(weightOf(heavy)).toBeGreaterThan(1);
            const evenRng = () => 0.5;
            const sequence = createQuestionSequence(pool, Math.min(pool.length, 10), evenRng, new Set(), weightOf);
            expect(sequence[0].id).toBe(heavy.id);
            for (const entry of sequence) {
                expect(categories).toContain(getPosCategory(entry.pos));
            }
        }
    });
});
