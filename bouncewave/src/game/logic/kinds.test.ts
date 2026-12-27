import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, PADDLE_HEIGHT, SNIPER_MAX_ANGLE, SNIPER_SHOT_SPEED, SNIPER_SPREAD } from '../params';
import { aimedShotVelocity, createFormation, mixForWave, shooters, type Enemy, type EnemyKind } from './formation';
import type { Ball } from './physics';
import { createRun, startWave, stepRun, type Run } from './run';
import { seededRng } from './titleDemo';

const H = 800;
const AWAY = -1000;
const half = () => 0.5;

const counts = (enemies: readonly Enemy[]) => {
    const c: Record<EnemyKind, number> = { normal: 0, tough: 0, sniper: 0, boss: 0 };
    for (const e of enemies) c[e.kind] += 1;
    return c;
};

const layout = (run: Run) => run.formation.enemies.map((e) => e.kind).join();

/** A run at `wave`, with nothing shot unless the test asks for it. */
function runAtWave(wave: number, seed = 1): Run {
    const rng = seededRng(seed);
    const run = createRun(H, rng);
    while (run.wave < wave) startWave(run, rng);
    run.fireTimer = 1e9;
    return run;
}

/** Drops an own ball onto the enemy from below, so the next step hits it. */
function ballUnder(run: Run, e: Enemy): Ball {
    const b: Ball = { id: run.nextId++, x: e.rect.x, y: e.rect.y + e.rect.h / 2 + BALL_RADIUS - 2, vx: 0, vy: -100, owner: 'mine', tier: 1 };
    run.balls.push(b);
    return b;
}

/** Only `e` and one far-off bystander stay, so the wave does not end when `e` falls. */
function keepOnly(run: Run, e: Enemy): void {
    const other = run.formation.enemies.find((o) => o !== e && o.col !== e.col && o.kind !== 'boss')!;
    run.formation.enemies = [e, other];
}

const firstOf = (run: Run, kind: EnemyKind) => run.formation.enemies.find((e) => e.kind === kind)!;

describe('wave mix', () => {
    it('uses the last row at or below the wave', () => {
        expect(mixForWave(1)).toMatchObject({ tough: 0, sniper: 0 });
        expect(mixForWave(2)).toMatchObject({ tough: 0.2, sniper: 0.1 });
        expect(mixForWave(4)).toMatchObject({ tough: 0.25, sniper: 0.15 });
        expect(mixForWave(30)).toMatchObject({ tough: 0.35, sniper: 0.2 });
    });

    it('leaves wave 1 as it was: normal enemies and one random draw for the boss column', () => {
        let draws = 0;
        const run = createRun(H, () => {
            draws += 1;
            return 0.5;
        });
        expect(draws).toBe(1);
        expect(counts(run.formation.enemies)).toEqual({ normal: 17, tough: 0, sniper: 0, boss: 1 });
        expect(shooters(run.formation.enemies)).toHaveLength(6);
    });

    it.each([
        [2, 2, 1], // V shape: 11 small fry
        [3, 3, 2], // checkerboard: 11 small fry
        [7, 6, 3], // checkerboard: 17 small fry
    ])('wave %i mixes in %i tough and %i sniper enemies, never over the boss', (wave, tough, sniper) => {
        for (const seed of [1, 2, 3]) {
            const c = counts(runAtWave(wave, seed).formation.enemies);
            expect(c).toMatchObject({ tough, sniper, boss: 1 });
        }
    });

    it('places the same kinds for the same seed and other ones for another seed', () => {
        expect(layout(runAtWave(3, 7))).toBe(layout(runAtWave(3, 7)));
        expect(layout(runAtWave(3, 7))).not.toBe(layout(runAtWave(3, 8)));
    });

    it('places nothing without a generator', () => {
        expect(counts(createFormation(5, 1, 620).enemies).normal).toBe(30);
    });
});

describe('tough enemy', () => {
    it('survives the first hit without scoring and falls on the second', () => {
        const run = runAtWave(2);
        const e = firstOf(run, 'tough');
        keepOnly(run, e);
        ballUnder(run, e);
        stepRun(run, 0.01, AWAY, half);
        expect(e.hp).toBe(1);
        expect(run.score).toBe(0);
        expect(run.kills).toEqual([]);
        expect(run.hits).toHaveLength(1);
        run.balls = [];
        ballUnder(run, e);
        stepRun(run, 0.01, AWAY, half);
        expect(run.kills.map((k) => k.score)).toEqual([20]);
        expect(run.formation.enemies).not.toContain(e);
    });

    it('counts a ball it catches up with again only once', () => {
        const run = runAtWave(2);
        const e = firstOf(run, 'tough');
        keepOnly(run, e);
        const b = ballUnder(run, e);
        stepRun(run, 0.01, AWAY, half);
        b.x = e.rect.x;
        b.y = e.rect.y + e.rect.h / 2 + BALL_RADIUS - 1;
        b.vy = 0;
        stepRun(run, 0.001, AWAY, half);
        expect(e.hp).toBe(1);
    });

    it('returns as a tough enemy with both hits restored', () => {
        const run = runAtWave(2);
        const e = firstOf(run, 'tough');
        keepOnly(run, e);
        e.hp = 1;
        ballUnder(run, e);
        stepRun(run, 0.01, AWAY, half);
        run.balls = [];
        run.formation.fallen[0].timer = 0;
        stepRun(run, 0.01, AWAY, half);
        expect(run.revived).toEqual([e]);
        expect(e).toMatchObject({ kind: 'tough', hp: 2 });
    });
});

describe('sniper enemy', () => {
    it('can shoot from behind other enemies, and is listed once when it is the lowest', () => {
        const run = runAtWave(1);
        const column = run.formation.enemies.filter((e) => e.col === 0);
        column[0].kind = 'sniper';
        expect(shooters(run.formation.enemies)).toHaveLength(7);
        expect(shooters(run.formation.enemies)[0]).toBe(column[0]);
        column[0].kind = 'normal';
        column[2].kind = 'sniper';
        expect(shooters(run.formation.enemies)).toHaveLength(6);
    });

    const aimY = 700 - PADDLE_HEIGHT / 2 - BALL_RADIUS;
    const angleOf = (v: { vx: number; vy: number }) => (Math.atan2(v.vx, v.vy) * 180) / Math.PI;

    it('aims at the paddle at its own speed', () => {
        const v = aimedShotVelocity(100, 200, 300, 700, 0.5);
        expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(SNIPER_SHOT_SPEED, 9);
        expect(100 + (v.vx / v.vy) * (aimY - 200)).toBeCloseTo(300, 9);
        expect(aimedShotVelocity(300, 200, 300, 700, 0.5).vx).toBeCloseTo(0, 9);
    });

    it('scatters by the spread and never flatter than the maximum angle', () => {
        expect(angleOf(aimedShotVelocity(300, 200, 300, 700, 0))).toBeCloseTo(-SNIPER_SPREAD, 9);
        expect(angleOf(aimedShotVelocity(300, 200, 300, 700, 0.999999999))).toBeCloseTo(SNIPER_SPREAD, 6);
        expect(angleOf(aimedShotVelocity(20, 500, 500, 700, 0.5))).toBeCloseTo(SNIPER_MAX_ANGLE, 9);
        expect(angleOf(aimedShotVelocity(500, 500, 20, 700, 0.5))).toBeCloseTo(-SNIPER_MAX_ANGLE, 9);
    });

    it('fires an aimed shot in a step, and the same seed repeats it', () => {
        const shoot = () => {
            const run = runAtWave(2);
            const sniper = firstOf(run, 'sniper');
            run.formation.enemies = [sniper, firstOf(run, 'boss')];
            run.fireTimer = 0;
            stepRun(run, 0.001, 100, seededRng(5));
            return { run, sniper, ball: run.balls[0] };
        };
        const { run, ball } = shoot();
        expect(Math.hypot(ball.vx, ball.vy)).toBeCloseTo(SNIPER_SHOT_SPEED, 9);
        const landing = ball.x + (ball.vx / ball.vy) * (run.paddleY - PADDLE_HEIGHT / 2 - BALL_RADIUS - ball.y);
        expect(Math.abs(landing - 100)).toBeLessThan(45); // within the spread
        expect(shoot().ball).toEqual(ball);
    });
});
