import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import { P } from '../params';
import { titleBestText } from './best';
import {
    DEFAULT_DIFFICULTY, DIFFICULTIES, DIFFICULTY_VALUES, DifficultyStore,
    difficultyBestMode, difficultyProgressMode, difficultyValues,
    isDifficulty, parseDifficulty, type Difficulty,
} from './difficulty';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
    const data = { ...initial };
    return {
        data,
        getItem: (key) => data[key] ?? null,
        setItem: (key, value) => {
            data[key] = value;
        },
    };
}

const storeOf = (storage: () => KeyValueStorage | null) => new DifficultyStore('minoclimb', { storage });
const TODAY = '2026-12-31';

describe('difficulty values (docs/spec.md "難易度")', () => {
    it('gives slow a much longer telegraph and more landing mistakes, and keeps normal at today’s values', () => {
        expect(difficultyValues('slow')).toEqual({ telegraphTime: 2, aiMistakeRate: 0.5 });
        expect(difficultyValues('normal')).toEqual({ telegraphTime: 0.9, aiMistakeRate: 0.2 });
        expect(difficultyValues('slow')).toEqual({
            telegraphTime: P.TELEGRAPH_TIME_SLOW, aiMistakeRate: P.AI_MISTAKE_RATE_SLOW,
        });
        expect(difficultyValues('normal')).toEqual({
            telegraphTime: P.TELEGRAPH_TIME, aiMistakeRate: P.AI_MISTAKE_RATE,
        });
    });

    it('lists slow first (left turtle) and normal second (right rabbit), with normal as the default', () => {
        expect(DIFFICULTIES).toEqual(['slow', 'normal']);
        expect(DEFAULT_DIFFICULTY).toBe('normal');
    });

    it('hands out a copy, so a caller cannot change the table', () => {
        const values = difficultyValues('slow');
        values.telegraphTime = 99;
        expect(DIFFICULTY_VALUES.slow.telegraphTime).toBe(2);
    });
});

describe('reading and writing the chosen difficulty', () => {
    it('accepts only slow and normal', () => {
        expect(isDifficulty('slow')).toBe(true);
        expect(isDifficulty('normal')).toBe(true);
        expect(isDifficulty('fast')).toBe(false);
        expect(isDifficulty(null)).toBe(false);
        expect(isDifficulty(1)).toBe(false);
    });

    it('parses saved values and treats anything else as no choice', () => {
        expect(parseDifficulty(JSON.stringify({ level: 'slow' }))).toBe('slow');
        expect(parseDifficulty(JSON.stringify({ level: 'normal' }))).toBe('normal');
        for (const raw of [null, '', 'not json', 'null', '[]', '{}', '{"level":"fast"}', '{"level":1}', 'slow']) {
            expect(parseDifficulty(raw)).toBeNull();
        }
    });

    it('falls back to normal when nothing is saved', () => {
        const storage = memoryStorage();
        expect(storeOf(() => storage).load()).toBe('normal');
        expect(storeOf(() => null).load()).toBe('normal');
    });

    it('saves the choice under minoclimb.difficulty and reads it back from a new store', () => {
        const storage = memoryStorage();
        const first = storeOf(() => storage);
        first.save('slow');
        expect(first.key).toBe('minoclimb.difficulty');
        expect(JSON.parse(storage.data['minoclimb.difficulty'])).toEqual({ level: 'slow' });
        expect(storeOf(() => storage).load()).toBe('slow');

        first.save('normal');
        expect(JSON.parse(storage.data['minoclimb.difficulty'])).toEqual({ level: 'normal' });
    });

    it('treats corrupt or unusable saved values as normal', () => {
        for (const raw of ['not json', '{"level":"fast"}', '[]', 'null']) {
            const storage = memoryStorage({ 'minoclimb.difficulty': raw });
            expect(storeOf(() => storage).load()).toBe('normal');
            // A new choice overwrites the broken value.
            storeOf(() => storage).save('slow');
            expect(JSON.parse(storage.data['minoclimb.difficulty'])).toEqual({ level: 'slow' });
        }
    });

    it('never throws when reading or writing throws and keeps the choice in memory for this page', () => {
        const throwingRead: KeyValueStorage = {
            getItem: () => {
                throw new Error('read failed');
            },
            setItem: () => {},
        };
        const readFails = storeOf(() => throwingRead);
        expect(readFails.load()).toBe('normal');
        readFails.save('slow');
        expect(readFails.load()).toBe('slow');

        const throwingWrite: KeyValueStorage = {
            getItem: () => null,
            setItem: () => {
                throw new Error('quota');
            },
        };
        const writeFails = storeOf(() => throwingWrite);
        writeFails.save('slow');
        expect(writeFails.load()).toBe('slow');
    });

    it('ignores a value that is not a difficulty', () => {
        const storage = memoryStorage();
        const store = storeOf(() => storage);
        store.save('fast' as Difficulty);
        expect(storage.data['minoclimb.difficulty']).toBeUndefined();
        expect(store.load()).toBe('normal');
    });
});

describe('best records per difficulty (docs/spec.md "難易度", "記録（ベスト）")', () => {
    const storeFor = (difficulty: Difficulty, storage: () => KeyValueStorage | null) =>
        new BestStore('minoclimb', { storage, today: () => TODAY, mode: difficultyBestMode(difficulty) });

    it('keeps minoclimb.best as the normal record and gives slow its own key', () => {
        expect(difficultyBestMode('normal')).toBeUndefined();
        expect(difficultyBestMode('slow')).toBe('slow');
        expect(storeFor('normal', () => null).key).toBe('minoclimb.best');
        expect(storeFor('slow', () => null).key).toBe('minoclimb.best.slow');
    });

    it('reads the existing minoclimb.best record as the normal one and leaves it alone for slow', () => {
        const storage = memoryStorage({
            'minoclimb.best': JSON.stringify({ score: 2009, label: 'STAGE 2  ↑ 9', date: TODAY }),
        });
        const normal = storeFor('normal', () => storage);
        const slow = storeFor('slow', () => storage);

        expect(titleBestText(normal)).toBe('BEST  STAGE 2  ↑ 9');
        expect(titleBestText(slow)).toBeNull();

        slow.record(1010, 'STAGE 1  ↑ 10');
        expect(storage.data['minoclimb.best']).toBe(JSON.stringify({ score: 2009, label: 'STAGE 2  ↑ 9', date: TODAY }));
        expect(JSON.parse(storage.data['minoclimb.best.slow'])).toEqual({
            score: 1010, label: 'STAGE 1  ↑ 10', date: TODAY,
        });
        expect(titleBestText(slow)).toBe('BEST  STAGE 1  ↑ 10');
        expect(titleBestText(normal)).toBe('BEST  STAGE 2  ↑ 9');

        normal.record(1001, 'STAGE 1  ↑ 1');
        expect(titleBestText(slow)).toBe('BEST  STAGE 1  ↑ 10');
    });

    it('keeps progress on the unsuffixed key for normal and gives slow its own key', () => {
        expect(difficultyProgressMode('normal')).toBeUndefined();
        expect(difficultyProgressMode('slow')).toBe('slow');
    });
});
