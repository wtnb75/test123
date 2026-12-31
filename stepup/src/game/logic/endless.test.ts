import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStorage } from 'best-store';
import {
    ENDLESS_MODE,
    GOAL_VIEW_MARGIN,
    PX_PER_METER,
    STAGE_ENEMIES,
    STAGE_ITEMS,
    STAGE_SPIKES,
    STAGE_WALLS,
    STAGES,
} from '../params';
import { createWarn } from './bullets';
import { displayMeters, spawnInterval, bulletsPerSpawn, diagonalChance } from './difficulty';
import { stageItems } from './items';
import { enemiesFor, spikesFor } from './hazards';
import { hudText, resultStageText, resultTexts } from './layout';
import { createSim, stepSim } from './sim';
import { wallsFor } from './walls';
import { ENDLESS_STAGE, stageForMode } from './stages';
import { resultPlan } from './stages';
import {
    endlessBestRowText,
    recordEndlessRun,
    recordRun,
    titleBestLine,
    titleEndlessBestText,
} from './best';

const [ONE, , THREE] = STAGES;
const H = 528;
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;

class MapStorage implements KeyValueStorage {
    map = new Map<string, string>();
    sets = 0;
    getItem(key: string) {
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string) {
        this.sets++;
        this.map.set(key, value);
    }
}

const stores = (s: MapStorage = new MapStorage()) => ({
    stage: new BestStore('stepup', { storage: () => s, today: () => '2026-12-31' }),
    endless: new BestStore('stepup', { storage: () => s, today: () => '2026-12-31', mode: 'endless' }),
    storage: s,
});

describe('endless sim', () => {
    it('starts on stage 3 data with no goal platform', () => {
        const s = createSim(H, undefined, ENDLESS_MODE);
        expect(s.mode).toBe('endless');
        expect(s.stage).toBe(ENDLESS_STAGE);
        expect(s.stage.number).toBe(3);
        expect(s.platforms.map((p) => p.kind)).toEqual(['ground']);
        expect(Number.isFinite(s.goalY)).toBe(false);
    });

    it('never clears even far above the stage 3 goal height', () => {
        const s = createSim(H, undefined, ENDLESS_MODE);
        s.field.spawnTimer = 1e9;
        s.player.y = s.startY - 500 * PX_PER_METER;
        s.player.vy = 0;
        s.player.onGround = false;
        s.highestFeetY = s.player.y;
        s.viewTop = s.player.y - 100;
        stepSim(s, 0, 0, 1 / 60, () => 0.5);
        expect(s.outcome).toBeNull();
        expect(s.highestFeetY).toBe(s.startY - 500 * PX_PER_METER);
    });

    it('keeps scrolling past the stage 3 goal instead of stopping at the goal view margin', () => {
        const endless = createSim(528, undefined, ENDLESS_MODE);
        endless.field.spawnTimer = 1e9;
        endless.player.y = endless.startY - 300 * PX_PER_METER;
        endless.player.vy = 0;
        endless.player.onGround = false;
        endless.highestFeetY = endless.player.y;
        endless.viewTop = endless.player.y - 100;
        const before = endless.viewTop;
        stepSim(endless, 0, 0, 0.1, () => 0.5);
        expect(endless.viewTop).toBeCloseTo(before - 45 * 0.1, 8);

        const stage = createSim(528, THREE);
        stage.field.spawnTimer = 1e9;
        stage.viewTop = stage.goalY - GOAL_VIEW_MARGIN;
        stepSim(stage, 0, 0, 0.1, () => 0.5);
        expect(stage.viewTop).toBe(stage.goalY - GOAL_VIEW_MARGIN);
    });

    it('still ends left-behind and on a fatal hit', () => {
        const left = createSim(H, undefined, ENDLESS_MODE);
        left.field.spawnTimer = 1e9;
        left.player.y = left.viewTop + H + 100;
        left.player.onGround = false;
        stepSim(left, 0, 0, 1 / 60, () => 0.5);
        expect(left.outcome).toBe('left-behind');

        const hit = createSim(H, undefined, ENDLESS_MODE);
        hit.field.spawnTimer = 1e9;
        hit.lives = 1;
        hit.field.bullets.push({ x: hit.player.x, y: hit.player.y - 10, vx: 0, vy: 0 });
        stepSim(hit, 0, 0, 1 / 60, () => 0.5);
        expect(hit.outcome).toBe('hit');
    });

    it('uses stage 3 spawn values (interval, pair height and diagonal share)', () => {
        const s = createSim(H, undefined, ENDLESS_MODE);
        s.highestFeetY = s.startY - 80 * PX_PER_METER;
        s.field.spawnTimer = 0.001;
        const draws = [0.5, 0.6, 0.1, 0.5, 0.6, 0.9];
        stepSim(s, 0, 0, 0.01, () => draws.shift()!);
        expect(s.field.warns.map((w) => w.vx)).toEqual([-110, 110]);
        expect(s.field.spawnTimer).toBeCloseTo(0.68, 10);
    });

    it('uses stage 3 difficulty values and the unchanged speed formulas and caps', () => {
        expect(spawnInterval(0, ENDLESS_STAGE)).toBe(1.0);
        expect(spawnInterval(145, ENDLESS_STAGE)).toBeCloseTo(0.42, 10);
        expect(bulletsPerSpawn(69.99, ENDLESS_STAGE)).toBe(1);
        expect(bulletsPerSpawn(70, ENDLESS_STAGE)).toBe(2);
        expect(diagonalChance(8, ENDLESS_STAGE)).toBe(0.45);
        expect(diagonalChance(108, ENDLESS_STAGE)).toBeCloseTo(0.75, 10);
        expect(ENDLESS_STAGE.wobbleChance).toBe(0.2);
        expect(ENDLESS_STAGE.stopChance).toBe(0.15);
    });

    it('replaces straight non-homing warnings with wobbling and stopping bullets like stage 3', () => {
        const seq = (values: number[]) => {
            const q = [...values];
            return () => q.shift() ?? 0;
        };
        const wobble = createWarn(0, seq([0.5, 0.9, 0.5, 0.1]), ENDLESS_STAGE);
        expect(wobble.wobble).toBe(true);
        expect(wobble.stop).toBeUndefined();
        const stop = createWarn(0, seq([0.5, 0.9, 0.5, 0.25]), ENDLESS_STAGE);
        expect(stop.stop).toBe(true);
        expect(stop.wobble).toBeUndefined();
        const plain = createWarn(0, seq([0.5, 0.9, 0.5, 0.1]), ONE);
        expect(plain.wobble).toBeUndefined();
        expect(plain.stop).toBeUndefined();
    });

    it('uses stage 3 fixed data for walls, spikes, enemies and items and none above 215 m', () => {
        const s = createSim(H, undefined, ENDLESS_MODE);
        expect(s.walls).toEqual(wallsFor(THREE, s.startY));
        expect(s.spikes).toEqual(spikesFor(THREE, s.startY));
        expect(s.enemies).toEqual(enemiesFor(THREE, s.startY));
        expect(stageItems(s.stage)).toBe(STAGE_ITEMS[3]);
        expect(s.walls).toHaveLength(STAGE_WALLS[3].length);
        expect(s.spikes).toHaveLength(STAGE_SPIKES[3].length);
        expect(s.enemies).toHaveLength(STAGE_ENEMIES[3].length);
        expect(stageItems(s.stage)).toHaveLength(STAGE_ITEMS[3].length);
        const top = s.startY - 215 * PX_PER_METER;
        for (const o of [...s.walls, ...s.spikes, ...s.enemies]) expect(o.y).toBeGreaterThanOrEqual(top);
        for (const def of stageItems(s.stage)) {
            expect(s.startY - def.topMeters * PX_PER_METER).toBeGreaterThanOrEqual(top);
        }
    });

    it('maps the mode to its stage data', () => {
        expect(ENDLESS_MODE).toBe('endless');
        expect(stageForMode('endless', 1)).toBe(ENDLESS_STAGE);
        expect(stageForMode('endless')).toBe(ENDLESS_STAGE);
        expect(stageForMode('stage', 2)).toBe(STAGES[1]);
        expect(stageForMode('stage')).toBe(ONE);
    });
});

describe('endless display texts', () => {
    it('shows the uncapped truncated height in metres', () => {
        expect(displayMeters(300, THREE, 'endless')).toBe(300);
        expect(displayMeters(137.9, THREE, 'endless')).toBe(137);
        expect(displayMeters(300, THREE)).toBe(240);
    });

    it('builds the HUD as "∞ <height> m"', () => {
        expect(hudText(137, THREE, 'endless')).toBe('∞ 137 m');
        expect(hudText(137, THREE)).toBe('ステージ3 137 / 240 m');
    });

    it('builds the Result texts without a goal denominator', () => {
        expect(resultTexts('hit', 137, THREE, 'bullet', 'endless')).toEqual({
            title: 'ゲームオーバー',
            reason: '弾に当たった',
            height: '高さ 137 m',
        });
        expect(resultTexts('left-behind', 12, THREE, 'bullet', 'endless')).toEqual({
            title: 'ゲームオーバー',
            reason: '下に取り残された',
            height: '高さ 12 m',
        });
        expect(resultTexts('hit', 137, THREE, 'enemy', 'endless').reason).toBe('敵に当たった');
    });

    it('shows ∞ instead of a stage number on Result', () => {
        expect(resultStageText(THREE, 'endless')).toBe('∞');
        expect(resultStageText(THREE)).toBe('ステージ 3');
    });

    it('replays endless from the primary button', () => {
        for (const outcome of ['hit', 'left-behind'] as const) {
            expect(resultPlan(3, outcome, 'endless')).toEqual({ label: 'もう一度', nextStage: 3 });
        }
        expect(resultPlan(1, 'hit')).toEqual({ label: 'もう一度', nextStage: 1 });
        expect(resultPlan(1, 'clear')).toEqual({ label: '次のステージへ', nextStage: 2 });
    });
});

describe('endless best record', () => {
    it('saves the height under stepup.best.endless and leaves stepup.best untouched', () => {
        const { stage, endless, storage } = stores();
        expect(recordEndlessRun(endless, 137)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(JSON.parse(storage.map.get('stepup.best.endless')!)).toEqual({
            score: 137,
            label: '∞ 137',
            date: '2026-12-31',
        });
        expect(storage.map.has('stepup.best')).toBe(false);
        expect(recordRun(stage, 'hit', 50)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(JSON.parse(storage.map.get('stepup.best')!).score).toBe(50);
        expect(JSON.parse(storage.map.get('stepup.best.endless')!).score).toBe(137);
    });

    it('updates only when strictly higher, ties and lower heights keep the saved best', () => {
        const { endless } = stores();
        expect(recordEndlessRun(endless, 137)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(recordEndlessRun(endless, 137)).toEqual({ text: 'BEST ∞ 137', isNew: false });
        expect(recordEndlessRun(endless, 136)).toEqual({ text: 'BEST ∞ 137', isNew: false });
        expect(recordEndlessRun(endless, 138)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(titleEndlessBestText(endless)).toBe('BEST ∞ 138');
    });

    it('does not record 0 m, and shows the saved best if there is one', () => {
        const { endless, storage } = stores();
        expect(recordEndlessRun(endless, 0)).toBeNull();
        expect(storage.sets).toBe(0);
        expect(recordEndlessRun(endless, 1)).toEqual({ text: 'NEW BEST!', isNew: true });
        recordEndlessRun(endless, 50);
        expect(recordEndlessRun(endless, 0)).toEqual({ text: 'BEST ∞ 50', isNew: false });
    });

    it('writes at most once per call and survives unavailable or broken storage', () => {
        const s = new MapStorage();
        const { endless } = stores(s);
        recordEndlessRun(endless, 10);
        expect(s.sets).toBe(1);
        recordEndlessRun(endless, 5);
        expect(s.sets).toBe(1);

        const memory = new BestStore('stepup', { mode: 'endless', storage: () => null });
        expect(recordEndlessRun(memory, 30)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(recordEndlessRun(memory, 20)).toEqual({ text: 'BEST ∞ 30', isNew: false });

        s.map.set('stepup.best.endless', '{broken');
        expect(titleEndlessBestText(new BestStore('stepup', { mode: 'endless', storage: () => s }))).toBeNull();
    });

    it('rebuilds the endless rows from the saved score, without Japanese', () => {
        expect(endlessBestRowText(137)).toBe('BEST ∞ 137');
        expect(endlessBestRowText(0)).toBe('BEST ∞ 0');
        expect(endlessBestRowText(-5)).toBe('BEST ∞ 0');
        expect(endlessBestRowText(Number.NaN)).toBe('BEST ∞ 0');
        for (const text of [endlessBestRowText(137), '∞ 137', 'BEST ∞ 137']) {
            expect(text).not.toMatch(JAPANESE);
        }
    });

    it('combines the normal and endless bests into one Title line', () => {
        const { stage, endless } = stores();
        expect(titleBestLine(stage, endless)).toBeNull();
        recordEndlessRun(endless, 88);
        expect(titleBestLine(stage, endless)).toBe('BEST ∞ 88');
        recordRun(stage, 'hit', 137);
        expect(titleBestLine(stage, endless)).toBe('BEST STAGE 1 ↑137  BEST ∞ 88');
        expect(titleBestLine(stage, endless)).not.toMatch(JAPANESE);
        expect(titleEndlessBestText(stores().endless)).toBeNull();
    });
});
