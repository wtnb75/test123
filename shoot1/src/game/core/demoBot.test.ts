import { describe, expect, it } from 'vitest';
import {
    BULLET_RADIUS, GAME_HEIGHT, GAME_WIDTH, MINE_INITIAL_COUNT, PLAYER_RADIUS, PLAYER_SPEED
} from './constants';
import { createFieldState, stepField } from './field';
import { addMineAt, createMinefield, stepMinefield, throwMineAt, type Explosion } from './minefield';
import { canPlaceMine, createMineState, placeMine, replenishMine, type MineState } from './mine';
import {
    addMine, advanceBarrier, advanceBlastBoost, advanceItemY, blastRadiusMultiplier, createBarrierState,
    createBlastBoostState, isGraceActive, isItemGone, itemSpawnX, itemTouchesPlayer, pickUpBarrier,
    pickUpBlastBoost, resolveFailure, rollItemDrop, type BarrierState, type BlastBoostState, type ItemKind
} from './powerup';
import { circlesOverlap, clampPosition } from './physics';
import { rushTouchesPlayer } from './soloEnemy';
import { decideDemoInput, demoMineHazards } from './demoBot';

const STEP = 1 / 60;

function enemy(x: number, y: number, vx = 0, vy = 0) {
    return { x, y, vx, vy };
}
function bullet(x: number, y: number, vx = 0, vy = 0) {
    return { x, y, vx, vy };
}
function mineState(count: number): MineState {
    return createMineState(count);
}

function input(overrides: Partial<Parameters<typeof decideDemoInput>[0]> = {}) {
    return decideDemoInput({
        px: 240, py: 360, elapsedSec: 0, enemies: [], bullets: [], mines: [],
        mineState: createMineState(MINE_INITIAL_COUNT),
        ...overrides
    });
}

describe('decideDemoInput', () => {
    it('moves down toward the starting roam target when nothing threatens the player', () => {
        const out = input();
        expect(out.moveX).toBeCloseTo(0, 9);
        expect(out.moveY).toBeCloseTo(1, 9);
        expect(out.placeMine).toBe(false);
    });

    it('stops on the roam target when it is already there (no hazards)', () => {
        const out = input({ px: 240, py: 532.8, elapsedSec: 0 });
        expect(out).toEqual({ moveX: 0, moveY: 0, placeMine: false });
    });

    it('chooses stop over an equally scored direction (stop is first in the tie order)', () => {
        // The roam target (240, 532.8) is midway between the player and the right endpoint.
        const out = input({ px: 170, py: 532.8, elapsedSec: 0 });
        expect(out).toEqual({ moveX: 0, moveY: 0, placeMine: false });
    });

    it('moves right at a quarter of the horizontal roam period', () => {
        const out = input({ px: 240, py: 564, elapsedSec: 2.25 });
        expect(out.moveX).toBeCloseTo(1, 9);
        expect(out.moveY).toBeCloseTo(0, 9);
        expect(out.placeMine).toBe(false);
    });

    it('dodges down-right from a bullet falling onto the player', () => {
        const out = input({
            px: 100, py: 600, bullets: [bullet(100, 560, 0, 180)]
        });
        expect(out.moveX).toBeCloseTo(Math.SQRT1_2, 9);
        expect(out.moveY).toBeCloseTo(Math.SQRT1_2, 9);
        expect(out.placeMine).toBe(false);
    });

    it('moves away from a mine even when the roam target is nearby', () => {
        const out = input({ px: 200, py: 600, mines: [{ x: 200, y: 650 }] });
        expect(out.moveX).toBeCloseTo(0, 9);
        expect(out.moveY).toBeCloseTo(-1, 9);
        expect(out.placeMine).toBe(false);
    });

    it('penalises an enemy inside the safe margin but outside its hit radius', () => {
        const out = input({ px: 100, py: 600, enemies: [enemy(100, 570)] });
        expect(out).toEqual({ moveX: 0, moveY: 1, placeMine: false });
    });

    it('strongly avoids an enemy that would hit the player', () => {
        const out = input({ px: 100, py: 600, enemies: [enemy(100, 585)] });
        expect(out).toEqual({ moveX: 0, moveY: 1, placeMine: false });
    });

    it('prefers a predicted enemy hit escape over accumulated margin penalties', () => {
        // Without the crash penalty the down-right diagonal wins; the hit penalty makes straight up win.
        const out = input({
            px: 240, py: 600, enemies: [enemy(202, 539), enemy(243, 612)]
        });
        expect(out).toEqual({ moveX: 0, moveY: -1, placeMine: false });
    });

    it('penalises a mine inside the safe margin but outside its hazard radius', () => {
        const out = input({ px: 200, py: 600, mines: [{ x: 200, y: 450 }] });
        expect(out.moveY).toBeGreaterThan(0);
    });

    it('returns the same input for the same state', () => {
        const state = {
            px: 123, py: 456, elapsedSec: 7.5,
            enemies: [enemy(300, 300, 10, 50)], bullets: [bullet(200, 100, 20, 150)],
            mines: [{ x: 120, y: 400 }], mineState: createMineState(2)
        };
        expect(decideDemoInput(state)).toEqual(decideDemoInput(state));
    });

    it('clamps the candidate position at the bottom wall (moving down cannot flee a mine)', () => {
        // At the bottom wall, a mine above makes right (tied with left, right first) the safe move.
        // Counting an unclamped down position as further from the mine would pick down instead.
        const out = input({ px: 240, py: 708, mines: [{ x: 240, y: 600 }] });
        expect(out).toEqual({ moveX: 1, moveY: 0, placeMine: false });
    });

    describe('mine placement conditions', () => {
        const base = { px: 200, py: 600 };

        it('places a mine for an enemy in the window 160-340 px above', () => {
            expect(input({ ...base, enemies: [enemy(220, 350)] }).placeMine).toBe(true);
        });

        it.each([
            ['below the near edge (160 px above)', 450],
            ['exactly at the near edge', 440],
            ['above the far edge (340 px above)', 250],
            ['exactly at the far edge', 260]
        ])('does not place a mine for an enemy %s', (_name, y) => {
            expect(input({ ...base, enemies: [enemy(220, y)] }).placeMine).toBe(false);
        });

        it('requires the enemy within 70 px horizontally (70 exactly is excluded)', () => {
            expect(input({ ...base, enemies: [enemy(280, 350)] }).placeMine).toBe(false);
            expect(input({ ...base, enemies: [enemy(270, 350)] }).placeMine).toBe(false);
            expect(input({ ...base, enemies: [enemy(269, 350)] }).placeMine).toBe(true);
        });

        it('does not place a mine whose landing point (py - 140) is within 194 px of an existing mine (194 exactly is allowed)', () => {
            // landmark: the mine lands at (200, 600 - 140 = 460)
            expect(input({ ...base, enemies: [enemy(220, 350)], mines: [{ x: 200, y: 267 }] }).placeMine)
                .toBe(false);
            expect(input({ ...base, enemies: [enemy(220, 350)], mines: [{ x: 200, y: 266 }] }).placeMine)
                .toBe(true);
            expect(input({ ...base, enemies: [enemy(220, 350)], mines: [{ x: 200, y: 300 }] }).placeMine)
                .toBe(false);
        });

        it('does not place a mine with a bullet within 70 px (70 exactly is allowed)', () => {
            expect(input({ ...base, enemies: [enemy(220, 350)], bullets: [bullet(200, 560)] }).placeMine)
                .toBe(false);
            expect(input({ ...base, enemies: [enemy(220, 350)], bullets: [bullet(200, 530)] }).placeMine)
                .toBe(true);
        });

        it('does not place a mine with no stock left', () => {
            expect(input({ ...base, enemies: [enemy(220, 350)], mineState: mineState(0) }).placeMine)
                .toBe(false);
        });
    });
});

describe('demoMineHazards', () => {
    it('gives a landed mine its own place and a mine in the air its landing point', () => {
        const m = createMinefield();
        const flying = throwMineAt(m, 200, 600)!;
        addMineAt(m, 400, 300);
        expect(demoMineHazards(m.mines)).toEqual([
            { x: 200, y: 600 - 140 },
            { x: 400, y: 300 }
        ]);
        expect(flying.flight?.toX).toBe(200);
    });
});

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

type RunResult = { survived: boolean; explosions: number; placed: number; xspan: number };

/** The demo's update order from docs/spec/title-demo.md, driven by the real core and bot. */
function simulateDemo(seed: number, seconds: number): RunResult {
    const rand = mulberry32(seed);
    let px = GAME_WIDTH / 2;
    let py = GAME_HEIGHT - 80;
    let elapsedSec = 0;
    const field = createFieldState();
    const minefield = createMinefield();
    let mines: MineState = createMineState(MINE_INITIAL_COUNT);
    let barrier: BarrierState = createBarrierState();
    let blastBoost: BlastBoostState = createBlastBoostState();
    let items: { kind: ItemKind; x: number; y: number }[] = [];
    let gameOver = false;
    let explosions = 0;
    let placed = 0;
    let minX = px;
    let maxX = px;
    const fail = (): boolean => {
        const res = resolveFailure(barrier);
        barrier = res.state;
        if (res.outcome === 'gameover') {
            gameOver = true;
            return true;
        }
        return false;
    };
    const apply = (exs: readonly Explosion[]): void => {
        for (const ex of exs) {
            explosions += 1;
            mines = replenishMine(mines);
            for (const removed of ex.removedEnemies) {
                const kind = rollItemDrop(rand);
                if (kind !== null) items.push({ kind, x: itemSpawnX(removed.x), y: removed.y });
            }
        }
    };
    for (let f = 0; f < Math.round(seconds * 60) && !gameOver; f += 1) {
        const decision = decideDemoInput({
            px, py, elapsedSec, enemies: field.enemies, bullets: field.bullets,
            mines: demoMineHazards(minefield.mines), mineState: mines
        });
        elapsedSec += STEP;
        barrier = advanceBarrier(barrier, STEP);
        blastBoost = advanceBlastBoost(blastBoost, STEP);
        px += decision.moveX * PLAYER_SPEED * STEP;
        py += decision.moveY * PLAYER_SPEED * STEP;
        const clamped = clampPosition(px, py, PLAYER_RADIUS, GAME_WIDTH, GAME_HEIGHT);
        px = clamped.x;
        py = clamped.y;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        if (decision.placeMine && canPlaceMine(mines, gameOver) && throwMineAt(minefield, px, py)) {
            mines = placeMine(mines);
            placed += 1;
        }
        const kept: typeof items = [];
        for (const item of items) {
            item.y = advanceItemY(item.y, STEP);
            if (isItemGone(item.y)) continue;
            if (itemTouchesPlayer(item.x, item.y, px, py)) {
                if (item.kind === 'mine') mines = addMine(mines);
                else if (item.kind === 'barrier') barrier = pickUpBarrier(barrier);
                else blastBoost = pickUpBlastBoost(blastBoost);
            } else {
                kept.push(item);
            }
        }
        items = kept;
        const stepped = stepField(field, { dt: STEP, elapsedSec, playerX: px, playerY: py, rand }, (e) =>
            e.kind === 'rush' && rushTouchesPlayer(e.x, e.y, px, py) && fail());
        if (stepped.aborted) break;
        const mineStep = stepMinefield(minefield, field, {
            dt: STEP, playerX: px, playerY: py, blastMultiplier: blastRadiusMultiplier(blastBoost)
        }, {
            playerTouchActive: () => !isGraceActive(barrier),
            onTouchBurst: (burst) => {
                apply(burst);
                return fail();
            }
        });
        if (mineStep.aborted) break;
        apply(mineStep.explosions);
        if (mineStep.playerHit && fail()) break;
        for (const b of field.bullets) {
            if (circlesOverlap(b.x, b.y, BULLET_RADIUS, px, py, PLAYER_RADIUS)) {
                fail();
                break;
            }
        }
    }
    return { survived: !gameOver, explosions, placed, xspan: maxX - minX };
}

describe('demo bot qualities over 40 seeded 30-second runs', () => {
    it('meets the survival, explosion, placement and coverage bars', () => {
        const runs = Array.from({ length: 40 }, (_, i) => simulateDemo(i + 1, 30));
        const survived = runs.filter((r) => r.survived).length;
        const withExplosion = runs.filter((r) => r.explosions > 0).length;
        const withPlacement = runs.filter((r) => r.placed > 0).length;
        const wide = runs.filter((r) => r.xspan >= GAME_WIDTH * 0.4).length;

        // The spec's bars with the measured values in parentheses (title-demo.md テスト観点, thrown mines).
        expect(survived).toBeGreaterThanOrEqual(30); // measured 33
        expect(withExplosion).toBeGreaterThanOrEqual(36); // measured 39
        expect(withPlacement).toBeGreaterThanOrEqual(36); // measured 40
        expect(wide).toBeGreaterThanOrEqual(36); // measured 40
        // Empty runs would make the counts above meaningless: check the non-trivial counts too.
        expect(runs.some((r) => r.survived)).toBe(true);
    });
});
