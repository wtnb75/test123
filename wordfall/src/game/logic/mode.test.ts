import { describe, expect, it, vi } from 'vitest';
import type { KeyValueStorage } from 'best-store';
import { PANEL_RATIO } from '../params';
import { loadBest, recordBest } from './best';
import { cueState } from './chance';
import { createBestStores, cueFor, modeOf, panelRatioFor, targetFaces } from './mode';
import { planSpawn } from './panel';
import type { Word } from './words';

const shown = (mode: 'normal' | 'spell', tray: string[], word: string): string =>
    targetFaces(mode, tray, word)
        .map((f) => f.ch)
        .join('');
const matched = (tray: string[], word: string): boolean[] => targetFaces('spell', tray, word).map((f) => f.matched);

const targets: Word[] = [
    { en: 'CAT', ja: 'ねこ' },
    { en: 'CUP', ja: 'カップ' },
    { en: 'DOG', ja: 'いぬ' },
];

describe('modeOf', () => {
    it('starts the normal mode when no mode was chosen', () => {
        expect(modeOf()).toBe('normal');
        expect(modeOf({})).toBe('normal');
        expect(modeOf({ mode: 'other' })).toBe('normal');
    });

    it('starts the spell mode when it was chosen', () => {
        expect(modeOf({ mode: 'spell' })).toBe('spell');
    });
});

describe('targetFaces', () => {
    it('shows every letter in the normal mode', () => {
        expect(shown('normal', [], 'APPLE')).toBe('APPLE');
    });

    it('shows only the first letter at the start of a spell play', () => {
        expect(shown('spell', [], 'APPLE')).toBe('A____');
        expect(matched([], 'APPLE')).toEqual([false, false, false, false, false]);
    });

    it('opens the position a picked letter covers', () => {
        expect(shown('spell', ['L'], 'APPLE')).toBe('A__L_');
        expect(matched(['L'], 'APPLE')).toEqual([false, false, false, true, false]);
    });

    it('opens one position per copy of a repeated letter', () => {
        expect(shown('spell', ['P'], 'APPLE')).toBe('AP___');
        expect(shown('spell', ['P', 'P'], 'APPLE')).toBe('APP__');
    });

    it('covers the visible first letter before opening its later copy', () => {
        expect(shown('spell', ['C'], 'CLOCK')).toBe('C____');
        expect(matched(['C'], 'CLOCK')).toEqual([true, false, false, false, false]);
        expect(shown('spell', ['C', 'C'], 'CLOCK')).toBe('C__C_');
    });

    it('hides a position again once its letter is discarded', () => {
        expect(shown('spell', ['A', 'T'], 'CAT')).toBe('CAT');
        expect(shown('spell', ['A'], 'CAT')).toBe('CA_');
    });
});

describe('spell mode aids', () => {
    it('never spawns a panel', () => {
        expect(panelRatioFor('spell', PANEL_RATIO)).toBe(0);
        expect(panelRatioFor('spell', 1)).toBe(0);
        const plan = planSpawn(() => 0, [], targets, [], 200, panelRatioFor('spell', 1));
        expect(plan?.text).toHaveLength(1);
    });

    it('keeps the panel chance in the normal mode', () => {
        expect(panelRatioFor('normal', PANEL_RATIO)).toBe(PANEL_RATIO);
    });

    it('shows no reach or near cue, where the normal mode would', () => {
        const reachTray = ['A', 'T', 'U', 'P'];
        expect(cueFor('normal', reachTray, targets)).toEqual(cueState(reachTray, targets));
        expect(cueFor('normal', reachTray, targets).reach.has('C')).toBe(true);
        for (const tray of [reachTray, ['A', 'U']]) {
            const cue = cueFor('spell', tray, targets);
            expect(cue.reach.size).toBe(0);
            expect(cue.reachRows).toEqual([]);
            expect(cue.near.size).toBe(0);
        }
    });
});

const SPELL_KEY = 'wordfall.best.spell';
const LEGACY_SPELL_KEY = 'wordfall-spell.best';
const rawRecord = (score: number) => JSON.stringify({ score, label: `SCORE ${score}` });

const mapStorage = (data: Map<string, string>): KeyValueStorage => ({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
});

describe('createBestStores', () => {
    it('saves each mode under its own key', () => {
        const data = new Map<string, string>();
        const stores = createBestStores(() => mapStorage(data));
        recordBest(stores.normal, 500);
        expect(loadBest(stores.spell)).toBeNull();
        expect(recordBest(stores.spell, 100).isNew).toBe(true);
        expect(loadBest(stores.normal)).toBe(500);
        expect(loadBest(stores.spell)).toBe(100);
        expect([...data.keys()]).toEqual(['wordfall.best', SPELL_KEY]);
    });

    it('records a score of 0 in neither mode', () => {
        const data = new Map<string, string>();
        const stores = createBestStores(() => mapStorage(data));
        expect(recordBest(stores.normal, 0)).toEqual({ best: null, isNew: false });
        expect(recordBest(stores.spell, 0)).toEqual({ best: null, isNew: false });
        expect(data.size).toBe(0);
    });

    it('uses the browser storage by default', () => {
        const data = new Map<string, string>();
        vi.stubGlobal('localStorage', mapStorage(data));
        try {
            const stores = createBestStores();
            recordBest(stores.normal, 500);
            recordBest(stores.spell, 100);
            expect([...data.keys()]).toEqual(['wordfall.best', SPELL_KEY]);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('spell best record migration (B-223)', () => {
    it('shows a legacy record and writes the next save under the new key, keeping the legacy key', () => {
        const data = new Map([[LEGACY_SPELL_KEY, rawRecord(80)]]);
        const stores = createBestStores(() => mapStorage(data));
        expect(loadBest(stores.spell)).toBe(80);
        expect(recordBest(stores.spell, 100)).toEqual({ best: 100, isNew: true });
        expect(loadBest(stores.spell)).toBe(100);
        expect(JSON.parse(data.get(SPELL_KEY) ?? 'null').score).toBe(100);
        expect(data.get(LEGACY_SPELL_KEY)).toBe(rawRecord(80));
    });

    it('uses the higher score when both keys exist and keeps the legacy key', () => {
        const legacyHigher = new Map([
            [SPELL_KEY, rawRecord(100)],
            [LEGACY_SPELL_KEY, rawRecord(150)],
        ]);
        const a = createBestStores(() => mapStorage(legacyHigher));
        expect(loadBest(a.spell)).toBe(150);
        expect(recordBest(a.spell, 120)).toEqual({ best: 150, isNew: false });
        expect(legacyHigher.get(LEGACY_SPELL_KEY)).toBe(rawRecord(150));
        expect(JSON.parse(legacyHigher.get(SPELL_KEY) ?? 'null').score).toBe(100);

        const newerHigher = new Map([
            [SPELL_KEY, rawRecord(200)],
            [LEGACY_SPELL_KEY, rawRecord(150)],
        ]);
        const b = createBestStores(() => mapStorage(newerHigher));
        expect(loadBest(b.spell)).toBe(200);
        expect(recordBest(b.spell, 210)).toEqual({ best: 210, isNew: true });
        expect(newerHigher.get(LEGACY_SPELL_KEY)).toBe(rawRecord(150));
    });

    it('treats a corrupted legacy key as no record without throwing', () => {
        for (const raw of ['abc', '{"score":"1","label":"SCORE 1"}', '{"score":1}', '']) {
            const data = new Map([[LEGACY_SPELL_KEY, raw]]);
            const stores = createBestStores(() => mapStorage(data));
            expect(loadBest(stores.spell)).toBeNull();
            expect(recordBest(stores.spell, 50)).toEqual({ best: 50, isNew: true });
            expect(JSON.parse(data.get(SPELL_KEY) ?? 'null').score).toBe(50);
        }
    });

    it('still reads a valid new key when the legacy key is corrupted', () => {
        const data = new Map([
            [SPELL_KEY, rawRecord(120)],
            [LEGACY_SPELL_KEY, 'abc'],
        ]);
        expect(loadBest(createBestStores(() => mapStorage(data)).spell)).toBe(120);
    });

    it('leaves the normal record under wordfall.best unchanged even with a legacy spell key', () => {
        const data = new Map([[LEGACY_SPELL_KEY, rawRecord(999)]]);
        const stores = createBestStores(() => mapStorage(data));
        expect(loadBest(stores.normal)).toBeNull();
        expect(recordBest(stores.normal, 300)).toEqual({ best: 300, isNew: true });
        expect(JSON.parse(data.get('wordfall.best') ?? 'null').score).toBe(300);
        expect(loadBest(stores.spell)).toBe(999);
    });

    it('keeps the spell best in memory when reading throws or there is no storage', () => {
        const throwing = createBestStores(() => ({
            getItem: () => {
                throw new Error('denied');
            },
            setItem: () => {},
        }));
        expect(loadBest(throwing.spell)).toBeNull();
        expect(recordBest(throwing.spell, 20)).toEqual({ best: 20, isNew: true });
        expect(loadBest(throwing.spell)).toBe(20);

        const none = createBestStores(() => null);
        expect(loadBest(none.spell)).toBeNull();
        expect(recordBest(none.spell, 30)).toEqual({ best: 30, isNew: true });
        expect(loadBest(none.spell)).toBe(30);
    });
});
