import { describe, expect, it, vi } from 'vitest';
import {
    GAME_HEIGHT, GAME_WIDTH, MINE_RADIUS, MINE_THROW_ARC_MAX, MINE_THROW_DISTANCE, MINE_THROW_SEC
} from './constants';
import { createFieldState, type BulletState, type EnemyState, type FieldState } from './field';
import { canPlaceMine, createMineState, placeMine } from './mine';
import { createPause, frameRuns } from './pause';
import {
    addMineAt, createMinefield, mineFlightPosition, mineLandingPoint, stepMinefield, throwMineAt,
    type Explosion, type Minefield, type MinefieldHooks
} from './minefield';

// Expected values are worked out by hand from docs/spec.md「地雷」(B-212: thrown mine).
const FAR = { playerX: 20, playerY: 700 };

function enemy(id: number, x: number, y: number): EnemyState {
    return {
        id, kind: 'formation', x, y, vx: 0, vy: 0, phase: 'descend', holdLeft: 0, fireTimer: 0, bulletType: 'straight'
    };
}

function bullet(id: number, x: number, y: number): BulletState {
    return { id, x, y, vx: 0, vy: 0, type: 'straight' };
}

function fieldOf(enemies: EnemyState[] = [], bullets: BulletState[] = []): FieldState {
    const f = createFieldState();
    f.enemies = enemies;
    f.bullets = bullets;
    return f;
}

type Recorder = MinefieldHooks & { bursts: Explosion[][]; asked: number };

function hooks(active = true): Recorder {
    const rec: Recorder = {
        bursts: [],
        asked: 0,
        playerTouchActive: () => {
            rec.asked += 1;
            return active;
        },
        onTouchBurst: (burst) => {
            rec.bursts.push([...burst]);
            return false;
        }
    };
    return rec;
}

/** Throws a mine from (240, 500) and steps until it lands. */
function landedMine(): { m: Minefield; f: FieldState } {
    const m = createMinefield();
    throwMineAt(m, 240, 500);
    const f = fieldOf();
    stepMinefield(m, f, { dt: MINE_THROW_SEC, ...FAR }, hooks());
    return { m, f };
}

describe('throwMineAt: landing', () => {
    it('flies from the player and becomes a mine 140 px above it after 0.3 s', () => {
        const m = createMinefield();
        const mine = throwMineAt(m, 240, 500)!;
        expect(mine).toMatchObject({ id: 1, x: 240, y: 500, age: 0 });
        expect(mine.flight).toBeDefined();
        const f = fieldOf();

        stepMinefield(m, f, { dt: 0.1, ...FAR }, hooks());
        expect(m.mines[0].flight).toBeDefined();
        expect(m.mines[0].age).toBe(0);
        expect(m.mines[0].y).toBeCloseTo(500 - MINE_THROW_DISTANCE / 3, 9);

        stepMinefield(m, f, { dt: 0.1, ...FAR }, hooks());
        expect(m.mines[0].flight).toBeDefined();

        stepMinefield(m, f, { dt: 0.1, ...FAR }, hooks());
        expect(m.mines[0].flight).toBeUndefined();
        expect(m.mines[0].x).toBe(240);
        expect(m.mines[0].y).toBe(500 - MINE_THROW_DISTANCE);
        expect(m.mines[0].age).toBe(0);
    });

    it('is still in the air at 0.29 s; one more frame of 0.02 s lands it (at most 0.3 s)', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500);
        const f = fieldOf();
        stepMinefield(m, f, { dt: 0.29, ...FAR }, hooks());
        expect(m.mines[0].flight).toBeDefined();
        stepMinefield(m, f, { dt: 0.02, ...FAR }, hooks());
        expect(m.mines[0].flight).toBeUndefined();
        expect(m.mines[0].y).toBe(360);

        const once = createMinefield();
        throwMineAt(once, 240, 500);
        stepMinefield(once, fieldOf(), { dt: MINE_THROW_SEC, ...FAR }, hooks());
        expect(once.mines[0].flight).toBeUndefined();
        expect(once.mines[0].y).toBe(360);
    });

    it('keeps the landing point inside the screen near the top edge (the mine fully on screen)', () => {
        expect(mineLandingPoint(240, 500)).toEqual({ x: 240, y: 360 });
        expect(mineLandingPoint(240, 100)).toEqual({ x: 240, y: MINE_RADIUS });
        expect(mineLandingPoint(240, 12)).toEqual({ x: 240, y: MINE_RADIUS });
        expect(mineLandingPoint(12, 100)).toEqual({ x: 12, y: MINE_RADIUS });
        expect(mineLandingPoint(100, 200)).toEqual({ x: 100, y: 60 });

        const m = createMinefield();
        throwMineAt(m, 240, 100);
        stepMinefield(m, fieldOf(), { dt: MINE_THROW_SEC, ...FAR }, hooks());
        expect(m.mines[0].x).toBe(240);
        expect(m.mines[0].y).toBe(MINE_RADIUS);
        expect(m.mines[0].y).toBeGreaterThanOrEqual(0);
        expect(m.mines[0].y).toBeLessThanOrEqual(GAME_HEIGHT);
        expect(m.mines[0].x).toBeGreaterThanOrEqual(0);
        expect(m.mines[0].x).toBeLessThanOrEqual(GAME_WIDTH);
    });

    it('arcs sideways toward the middle of the screen and ends exactly at the landing point', () => {
        const m = createMinefield();
        const mine = throwMineAt(m, 100, 500)!;
        const flight = mine.flight!;
        expect(flight.arcOffset).toBeGreaterThan(0);
        expect(flight.arcOffset).toBeLessThanOrEqual(MINE_THROW_ARC_MAX);
        expect(mineFlightPosition(flight, 0)).toEqual({ x: 100, y: 500 });
        expect(mineFlightPosition(flight, 1)).toEqual({ x: 100, y: 360 });
        const mid = mineFlightPosition(flight, 0.5);
        expect(mid.x).toBeCloseTo(100 + flight.arcOffset, 9);
        expect(mid.y).toBeCloseTo(430, 9);

        const right = throwMineAt(createMinefield(), 400, 500)!;
        expect(right.flight!.arcOffset).toBeLessThan(0);
    });

    it('uses no random numbers while stepping a flying mine', () => {
        const spy = vi.spyOn(Math, 'random');
        try {
            const m = createMinefield();
            throwMineAt(m, 240, 500);
            stepMinefield(m, fieldOf(), { dt: 0.1, ...FAR }, hooks());
            stepMinefield(m, fieldOf(), { dt: MINE_THROW_SEC, ...FAR }, hooks());
            expect(spy).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
        }
    });
});

describe('throwMineAt: nothing reacts while it is in the air', () => {
    it('ignores an enemy sitting on its landing point until it has landed', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500);
        const f = fieldOf([enemy(3, 240, 360)]);
        for (let i = 0; i < 3; i += 1) {
            const r = stepMinefield(m, f, { dt: 0.1, ...FAR }, hooks());
            expect(r.explosions).toEqual([]);
            expect(m.mines).toHaveLength(1);
            expect(f.enemies).toHaveLength(1);
        }
        expect(m.mines[0].flight).toBeUndefined(); // landed in the third step, not checked yet
        const r = stepMinefield(m, f, { dt: 0, ...FAR }, hooks());
        expect(r.explosions).toHaveLength(1);
        expect(r.explosions[0].removedEnemies).toEqual([{ id: 3, x: 240, y: 360, kind: 'formation' }]);
    });

    it('ignores the player standing on its path while in the air, and asks nothing about touching', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500);
        const f = fieldOf();
        const h = hooks();
        // the player stays where the mine was thrown from (the mine starts right on the player)
        stepMinefield(m, f, { dt: 0.01, playerX: 240, playerY: 500 }, h);
        expect(h.bursts).toEqual([]);
        expect(h.asked).toBe(0);
        expect(m.mines).toHaveLength(1);
        expect(m.mines[0].flight).toBeDefined();
    });

    it('does not sweep bullets while in the air', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500);
        const f = fieldOf([], [bullet(7, 240, 360)]);
        const r = stepMinefield(m, f, { dt: 0.1, ...FAR }, hooks());
        expect(r.explosions).toEqual([]);
        expect(f.bullets.map((b) => b.id)).toEqual([7]);
    });

    it('is not set off by another mine exploding nearby, even at its landing point', () => {
        const m = createMinefield();
        addMineAt(m, 240, 300);
        m.mines[0].age = 10; // due to explode now
        const flying = throwMineAt(m, 300, 440)!; // lands at (300, 300), 60 px from the due mine
        expect(flying.flight?.toX).toBe(300);
        const r = stepMinefield(m, fieldOf(), { dt: 0, ...FAR }, hooks());
        expect(r.explosions.map((e) => e.mineId)).toEqual([1]);
        expect(m.mines.map((x) => x.id)).toEqual([2]);
        expect(m.mines[0].flight).toBeDefined();

        // once it has landed it is an ordinary mine again
        stepMinefield(m, fieldOf(), { dt: MINE_THROW_SEC, ...FAR }, hooks());
        expect(m.mines[0].flight).toBeUndefined();
        expect(m.mines[0].x).toBe(300);
        expect(m.mines[0].y).toBe(300);
    });
});

describe('throwMineAt: overlapping landing points', () => {
    it('refuses a landing point closer than 24 px to a flying mine landing point and allows exactly 24', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500); // lands at (240, 360)
        expect(throwMineAt(m, 240, 480)).toBeNull(); // would land at (240, 340), 20 px apart
        expect(m.mines).toHaveLength(1);
        expect(m.mines[0].id).toBe(1);
        expect(throwMineAt(m, 264, 500)?.id).toBe(2); // lands at (264, 360), exactly 24 px apart
        expect(m.mines).toHaveLength(2);
    });

    it('compares landing points, not where a flying mine is right now', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500); // starts at (240, 500), lands at (240, 360)
        // lands at (240, 500), where the first mine is currently flying: its landing point is 140 px away
        expect(throwMineAt(m, 240, 640)?.id).toBe(2);
    });

    it('refuses a throw whose landing point overlaps a mine already on the field', () => {
        const m = createMinefield();
        addMineAt(m, 240, 360);
        expect(throwMineAt(m, 240, 500)).toBeNull();
        expect(throwMineAt(m, 263.99, 500)).toBeNull();
        expect(throwMineAt(m, 264, 500)?.id).toBe(2);
    });

    it('leaves the id and the ammo alone when the throw is refused', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 500);
        let state = createMineState(3);
        const refused = throwMineAt(m, 240, 480);
        if (refused && canPlaceMine(state, false)) state = placeMine(state);
        expect(refused).toBeNull();
        expect(state.count).toBe(3);
        expect(m.nextId).toBe(2);
        expect(addMineAt(m, 240, 360)).toBeNull(); // a flying mine's landing point blocks a landed mine too
        expect(m.nextId).toBe(2);
    });
});

describe('throwMineAt: grace and timeout count from landing', () => {
    it('counts the 0.5 s self-hit grace from the landing, not from the throw', () => {
        const m = createMinefield();
        throwMineAt(m, 240, 12); // landing clamped to (240, 12): the player's own place
        const f = fieldOf();
        const h = hooks();
        // in the air for 0.3 s with the player right there: nothing happens
        stepMinefield(m, f, { dt: 0.3, playerX: 240, playerY: 12 }, h);
        expect(h.bursts).toEqual([]);
        expect(h.asked).toBe(0);
        expect(m.mines).toHaveLength(1);
        // 0.5 s after landing: exactly 0.5 is still off
        const early = stepMinefield(m, f, { dt: 0.5, playerX: 240, playerY: 12 }, h);
        expect(h.bursts).toEqual([]);
        expect(h.asked).toBe(0);
        expect(early.explosions).toEqual([]);
        // 0.51 s: touching is on
        stepMinefield(m, f, { dt: 0.01, playerX: 240, playerY: 12 }, h);
        expect(h.bursts).toHaveLength(1);
        expect(h.bursts[0].map((e) => [e.mineId, e.chainCount, e.radius])).toEqual([[1, 0, 120]]);
    });

    it('counts the 10 s auto-explosion from the landing, not from the throw', () => {
        const { m, f } = landedMine();
        // 0.3 s already passed in the air; 9.99 s after landing must keep it, 10 s must explode it
        const r1 = stepMinefield(m, f, { dt: 9.99, ...FAR }, hooks());
        expect(r1.explosions).toEqual([]);
        expect(m.mines).toHaveLength(1);
        const r2 = stepMinefield(m, f, { dt: 0.01, ...FAR }, hooks());
        expect(r2.explosions.map((e) => [e.mineId, e.chainCount, e.radius])).toEqual([[1, 0, 120]]);
        expect(m.mines).toEqual([]);
    });
});

describe('flight in the Game update (pause and game over)', () => {
    // Game.update (and Demo.update) runs a frame only when `frameRuns` says so, and the pause time comes
    // from the auto-pause itself: on a paused frame or after game over stepMinefield is not called, so a
    // flying mine does not advance or land (docs/spec.md 地雷, pause.md).
    const FRAME_MS = 50; // MAX_DT = 0.05 s
    type Sim = { m: Minefield; f: FieldState; pause: ReturnType<typeof createPause>; gameOver: boolean };
    function frame(sim: Sim): void {
        const dt = sim.pause.frame(FRAME_MS);
        if (!frameRuns(sim.pause, sim.gameOver)) return;
        stepMinefield(sim.m, sim.f, { dt, ...FAR }, hooks());
    }

    it('does not advance the flight while paused and lands it after the remaining air time', () => {
        const sim: Sim = { m: createMinefield(), f: fieldOf(), pause: createPause(), gameOver: false };
        throwMineAt(sim.m, 240, 500);
        for (let i = 0; i < 2; i += 1) frame(sim); // 0.1 s in the air
        expect(sim.m.mines[0].flight?.elapsed).toBeCloseTo(0.1, 9);
        expect(sim.m.mines[0].y).toBeCloseTo(500 - MINE_THROW_DISTANCE / 3, 9);

        sim.pause.trigger();
        for (let i = 0; i < 600; i += 1) frame(sim); // 30 s paused (the first frame applies the pause)
        expect(sim.pause.isPaused).toBe(true);
        expect(sim.m.mines[0].flight?.elapsed).toBeCloseTo(0.1, 9);
        expect(sim.m.mines[0].flight).toBeDefined();
        expect(sim.m.mines[0].y).toBeCloseTo(500 - MINE_THROW_DISTANCE / 3, 9);

        expect(sim.pause.acceptPointerDown()).toBe(false); // a tap resumes and has no game effect
        for (let i = 0; i < 3; i += 1) frame(sim); // 0.25 s in the air
        expect(sim.pause.isPaused).toBe(false);
        expect(sim.m.mines[0].flight).toBeDefined();
        frame(sim); // 0.3 s: lands
        expect(sim.m.mines[0].flight).toBeUndefined();
        expect(sim.m.mines[0].x).toBe(240);
        expect(sim.m.mines[0].y).toBe(360);
        expect(sim.m.mines[0].age).toBe(0);
    });

    it('does not land a flying mine after the game is over', () => {
        const sim: Sim = { m: createMinefield(), f: fieldOf(), pause: createPause(), gameOver: false };
        throwMineAt(sim.m, 240, 500);
        for (let i = 0; i < 2; i += 1) frame(sim); // 0.1 s in the air
        sim.gameOver = true;
        for (let i = 0; i < 600; i += 1) frame(sim);
        expect(sim.m.mines[0].flight).toBeDefined();
        expect(sim.m.mines[0].flight?.elapsed).toBeCloseTo(0.1, 9);
        expect(sim.m.mines[0].y).toBeCloseTo(500 - MINE_THROW_DISTANCE / 3, 9);
        expect(sim.m.mines[0].age).toBe(0);
    });
});
