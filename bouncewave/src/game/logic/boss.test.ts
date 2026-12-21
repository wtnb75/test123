// The boss and the reviving small fry (docs/spec/boss-target.md "テスト観点").
import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, FIELD_LEFT, RESPAWN_DELAY } from '../params';
import { createFormation, ghostAlpha, moveFormation, shooters, type Enemy } from './formation';
import type { Ball } from './physics';
import { createRun, startWave, stepRun, type Run } from './run';

const H = 800; // paddle at y = 700, danger line 620
const AWAY = -1000;
const DT = 0.01;
const half = () => 0.5;

const quietRun = (rng: () => number = half): Run => {
    const run = createRun(H, rng);
    run.fireTimer = 1e9;
    return run;
};

const bossOf = (run: Run): Enemy => run.formation.enemies.find((e) => e.hp !== undefined)!;

const addBall = (run: Run, over: Partial<Ball>): Ball => {
    const b: Ball = { id: run.nextId++, x: 270, y: 500, vx: 0, vy: 0, owner: 'mine', tier: 1, ...over };
    run.balls.push(b);
    return b;
};

/** A still own ball overlapping the enemy from below. */
const hit = (run: Run, e: Enemy, tier = 1) => addBall(run, { x: e.rect.x, y: e.rect.y + 15 + BALL_RADIUS - 2, tier });

const step = (run: Run, rng: () => number = half) => stepRun(run, DT, AWAY, rng);

/** Kills one small fry (column 0, bottom row) and removes the ball that did it. */
const killOne = (run: Run): Enemy => {
    const e = run.formation.enemies.filter((x) => x.col === 0).reverse()[0];
    hit(run, e);
    step(run);
    run.balls.length = 0;
    return e;
};

/** Steps for `seconds` in frames of at most MAX_FRAME_DT. */
const wait = (run: Run, seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) stepRun(run, Math.min(0.05, seconds - t), AWAY, half);
};

describe('boss placement', () => {
    it.each([
        [0, 2],
        [0.499, 2],
        [0.5, 3],
        [0.999, 3],
    ])('turns one enemy of the top row into the boss with 3 HP (r = %s -> column %s)', (r, col) => {
        const run = createRun(H, () => r);
        const bosses = run.formation.enemies.filter((e) => e.hp !== undefined);
        expect(bosses).toHaveLength(1);
        expect(bosses[0]).toMatchObject({ col, row: 0, hp: 3 });
        expect(run.formation.enemies).toHaveLength(18);
    });

    it('picks again for every wave', () => {
        const run = createRun(H, () => 0);
        startWave(run, () => 0.9);
        expect(bossOf(run)).toMatchObject({ col: 3, hp: 3 });
    });
});

describe('hitting the boss', () => {
    it('takes 1 HP per own ball without a kill or score', () => {
        const run = quietRun();
        const boss = bossOf(run);
        const ball = hit(run, boss);
        step(run);
        expect(boss.hp).toBe(2);
        expect(run.bossHits).toHaveLength(1);
        expect(run.kills).toEqual([]);
        expect(run.score).toBe(0);
        expect(run.formation.enemies).toContain(boss);
        expect(ball.vy).toBe(0); // pushed out; a still ball keeps no speed
        expect(ball.y).toBeCloseTo(boss.rect.y + 15 + BALL_RADIUS);
    });

    it('takes 2 HP when two own balls hit in the same frame', () => {
        const run = quietRun();
        const boss = bossOf(run);
        hit(run, boss);
        hit(run, boss);
        step(run);
        expect(boss.hp).toBe(1);
    });

    it('takes only 1 HP while the moving formation keeps running into the same ball', () => {
        const run = quietRun(() => 0); // boss in column 2
        const boss = bossOf(run);
        // Open the column on the right of the boss and the one below it: 13 alive, faster than the ball's |vx|.
        run.formation.enemies = run.formation.enemies.filter((e) => e === boss || (e.col !== 2 && e.col !== 3));
        const a = (8 * Math.PI) / 180;
        const ball = addBall(run, {
            x: boss.rect.x + boss.rect.w / 2 + BALL_RADIUS - 2,
            y: boss.rect.y + 40,
            vx: 460 * Math.sin(a),
            vy: -460 * Math.cos(a),
        });
        let hits = 0;
        for (let i = 0; i < 10; i++) {
            stepRun(run, 1 / 60, AWAY, half);
            hits += run.bossHits.length;
        }
        expect(hits).toBe(1);
        expect(boss.hp).toBe(2);
        expect(run.phase).toBe('playing');

        // Once the ball has been clear of the boss, touching it again is a new hit.
        Object.assign(ball, { x: 270, y: 500, vx: 0, vy: 0 });
        step(run);
        Object.assign(ball, { x: boss.rect.x, y: boss.rect.y + boss.rect.h / 2 + BALL_RADIUS - 2 });
        step(run);
        expect(boss.hp).toBe(1);
    });

    it('lets an enemy ball pass through the boss', () => {
        const run = quietRun();
        const boss = bossOf(run);
        addBall(run, { x: boss.rect.x, y: boss.rect.y, owner: 'enemy' });
        step(run);
        expect(boss.hp).toBe(3);
    });

    it('clears the wave on the third hit with the small fry still alive', () => {
        const run = quietRun();
        startWave(run, half);
        startWave(run, half); // wave 3
        run.fireTimer = 1e9;
        const boss = bossOf(run);
        boss.hp = 1;
        const rest = run.formation.enemies.length - 1;
        hit(run, boss, 2);
        step(run);
        expect(run.phase).toBe('waveClear');
        expect(run.score).toBe(600); // 100 x wave 3 x tier 2
        expect(run.kills).toMatchObject([{ id: boss.id, score: 600, tier: 2 }]);
        expect(run.formation.enemies).toEqual([]);
        expect(run.swept).toHaveLength(rest);
        expect(run.killedEnemyIds).toHaveLength(rest + 1);
    });

    it('also scores a small fry hit later in the same frame', () => {
        const run = quietRun();
        const boss = bossOf(run);
        boss.hp = 1;
        const other = run.formation.enemies[17];
        hit(run, boss);
        hit(run, other);
        step(run);
        expect(run.score).toBe(110);
        expect(run.phase).toBe('waveClear');
    });

    it('ends the run instead when the last life goes on the same frame, leaving the small fry', () => {
        const run = quietRun();
        run.lives = 1;
        const boss = bossOf(run);
        boss.hp = 1;
        hit(run, boss);
        addBall(run, { x: 270, y: H + BALL_RADIUS, vy: 240, owner: 'enemy' });
        step(run);
        expect(run.phase).toBe('ending');
        expect(run.swept).toEqual([]);
        expect(run.formation.enemies.length).toBeGreaterThan(0);
        expect(run.formation.enemies).not.toContain(boss);
        expect(run.formation.fallen.map((f) => f.enemy)).not.toContain(boss); // the boss never revives
    });

    it('cancels pending revivals when the boss falls', () => {
        const run = quietRun();
        killOne(run);
        const boss = bossOf(run);
        boss.hp = 1;
        hit(run, boss);
        step(run);
        expect(run.formation.fallen).toEqual([]);
        run.balls.length = 0;
        wait(run, 0.5);
        expect(run.revived).toEqual([]);
    });
});

describe('reviving small fry', () => {
    it('brings an enemy back to its cell after RESPAWN_DELAY, not before', () => {
        const run = quietRun();
        const dead = killOne(run);
        wait(run, RESPAWN_DELAY - 0.1);
        expect(run.formation.enemies).not.toContain(dead);
        let revived: Enemy[] = [];
        for (let i = 0; i < 20 && revived.length === 0; i++) {
            step(run);
            revived = [...run.revived];
        }
        expect(revived).toEqual([dead]);
        expect(run.formation.enemies).toContain(dead);
        const mate = run.formation.enemies.find((e) => e.row === dead.row && e !== dead)!;
        expect(dead.rect.y).toBe(mate.rect.y);
        expect(dead.rect.x).toBeCloseTo(dead.baseX + run.formation.offsetX);
    });

    it('keeps the empty cell moving and dropping with the formation', () => {
        const f = createFormation(1, 1, 620, 2);
        const [dead] = f.enemies.splice(0, 1);
        f.fallen.push({ enemy: dead, timer: 100 });
        const mate = f.enemies[0];
        for (let i = 0; i < 100; i++) moveFormation(f, 0.05);
        expect(mate.rect.y).toBeGreaterThan(145); // it has dropped
        expect(dead.rect.y).toBe(mate.rect.y);
        expect(mate.rect.x - dead.rect.x).toBeCloseTo(mate.baseX - dead.baseX);
    });

    it('waits while an own ball overlaps the cell, but not for an enemy ball', () => {
        const run = quietRun();
        const dead = killOne(run);
        wait(run, RESPAWN_DELAY - 0.1);
        const inCell = () => ({ x: dead.rect.x, y: dead.rect.y });
        const mine = addBall(run, inCell());
        for (let i = 0; i < 30; i++) {
            Object.assign(mine, inCell()); // held in the moving cell
            step(run);
        }
        expect(run.formation.enemies).not.toContain(dead);
        run.balls.length = 0;
        addBall(run, { ...inCell(), owner: 'enemy' });
        step(run);
        expect(run.formation.enemies).toContain(dead);
    });

    it('waits while the cell is outside the walls', () => {
        const run = quietRun();
        const dead = killOne(run);
        run.formation.fallen[0].timer = 0;
        run.formation.offsetX -= 100;
        dead.rect.x = dead.baseX + run.formation.offsetX;
        expect(dead.rect.x - dead.rect.w / 2).toBeLessThan(FIELD_LEFT);
        run.formation.enemies = run.formation.enemies.filter((e) => e.col >= 2);
        step(run);
        expect(run.formation.enemies).not.toContain(dead);
        run.formation.offsetX = 0;
        step(run);
        expect(run.formation.enemies).toContain(dead);
    });

    it('does not count down outside playing', () => {
        const run = quietRun();
        killOne(run);
        const timer = run.formation.fallen[0].timer;
        run.phase = 'waveClear';
        run.phaseTimer = 100;
        wait(run, 1);
        expect(run.formation.fallen[0].timer).toBe(timer);
    });

    it('does not carry pending revivals into the next wave', () => {
        const run = quietRun();
        killOne(run);
        startWave(run, half);
        expect(run.formation.fallen).toEqual([]);
    });

    it('ends the run when an enemy revives at or below the danger line', () => {
        const run = quietRun();
        const dead = killOne(run);
        run.formation.fallen[0].timer = 0;
        dead.rect.y = run.dangerY - 15;
        step(run);
        expect(run.invaded).toBe(true);
        expect(run.phase).toBe('ending');
    });
});

describe('shooting', () => {
    it('never picks the boss; the small fry below it shoot for its column', () => {
        const run = createRun(H, () => 0);
        const boss = bossOf(run);
        expect(shooters(run.formation.enemies)).not.toContain(boss);
        expect(shooters(run.formation.enemies)).toHaveLength(6);
        run.formation.enemies = run.formation.enemies.filter((e) => e === boss || e.col !== boss.col);
        expect(shooters(run.formation.enemies)).toHaveLength(5);
        run.formation.enemies = [boss];
        run.fireTimer = 0;
        step(run);
        expect(run.balls).toEqual([]);
    });
});

describe('ghostAlpha', () => {
    it.each([
        [6, 0],
        [1, 0],
        [0.5, 0.325],
        [0, 0.5],
        [-2, 0.5],
    ])('fades the ghost in over the last second (%s s left -> %s)', (timer, alpha) => {
        expect(ghostAlpha(timer)).toBeCloseTo(alpha);
    });
});
