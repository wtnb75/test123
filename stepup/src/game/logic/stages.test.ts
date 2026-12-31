import { BestStore } from 'best-store';
import { describe, expect, it } from 'vitest';
import { STAGES } from '../params';
import { recordRun } from './best';
import { bulletsPerSpawn, diagonalChance, displayMeters, spawnInterval } from './difficulty';
import { barMarkerY } from './effects';
import { hudText, resultTexts } from './layout';
import { createSim, stepSim } from './sim';
import { FIRST_STAGE, resultPlan, stageDef, TITLE_START_STAGE } from './stages';

const [ONE, TWO, THREE] = STAGES;

const memoryStore = () => {
    const data = new Map<string, string>();
    const storage = {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
    };
    const store = new BestStore('stepup', { storage: () => storage, today: () => '2026-12-23' });
    return { data, store };
};

describe('stage data', () => {
    it('keeps the stage 1 values and lists stages 2 and 3 as the spec table does', () => {
        expect(STAGES).toEqual([
            {
                number: 1,
                goalMeters: 200,
                spawnIntervalBase: 1.2,
                spawnIntervalMin: 0.45,
                doubleSpawnMeters: 90,
                diagonalChanceBase: 0.25,
                diagonalChanceMax: 0.65,
                wobbleChance: 0,
                stopChance: 0,
            },
            {
                number: 2,
                goalMeters: 220,
                spawnIntervalBase: 1.1,
                spawnIntervalMin: 0.45,
                doubleSpawnMeters: 80,
                diagonalChanceBase: 0.35,
                diagonalChanceMax: 0.7,
                wobbleChance: 0.2,
                stopChance: 0,
            },
            {
                number: 3,
                goalMeters: 240,
                spawnIntervalBase: 1.0,
                spawnIntervalMin: 0.42,
                doubleSpawnMeters: 70,
                diagonalChanceBase: 0.45,
                diagonalChanceMax: 0.75,
                wobbleChance: 0.2,
                stopChance: 0.15,
            },
        ]);
    });

    it('falls back to stage 1 for a missing or unknown number', () => {
        expect(stageDef()).toBe(FIRST_STAGE);
        expect(stageDef(0)).toBe(ONE);
        expect(stageDef(4)).toBe(ONE);
        expect(stageDef(3)).toBe(THREE);
    });
});

describe('difficulty per stage', () => {
    it('uses the stage values for the interval, the pair height and the diagonal share', () => {
        expect(spawnInterval(0, TWO)).toBe(1.1);
        expect(spawnInterval(240, THREE)).toBe(0.42);
        expect(bulletsPerSpawn(79, TWO)).toBe(1);
        expect(bulletsPerSpawn(80, TWO)).toBe(2);
        expect(bulletsPerSpawn(70, THREE)).toBe(2);
        expect(diagonalChance(8, TWO)).toBe(0.35);
        expect(diagonalChance(240, THREE)).toBe(0.75);
    });

    it('caps the shown height, the HUD, Result and the progress bar at the stage goal', () => {
        expect(displayMeters(230, TWO)).toBe(220);
        expect(hudText(137, ONE)).toBe('137 / 200 m');
        expect(hudText(137, TWO)).toBe('ステージ2 137 / 220 m');
        expect(resultTexts('hit', 137, THREE).height).toBe('高さ 137 / 240 m');
        expect(barMarkerY(240, 528, THREE.goalMeters)).toBe(56);
        expect(barMarkerY(120, 528, THREE.goalMeters)).toBe(284);
    });
});

describe('stepSim on a later stage', () => {
    it('starts with full lives and puts the goal at the stage height', () => {
        const s = createSim(528, THREE);
        expect(s).toMatchObject({ lives: 3, invuln: 0, goalY: 264 - 2400, stage: THREE });
        expect(s.platforms[1]).toMatchObject({ kind: 'goal', y: -2136 });
    });

    it('spawns at the stage interval, pair height and diagonal share', () => {
        const s = createSim(528, THREE);
        s.highestFeetY = s.startY - 80 * 10; // stage 1 would still spawn one here
        s.field.spawnTimer = 0.001;
        const draws = [0.5, 0.6, 0.1, 0.5, 0.6, 0.9];
        stepSim(s, 0, 0, 0.01, () => draws.shift()!);
        expect(s.field.warns.map((w) => w.vx)).toEqual([-110, 110]); // 0.6 < 0.666 (stage 1 would be 0.466)
        expect(s.field.spawnTimer).toBeCloseTo(0.68, 10); // 1.0 - 0.004 * 80
    });

    it('does not clear stage 2 at the height of the stage 1 goal', () => {
        const s = createSim(528, TWO);
        s.viewTop = s.goalY - 170;
        s.player.y = s.startY - 2000;
        stepSim(s, 0, 0, 1 / 60, () => 0.5);
        expect(s.outcome).toBeNull();
    });
});

describe('resultPlan', () => {
    it('Title START begins stage 1', () => {
        expect(TITLE_START_STAGE).toBe(1);
    });

    it.each([1, 2])('a clear of stage %i goes on to the next stage', (stage) => {
        expect(resultPlan(stage, 'clear')).toEqual({ label: '次のステージへ', nextStage: stage + 1 });
    });

    it('a clear of stage 3 is the all clear, and もう一度 replays stage 3', () => {
        expect(resultPlan(3, 'clear')).toEqual({ label: 'もう一度', nextStage: 3 });
        expect(resultTexts('clear', 240, THREE)).toEqual({
            title: '全クリア！',
            reason: '3 つのステージをクリア！',
            height: '高さ 240 / 240 m',
        });
    });

    it('a clear of stage 1 or 2 keeps the usual texts', () => {
        expect(resultTexts('clear', 220, TWO)).toMatchObject({ title: 'クリア！', reason: 'ゴールにとうたつ！' });
    });

    it.each([1, 2, 3])('a failure on stage %i retries the same stage', (stage) => {
        for (const outcome of ['hit', 'left-behind'] as const) {
            expect(resultPlan(stage, outcome)).toEqual({ label: 'もう一度', nextStage: stage });
        }
    });
});

describe('the record covers every stage', () => {
    it.each([2, 3])('stage %i records its own results and beats every record of a lower stage', (stage) => {
        const { data, store } = memoryStore();
        recordRun(store, 'clear', 200, 1);
        expect(JSON.parse(data.get('stepup.best')!).score).toBe(201);
        expect(recordRun(store, 'hit', 137, stage)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(JSON.parse(data.get('stepup.best')!)).toMatchObject({
            score: (stage - 1) * 1000 + 137,
            label: `STAGE ${stage} ↑137`,
        });
        const goal = stage === 2 ? 220 : 240;
        expect(recordRun(store, 'clear', goal, stage)).toEqual({ text: 'NEW BEST!', isNew: true });
        expect(JSON.parse(data.get('stepup.best')!)).toMatchObject({
            score: (stage - 1) * 1000 + goal + 1,
            label: stage === 2 ? 'STAGE 2 CLEAR' : 'ALL CLEAR',
        });
        expect(recordRun(store, 'clear', 200, 1)).toEqual({
            text: stage === 2 ? 'BEST STAGE 2 CLEAR' : 'BEST ALL CLEAR',
            isNew: false,
        });
    });
});
