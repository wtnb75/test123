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

describe('createBestStores', () => {
    it('saves each mode under its own key', () => {
        const data = new Map<string, string>();
        const storage: KeyValueStorage = {
            getItem: (k) => data.get(k) ?? null,
            setItem: (k, v) => void data.set(k, v),
        };
        const stores = createBestStores(() => storage);
        recordBest(stores.normal, 500);
        expect(loadBest(stores.spell)).toBeNull();
        expect(recordBest(stores.spell, 100).isNew).toBe(true);
        expect(loadBest(stores.normal)).toBe(500);
        expect(loadBest(stores.spell)).toBe(100);
        expect([...data.keys()]).toEqual(['wordfall.best', 'wordfall-spell.best']);
    });

    it('records a score of 0 in neither mode', () => {
        const data = new Map<string, string>();
        const stores = createBestStores(() => ({
            getItem: (k) => data.get(k) ?? null,
            setItem: (k, v) => void data.set(k, v),
        }));
        expect(recordBest(stores.normal, 0)).toEqual({ best: null, isNew: false });
        expect(recordBest(stores.spell, 0)).toEqual({ best: null, isNew: false });
        expect(data.size).toBe(0);
    });

    it('uses the browser storage by default', () => {
        const data = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (k: string) => data.get(k) ?? null,
            setItem: (k: string, v: string) => void data.set(k, v),
        });
        try {
            const stores = createBestStores();
            recordBest(stores.normal, 500);
            recordBest(stores.spell, 100);
            expect([...data.keys()]).toEqual(['wordfall.best', 'wordfall-spell.best']);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
