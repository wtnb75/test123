import { describe, expect, it } from 'vitest';
import {
    calcDiagonalFormation, calcSiegeFormation, pickFormationType, wavePhase, waveX
} from './formation';
import { getDifficultyParams } from './difficulty';
import { createFieldState, stepField, type EnemyState, type FieldState, type StepInput } from './field';
import { DIAGONAL_STEP_X } from './constants';

// Expected values are worked out by hand from docs/spec/formations.md (テスト観点).

function scripted(...values: number[]) {
    let i = 0;
    const fn = () => {
        if (i >= values.length) throw new Error(`rand called ${i + 1} times, only ${values.length} scripted`);
        return values[i++];
    };
    return Object.assign(fn, { used: () => i });
}

function input(over: Partial<StepInput> = {}): StepInput {
    return {
        dt: 0, elapsedSec: 5, playerX: 240, playerY: 600,
        rand: () => { throw new Error('rand must not be called'); },
        ...over
    };
}

/** A fresh state where only the first formation spawns (no solo enemy is due). */
function firstFormationState(): FieldState {
    const s = createFieldState();
    s.soloSpawnedCount = 99;
    s.toughAttempts = 999;
    return s;
}

describe('pickFormationType with the time-table candidates', () => {
    it('30〜60秒は乱数 0.2 で横一列、0.5 で V字、0.8 でくの字', () => {
        const shapes = getDifficultyParams(30).formationShapes;
        expect(pickFormationType(shapes, 0.2)).toBe('row');
        expect(pickFormationType(shapes, 0.5)).toBe('v');
        expect(pickFormationType(shapes, 0.8)).toBe('diagonal');
    });

    it('60〜120秒は乱数 0.1 / 0.35 / 0.6 / 0.9 で 横一列 / V字 / くの字 / 波状', () => {
        const shapes = getDifficultyParams(60).formationShapes;
        expect([0.1, 0.35, 0.6, 0.9].map((r) => pickFormationType(shapes, r)))
            .toEqual(['row', 'v', 'diagonal', 'wave']);
    });

    it('120秒以降は乱数 0.1 / 0.3 / 0.5 / 0.7 / 0.9 で 横一列 / V字 / くの字 / 波状 / 包囲', () => {
        const shapes = getDifficultyParams(120).formationShapes;
        expect([0.1, 0.3, 0.5, 0.7, 0.9].map((r) => pickFormationType(shapes, r)))
            .toEqual(['row', 'v', 'diagonal', 'wave', 'siege']);
    });

    it('乱数が 1 に限りなく近くても最後の候補（包囲）で範囲内', () => {
        expect(pickFormationType(getDifficultyParams(120).formationShapes, 0.999999)).toBe('siege');
    });
});

describe('calcDiagonalFormation', () => {
    it('3 機・右下へ進む（d = +1）: x = 266・240・214、y = -20・-72・-124、vx = +40、vy = 80', () => {
        const ships = calcDiagonalFormation(3, 240, -20, 1);
        expect(ships.map((s) => s.x)).toEqual([266, 240, 214]);
        expect(ships.map((s) => s.y)).toEqual([-20, -72, -124]);
        expect(ships.every((s) => s.vx === 40 && s.vy === 80)).toBe(true);
    });

    it('3 機・左下へ進む（d = -1）: x = 214・240・266、vx = -40', () => {
        const ships = calcDiagonalFormation(3, 240, -20, -1);
        expect(ships.map((s) => s.x)).toEqual([214, 240, 266]);
        expect(ships.every((s) => s.vx === -40)).toBe(true);
    });

    it('5 機は x の間隔が 26（FORMATION_SPACING × 40 / 80）、y の間隔が 52 で、全機が一直線上にある', () => {
        expect(DIAGONAL_STEP_X).toBe(26);
        const ships = calcDiagonalFormation(5, 240, -20, 1);
        for (let i = 1; i < 5; i++) {
            expect(ships[i - 1].x - ships[i].x).toBe(26);
            expect(ships[i - 1].y - ships[i].y).toBe(52);
        }
        // the middle ship sits at the center x
        expect(ships[2].x).toBe(240);
    });

    it('4 機（偶数）は中心 x が先頭と最後尾の真ん中になる（d = +1 で 279・253・227・201）', () => {
        expect(calcDiagonalFormation(4, 240, -20, 1).map((s) => s.x)).toEqual([279, 253, 227, 201]);
    });
});

describe('wavePhase / waveX', () => {
    it('位相は機ごとに π/3 ずつずれる', () => {
        expect(wavePhase(0)).toBe(0);
        expect(wavePhase(3)).toBeCloseTo(Math.PI, 12);
    });

    it('T = 0: 3 機（基準 188・240・292）の x は 188・274.641・326.641', () => {
        const base = [188, 240, 292];
        const xs = base.map((b, i) => waveX(b, wavePhase(i), 0));
        expect(xs[0]).toBeCloseTo(188, 9);
        expect(xs[1]).toBeCloseTo(274.641, 3);
        expect(xs[2]).toBeCloseTo(326.641, 3);
    });

    it('T = 0.25 は 216.284・278.637・302.353、T = 0.5 は 228・260・272、T = 1 は 188・205.359・257.359', () => {
        const base = [188, 240, 292];
        const at = (t: number) => base.map((b, i) => waveX(b, wavePhase(i), t));
        const expectClose = (actual: number[], expected: number[]) =>
            expected.forEach((e, i) => expect(actual[i]).toBeCloseTo(e, 3));
        expectClose(at(0.25), [216.284, 278.637, 302.353]);
        expectClose(at(0.5), [228, 260, 272]);
        expectClose(at(1), [188, 205.359, 257.359]);
    });

    it('T = 2（1 周期）で T = 0 と同じ x に戻る', () => {
        for (let i = 0; i < 3; i++) {
            expect(waveX(240, wavePhase(i), 2)).toBeCloseTo(waveX(240, wavePhase(i), 0), 9);
        }
    });
});

describe('calcSiegeFormation', () => {
    it('3 機・左始まり: (-20, 0)・(500, 0)・(-20, 52)、vx = +60・-60・+60', () => {
        const ships = calcSiegeFormation(3, true);
        expect(ships.map((s) => [s.x, s.y])).toEqual([[-20, 0], [500, 0], [-20, 52]]);
        expect(ships.map((s) => s.vx)).toEqual([60, -60, 60]);
        expect(ships.every((s) => s.vy === 80)).toBe(true);
    });

    it('3 機・右始まり: (500, 0)・(-20, 0)・(500, 52)', () => {
        expect(calcSiegeFormation(3, false).map((s) => [s.x, s.y])).toEqual([[500, 0], [-20, 0], [500, 52]]);
    });

    it('4 機・左始まりは左右 2 機ずつで、(-20, 0)・(500, 0)・(-20, 52)・(500, 52)', () => {
        expect(calcSiegeFormation(4, true).map((s) => [s.x, s.y]))
            .toEqual([[-20, 0], [500, 0], [-20, 52], [500, 52]]);
    });

    it('5 機・左始まりは左が 3 機、右が 2 機（最初の側が 1 機多い）で、5 機目は y = 104', () => {
        const ships = calcSiegeFormation(5, true);
        expect(ships.filter((s) => s.x < 0)).toHaveLength(3);
        expect(ships.filter((s) => s.x > 480)).toHaveLength(2);
        expect(ships[4].y).toBe(104);
    });
});

describe('stepField: new formation shapes', () => {
    it('くの字（30 秒、4 機）: 乱数 7 回（形・中心 x・向き・機 4 つ）で、向きの乱数 0.4999 は左下', () => {
        const s = firstFormationState();
        // shape 0.8 -> diagonal (3 candidates, index 2); center x 240; direction 0.4999 -> -1
        const rand = scripted(0.8, 0.5, 0.4999, 0, 0, 0, 0);
        stepField(s, input({ elapsedSec: 30, rand }));
        expect(rand.used()).toBe(7);
        expect(s.enemies.map((e) => e.x)).toEqual([201, 227, 253, 279]);
        expect(s.enemies.map((e) => e.y)).toEqual([-20, -72, -124, -176]);
        expect(s.enemies.every((e) => e.vx === -40 && e.vy === 80)).toBe(true);
        expect(s.enemies.every((e) => e.bulletType === 'straight')).toBe(true);
    });

    it('くの字の向きの乱数 0.5 は右下（x が逆向きに並び、vx = +40）', () => {
        const s = firstFormationState();
        stepField(s, input({ elapsedSec: 30, rand: scripted(0.8, 0.5, 0.5, 0, 0, 0, 0) }));
        expect(s.enemies.map((e) => e.x)).toEqual([279, 253, 227, 201]);
        expect(s.enemies.every((e) => e.vx === 40)).toBe(true);
    });

    it('くの字は 1 秒進むと全機が (±40, +80) 動き、一直線のまま進む', () => {
        const s = firstFormationState();
        stepField(s, input({ elapsedSec: 30, rand: scripted(0.8, 0.5, 0.5, 0.9, 0.9, 0.9, 0.9) }));
        const before = s.enemies.map((e) => [e.x, e.y]);
        // the ships fire during this second, so the step needs a rand; their movement does not depend on it
        stepField(s, input({ dt: 1, elapsedSec: 30, rand: () => 0.5 }));
        s.enemies.forEach((e, i) => {
            expect(e.x).toBeCloseTo(before[i][0] + 40, 9);
            expect(e.y).toBeCloseTo(before[i][1] + 80, 9);
        });
    });

    it('波状（60 秒、5 機）: 乱数 7 回で、出た瞬間の x は基準 + 40 × sin(i × π/3)、y は -20', () => {
        const s = firstFormationState();
        const rand = scripted(0.9, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
        stepField(s, input({ elapsedSec: 60, rand }));
        expect(rand.used()).toBe(7);
        const expected = [136, 222.641, 274.641, 292, 309.359];
        s.enemies.forEach((e, i) => expect(e.x).toBeCloseTo(expected[i], 3));
        expect(s.enemies.every((e) => e.y === -20 && e.vx === 0 && e.vy === 80)).toBe(true);
    });

    it('波状は出た更新の dt も経過に含め、x は式どおり揺れ、y は降りる', () => {
        const s = firstFormationState();
        stepField(s, input({ elapsedSec: 60, rand: scripted(0.9, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5) }));
        // a second step of 0.25 s: T = 0.25 -> x = base + 40 sin(pi/4 + i pi/3)
        stepField(s, input({ dt: 0.25, elapsedSec: 60 }));
        const expected = [164.284, 226.637, 250.353, 263.716, 305.363];
        s.enemies.forEach((e, i) => {
            expect(e.x).toBeCloseTo(expected[i], 3);
            expect(e.y).toBeCloseTo(0, 9);
        });
    });

    it('波状の出現の更新に dt があれば、その更新で T = dt になる', () => {
        const s = firstFormationState();
        stepField(s, input({ dt: 0.1, elapsedSec: 60, rand: scripted(0.9, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5) }));
        // ship 0: base 136, phase 0, T = 0.1 -> 136 + 40 sin(0.1 pi)
        expect(s.enemies[0].x).toBeCloseTo(136 + 40 * Math.sin(0.1 * Math.PI), 9);
        expect(s.enemies[0].y).toBeCloseTo(-12, 9);
    });

    it('包囲（120 秒、5 機）: 乱数 8 回（形・中心 x・最初の側・機 5 つ）で、最初の側 0.4999 は左', () => {
        const s = firstFormationState();
        const rand = scripted(0.9, 0.5, 0.4999, 0, 0, 0, 0, 0);
        stepField(s, input({ elapsedSec: 120, rand }));
        expect(rand.used()).toBe(8);
        expect(s.enemies.map((e) => [e.x, e.y])).toEqual([[-20, 0], [500, 0], [-20, 52], [500, 52], [-20, 104]]);
        expect(s.enemies.map((e) => e.vx)).toEqual([60, -60, 60, -60, 60]);
    });

    it('包囲の最初の側の乱数 0.5 は右始まりで、中心 x の乱数は位置に使われない', () => {
        const a = firstFormationState();
        stepField(a, input({ elapsedSec: 120, rand: scripted(0.9, 0.0, 0.5, 0, 0, 0, 0, 0) }));
        const b = firstFormationState();
        stepField(b, input({ elapsedSec: 120, rand: scripted(0.9, 0.99, 0.5, 0, 0, 0, 0, 0) }));
        expect(a.enemies.map((e) => e.x)).toEqual([500, -20, 500, -20, 500]);
        expect(b.enemies.map((e) => e.x)).toEqual(a.enemies.map((e) => e.x));
    });

    it('包囲の機は、画面の外の x = -20 / 500 に出ても消えず、内側へ水平に動く', () => {
        const s = firstFormationState();
        stepField(s, input({ elapsedSec: 120, rand: scripted(0.9, 0.5, 0.4999, 0, 0, 0, 0, 0) }));
        const { events } = stepField(s, input({ dt: 0.1, elapsedSec: 120 }));
        expect(events.removedEnemyIds).toEqual([]);
        expect(s.enemies[0].x).toBeCloseTo(-14, 9);
        expect(s.enemies[1].x).toBeCloseTo(494, 9);
        expect(s.enemies[0].y).toBeCloseTo(8, 9);
    });

    it('くの字・包囲の機ごとの最初の発射までの時間は、機の並び順に 0.5 + r × 0.5', () => {
        const d = firstFormationState();
        stepField(d, input({ elapsedSec: 30, rand: scripted(0.8, 0.5, 0.5, 0, 0.2, 0.4, 0.6) }));
        d.enemies.forEach((e, i) => expect(e.fireTimer).toBeCloseTo([0.5, 0.6, 0.7, 0.8][i], 9));
        const sg = firstFormationState();
        stepField(sg, input({ elapsedSec: 120, rand: scripted(0.9, 0.5, 0.5, 0, 0.2, 0.4, 0.6, 0.8) }));
        sg.enemies.forEach((e, i) => expect(e.fireTimer).toBeCloseTo([0.5, 0.6, 0.7, 0.8, 0.9][i], 9));
    });

    it('横一列・V字は乱数 2 + 機数回、V字の乱数順は従来のまま（回帰）', () => {
        const row = firstFormationState();
        const rowRand = scripted(0, 0.5, 0, 0, 0);
        stepField(row, input({ elapsedSec: 0, rand: rowRand }));
        expect(rowRand.used()).toBe(5);
        const v = firstFormationState();
        const vRand = scripted(0.5, 0.5, 0, 0, 0);
        stepField(v, input({ elapsedSec: 10, rand: vRand }));
        expect(vRand.used()).toBe(5);
        expect(v.enemies.map((e) => e.bulletType)).toEqual(['aimed', 'aimed', 'aimed']);
    });

    it('くの字・包囲の機は、横に画面の外へ大きく出ても、下端の規則に達するまで消えない', () => {
        const d = firstFormationState();
        // d = +1 from center x 400: the formation drifts out of the right edge
        stepField(d, input({ elapsedSec: 30, rand: scripted(0.8, 0.9999, 0.5, 0, 0, 0, 0) }));
        const sg = firstFormationState();
        stepField(sg, input({ elapsedSec: 120, rand: scripted(0.9, 0.5, 0.4999, 0, 0, 0, 0, 0) }));
        // 6 s of steps at 0.5 s: the diagonal drifts 240 px sideways while no ship gets near the bottom removal line (y > 760)
        for (let i = 0; i < 12; i++) {
            const a = stepField(d, input({ dt: 0.5, elapsedSec: 30, rand: () => 0.5 }));
            const b = stepField(sg, input({ dt: 0.5, elapsedSec: 120, rand: () => 0.5 }));
            expect(a.events.removedEnemyIds).toEqual([]);
            expect(b.events.removedEnemyIds).toEqual([]);
        }
        expect(Math.max(...d.enemies.map((e) => e.x))).toBeGreaterThan(480 + 40);
    });

    it('新しい形の機も、y が下端の外 40 px を超えると消え、ちょうど 40 は残る', () => {
        const s = firstFormationState();
        s.formationTimer = 0;
        const make = (id: number, y: number): EnemyState => ({
            id, kind: 'formation', x: 100, y, vx: 40, vy: 0, phase: 'descend', holdLeft: 0,
            fireTimer: 10, bulletType: 'straight'
        });
        s.enemies.push(make(1, 760), make(2, 760.01));
        const { events } = stepField(s, input({ elapsedSec: 30 }));
        expect(events.removedEnemyIds).toEqual([2]);
    });

    it('画面の上端より十分上の機が撃った真下弾は、出現と消滅が同じ更新に通知される', () => {
        const s = firstFormationState();
        s.formationTimer = 0;
        s.enemies.push({
            id: 1, kind: 'formation', x: 240, y: -101.28, vx: 0, vy: 80, phase: 'descend', holdLeft: 0,
            fireTimer: 0, bulletType: 'straight'
        });
        // fire: next interval r = 0, bullet type r = 0 -> 'straight' (30 s: speed 180 * 1.15 = 207)
        const { events } = stepField(s, input({ dt: 0.016, elapsedSec: 30, rand: scripted(0, 0) }));
        expect(events.spawnedBullets).toHaveLength(1);
        expect(events.removedBulletIds).toEqual([events.spawnedBullets[0].id]);
        expect(s.bullets).toEqual([]);
    });

    it('y = -22 の機が撃った真下弾は、その更新で 1 回分動いて y ≈ -18.7 になり、残る', () => {
        const s = firstFormationState();
        s.formationTimer = 0;
        s.enemies.push({
            id: 1, kind: 'formation', x: 240, y: -23.28, vx: 0, vy: 80, phase: 'descend', holdLeft: 0,
            fireTimer: 0, bulletType: 'straight'
        });
        const { events } = stepField(s, input({ dt: 0.016, elapsedSec: 30, rand: scripted(0, 0) }));
        expect(events.removedBulletIds).toEqual([]);
        expect(s.bullets).toHaveLength(1);
        expect(s.bullets[0].y).toBeCloseTo(-22 + 180 * 1.15 * 0.016, 9);
    });
});
