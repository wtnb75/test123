import { ProgressStore, progressKey, type KeyValueStorage } from 'progress';
import { describe, expect, it } from 'vitest';
import { STAGE_COUNT, LIVES } from '../params';
import { GAME_ID } from './best';
import { reachedAfterClear, saveReachedStage, titleStart } from './progress';
import { GameSession } from './session';
import { ballCount, isReady } from './physics';

class MapStorage implements KeyValueStorage {
    map = new Map<string, string>();
    getItem(key: string) {
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.map.set(key, value);
    }
}

const KEY = 'flipbreak.progress';
const newStore = (s: KeyValueStorage | null) => new ProgressStore(GAME_ID, { storage: () => s });

describe('reachedAfterClear', () => {
    it('saves the next stage on a clear', () => {
        expect(reachedAfterClear(1)).toBe(2);
        expect(reachedAfterClear(4)).toBe(5);
        expect(reachedAfterClear(9)).toBe(10);
    });

    it('never exceeds STAGE_COUNT, so the all-clear keeps stage 10', () => {
        expect(reachedAfterClear(STAGE_COUNT)).toBe(STAGE_COUNT);
        expect(reachedAfterClear(11)).toBe(STAGE_COUNT);
        expect(reachedAfterClear(99)).toBe(STAGE_COUNT);
    });
});

describe('saveReachedStage and the shared progress store', () => {
    it('uses the shared key flipbreak.progress', () => {
        expect(newStore(null).key).toBe(KEY);
        expect(progressKey(GAME_ID)).toBe(KEY);
    });

    it('writes the next stage as {"reached": n} and only goes up', () => {
        const s = new MapStorage();
        saveReachedStage(newStore(s), 1);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: 2 });

        // Starting over from STAGE 1 never lowers the saved stage.
        saveReachedStage(newStore(s), 1);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: 2 });

        saveReachedStage(newStore(s), 4);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: 5 });
        saveReachedStage(newStore(s), 2);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: 5 });
    });

    it('does not go past STAGE_COUNT on an all-clear or repeated last-stage clears', () => {
        const s = new MapStorage();
        saveReachedStage(newStore(s), STAGE_COUNT);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: STAGE_COUNT });
        saveReachedStage(newStore(s), STAGE_COUNT - 1);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: STAGE_COUNT });
    });

    it('uses separate keys from the best record', () => {
        const s = new MapStorage();
        s.map.set('flipbreak.best', JSON.stringify({ score: 999, label: 'STAGE 5', date: '2026-01-01' }));
        saveReachedStage(newStore(s), 2);
        expect(JSON.parse(s.map.get('flipbreak.best')!)).toMatchObject({ score: 999, label: 'STAGE 5' });
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: 3 });
    });

    it('treats a broken value as no record and overwrites it on the next clear', () => {
        const s = new MapStorage();
        s.map.set(KEY, 'not json');
        expect(newStore(s).load()).toBeNull();
        saveReachedStage(newStore(s), 1);
        expect(JSON.parse(s.map.get(KEY)!)).toEqual({ reached: 2 });

        s.map.set(KEY, JSON.stringify({ reached: 0 }));
        expect(newStore(s).load()).toBeNull();
    });

    it('keeps progress in memory for the page when storage is missing or throws', () => {
        const store = newStore(null);
        expect(store.load()).toBeNull();
        expect(saveReachedStage(store, 2)).toBe(3);
        expect(store.load()).toBe(3);

        const blocked: KeyValueStorage = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        const mem = newStore(blocked);
        expect(mem.load()).toBeNull();
        expect(saveReachedStage(mem, 5)).toBe(6);
        expect(mem.load()).toBe(6);
    });
});

describe('titleStart', () => {
    it('shows START (stage 1) with no record or a saved stage of 1', () => {
        expect(titleStart(null)).toEqual({
            primary: { label: 'START', stage: 1 },
            secondary: null,
        });
        expect(titleStart(1)).toEqual({
            primary: { label: 'START', stage: 1 },
            secondary: null,
        });
    });

    it('shows the resume and STAGE 1 buttons when the saved stage is 2 or more', () => {
        expect(titleStart(2)).toEqual({
            primary: { label: '▶ STAGE 2', stage: 2 },
            secondary: { label: 'STAGE 1', stage: 1 },
        });
        expect(titleStart(7)).toEqual({
            primary: { label: '▶ STAGE 7', stage: 7 },
            secondary: { label: 'STAGE 1', stage: 1 },
        });
        expect(titleStart(STAGE_COUNT)).toEqual({
            primary: { label: '▶ STAGE 10', stage: 10 },
            secondary: { label: 'STAGE 1', stage: 1 },
        });
    });

    it('keeps the resume stage within 1..STAGE_COUNT and rejects invalid values', () => {
        expect(titleStart(99)).toEqual({
            primary: { label: `▶ STAGE ${STAGE_COUNT}`, stage: STAGE_COUNT },
            secondary: { label: 'STAGE 1', stage: 1 },
        });
        expect(titleStart(0)).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
        expect(titleStart(-3)).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
        expect(titleStart(2.5)).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
        expect(titleStart(Number.NaN)).toEqual({ primary: { label: 'START', stage: 1 }, secondary: null });
    });
});

describe('GameSession reports the stage clear that saves progress', () => {
    const idle = { left: false, right: false, charge: false };

    it('sets stageCleared on the frame a stage is cleared, once, and not before', () => {
        const session = new GameSession(1);
        // Bring the stage to its last block, then break it so the physics step sees the clear.
        session.world.blocks.forEach((b, i) => (b.alive = i === 0));
        expect(session.frame(idle, 16).stageCleared).toBe(false);
        session.world.blocks[0].alive = false;
        const cleared = session.frame(idle, 20);
        expect(cleared.stageCleared).toBe(true);
        expect(session.phase).toBe('stageClear');
        // While `stageClear` waits, the signal stays off; the next clear (next stage) fires again.
        expect(session.frame(idle, 16).stageCleared).toBe(false);
    });

    it('reports the all-clear of the last stage too', () => {
        const session = new GameSession(STAGE_COUNT);
        session.world.blocks.forEach((b) => (b.alive = false));
        const ev = session.frame(idle, 20);
        expect(ev.stageCleared).toBe(true);
        expect(session.message).toBe('ALL CLEAR');
    });
});

describe('continuing starts the chosen stage fresh', () => {
    it('starts a GameSession at the given stage with score 0, full lives, ball in the lane, flippers down', () => {
        const session = new GameSession(6);
        expect(session.stage).toBe(6);
        expect(session.score).toBe(0);
        expect(session.lives).toBe(LIVES);
        expect(session.phase).toBe('playing');
        expect(session.charge).toBe(0);
        expect(ballCount(session.world)).toBe(1);
        expect(isReady(session.world.ball)).toBe(true);
        expect(session.world.ball.vx).toBe(0);
        expect(session.world.ball.vy).toBe(0);
        expect(session.world.stopper === true).toBe(false);
        expect(session.lives).toBe(3);
        // The blocks are stage 6's, not stage 1's: stage 6 has 24 blocks over 4 rows; stage 1 has 3 rows.
        expect(session.world.blocks.filter((b) => b.alive).length).toBe(24);
        expect(Math.max(...session.world.blocks.map((b) => b.row))).toBe(3);
        // Flippers rest at the starting angle with no angular speed.
        for (const flipper of session.world.flippers) expect(flipper.a).toBeCloseTo(28 * (Math.PI / 180), 10);
        expect(session.world.flippers.every((f) => f.omega === 0)).toBe(true);
    });
});
