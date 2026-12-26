import { describe, expect, it } from 'vitest';
import {
    BULLET_R,
    DT_MAX,
    JUMP_SPEED,
    MAX_FALL,
    PLATFORM_H,
    PLATFORM_W,
    PLAYER_H,
    PLAYER_W,
    PX_PER_METER,
    SCREEN_WIDTH,
    STAGES,
    type StageDef,
    WALL_H,
} from '../params';
import { type Bullet, type BulletField, createBulletField, stepBullets } from './bullets';
import { createBuiltPlatform, pressAction, type Platform, type Player, stepPlayer } from './physics';
import { createSim, startYFor, stepSim, type Sim } from './sim';
import { FIRST_STAGE } from './stages';
import { type Rect, rectsOverlap, sweptCircleTouchesRect, type Wall, wallsFor } from './walls';

const [ONE, TWO, THREE] = STAGES;
const idle = () => 0;
const H = 528;
const START_Y = 264; // startYFor(528)

/** A synthetic wall rectangle from its edges (world y grows downward). */
const wallRect = (top: number, bottom: number, left: number, right: number): Wall => ({
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
});
const blockWall = wallRect(100, 120, 100, 200);

const mover = (over: Partial<Player> = {}): Player => ({ x: 180, y: 300, vy: 0, onGround: false, lock: 0, ...over });
const move = (p: Player, dir: number, dt: number, walls: readonly Wall[], platforms: Platform[] = []): void =>
    stepPlayer(p, dir, dt, platforms, -10000, walls);

const quietField = (bullets: Bullet[] = [], over: Partial<BulletField> = {}): BulletField => ({
    ...createBulletField(),
    spawnTimer: 1e9,
    bullets,
    ...over,
});

/** Free x intervals of the screen at the y band [top, bottom] (walls are obstacles). */
const freeIntervals = (walls: readonly Wall[], top: number, bottom: number): [number, number][] => {
    const covered = walls
        .filter((w) => w.y < bottom && w.y + w.h > top)
        .map((w): [number, number] => [Math.max(0, w.x), Math.min(SCREEN_WIDTH, w.x + w.w)])
        .sort((a, b) => a[0] - b[0]);
    const free: [number, number][] = [];
    let x = 0;
    for (const [a, b] of covered) {
        if (a > x) free.push([x, a]);
        x = Math.max(x, b);
    }
    if (x < SCREEN_WIDTH) free.push([x, SCREEN_WIDTH]);
    return free;
};

/**
 * Whether the free space over a stage connects the start (below the lowest wall) to the goal height (above the
 * highest wall), moving up through overlapping free x intervals of consecutive y bands.
 */
const reachesGoal = (stage: StageDef, height: number): boolean => {
    const startY = startYFor(height);
    const goalY = startY - stage.goalMeters * PX_PER_METER;
    const walls = wallsFor(stage, startY);
    const edges = [...new Set([goalY, startY, ...walls.flatMap((w) => [w.y, w.y + w.h])])].sort((a, b) => a - b);
    const bands = edges.slice(0, -1).map((top, i) => freeIntervals(walls, top, edges[i + 1]));
    const bottomBand = bands.length - 1;
    const seen = bands.map(() => new Set<number>());
    const queue: { band: number; interval: number }[] = [];
    bands[bottomBand].forEach(([a, b], i) => {
        if (a <= SCREEN_WIDTH / 2 && SCREEN_WIDTH / 2 <= b) {
            seen[bottomBand].add(i);
            queue.push({ band: bottomBand, interval: i });
        }
    });
    for (let head = 0; head < queue.length; head++) {
        const { band, interval } = queue[head];
        if (band === 0) return true;
        const [a, b] = bands[band][interval];
        const above = band - 1;
        bands[above].forEach(([c, d], j) => {
            if (seen[above].has(j) || !(a < d && c < b)) return;
            seen[above].add(j);
            queue.push({ band: above, interval: j });
        });
    }
    return false;
};

describe('stage walls data', () => {
    it('has no walls on stage 1 (not defined in STAGE_WALLS, empty list in world)', () => {
        expect(wallsFor(ONE, START_Y)).toEqual([]);
        expect(createSim(H).walls).toEqual([]);
    });

    it('places stage 2 and stage 3 walls as fixed rectangles at top = startY - topMeters x PX_PER_METER', () => {
        expect(WALL_H).toBe(20);
        expect(wallsFor(TWO, START_Y)).toEqual([
            { x: 0, y: 264 - 55 * 10, w: 210, h: 20 },
            { x: 150, y: 264 - 135 * 10, w: 210, h: 20 },
        ]);
        expect(wallsFor(THREE, START_Y)).toEqual([
            { x: 0, y: 264 - 45 * 10, w: 250, h: 20 },
            { x: 110, y: 264 - 105 * 10, w: 250, h: 20 },
            { x: 110, y: 264 - 165 * 10, w: 140, h: 20 },
        ]);
    });

    it('moves with startY when the screen height changes (H = 520 -> 260, H = 779 -> 390)', () => {
        expect(wallsFor(TWO, startYFor(520))[0].y).toBe(260 - 55 * 10);
        expect(wallsFor(TWO, startYFor(779))[0].y).toBe(390 - 55 * 10);
        expect(wallsFor(THREE, startYFor(520))[2].y).toBe(260 - 165 * 10);
    });

    it('creates the stage walls inside createSim and passes them to later stages only', () => {
        expect(createSim(H, TWO).walls).toEqual(wallsFor(TWO, START_Y));
        expect(createSim(H, THREE).walls).toHaveLength(3);
        expect(createSim(H, ONE).walls).toHaveLength(0);
    });

    it('stage 3 has more walls and narrower gaps than stage 2', () => {
        const gaps = (stage: StageDef) => {
            const walls = wallsFor(stage, START_Y);
            return Math.max(
                ...walls.flatMap((w) => freeIntervals(walls, w.y, w.y + w.h).map(([a, b]) => b - a)),
            );
        };
        expect(wallsFor(THREE, START_Y).length).toBeGreaterThan(wallsFor(TWO, START_Y).length);
        expect(gaps(THREE)).toBeLessThan(gaps(TWO));
    });

    it('keeps stage 1 values untouched (no walls added to STAGES)', () => {
        expect(FIRST_STAGE).toBe(ONE);
        expect(Object.keys(ONE)).not.toContain('walls');
    });
});

describe('wall gaps and connectivity', () => {
    it.each(STAGES)('stage $number: every wall height keeps gaps wider than PLATFORM_W and a platform fits', (stage) => {
        const walls = wallsFor(stage, START_Y);
        for (const w of walls) {
            const gaps = freeIntervals(walls, w.y, w.y + w.h);
            expect(gaps.length).toBeGreaterThan(0);
            for (const [a, b] of gaps) {
                expect(b - a).toBeGreaterThan(PLATFORM_W);
                const centre = (a + b) / 2;
                const platform: Rect = { x: centre - PLATFORM_W / 2, y: w.y, w: PLATFORM_W, h: PLATFORM_H };
                for (const other of walls) expect(rectsOverlap(platform, other)).toBe(false);
            }
        }
    });

    it.each(STAGES)('stage $number: the gaps connect so the player can reach the goal', (stage) => {
        for (const height of [520, 528, 779]) {
            expect(reachesGoal(stage, height)).toBe(true);
        }
    });

    it('stage 1 has no wall obstacles so the whole vertical strip is free', () => {
        expect(freeIntervals(wallsFor(ONE, START_Y), 0, START_Y)).toEqual([[0, SCREEN_WIDTH]]);
    });
});

describe('player against walls: sides', () => {
    it('stops at the wall side when moving left into the wall right edge (x = right + PLAYER_W / 2)', () => {
        const p = mover({ x: 212, y: 110 });
        move(p, -1, 0.1, [blockWall]);
        expect(p.x).toBe(200 + PLAYER_W / 2);
    });

    it('stops at the wall side when moving right into a wall left edge, even when starting flush', () => {
        const p = mover({ x: 90, y: 110 }); // right edge is exactly at the wall left edge 100
        move(p, 1, 0.1, [blockWall]);
        expect(p.x).toBe(100 - PLAYER_W / 2);
    });

    it('does not block moving sideways while standing on the wall top (feet = wall top)', () => {
        const p = mover({ x: 150, y: 100, onGround: true });
        move(p, 1, 0.1, [blockWall]);
        expect(p.x).toBeCloseTo(169, 10);
        expect(p.onGround).toBe(true);
    });

    it('does not block moving sideways when the head is exactly at the wall bottom', () => {
        const p = mover({ x: 150, y: 120 + PLAYER_H });
        move(p, 1, 0.1, [blockWall]);
        expect(p.x).toBeCloseTo(169, 10);
    });

    it('pushes a player already inside a wall out to the nearer side', () => {
        const left = mover({ x: 120, y: 110 });
        move(left, 0, 1 / 60, [blockWall]);
        expect(left.x).toBe(100 - PLAYER_W / 2);
        const right = mover({ x: 180, y: 110 });
        move(right, 0, 1 / 60, [blockWall]);
        expect(right.x).toBe(200 + PLAYER_W / 2);
    });

    it('pushes an overlapping player toward the gap when one side is off-screen', () => {
        const leftWall = wallRect(100, 120, 0, 250);
        const towardsGap = mover({ x: 70, y: 110 }); // nearer side (left, x = -10) is off-screen
        move(towardsGap, 0, 1 / 60, [leftWall]);
        expect(towardsGap.x).toBe(250 + PLAYER_W / 2);

        const rightWall = wallRect(100, 120, 150, 360);
        const otherGap = mover({ x: 350, y: 110 }); // nearer side (right, x = 370) is off-screen
        move(otherGap, 0, 1 / 60, [rightWall]);
        expect(otherGap.x).toBe(150 - PLAYER_W / 2);
    });

    it('leaves sideways movement free when the player is beside the wall horizontally (no x overlap)', () => {
        const p = mover({ x: 230, y: 110 });
        move(p, 1, 0.1, [blockWall]);
        expect(p.x).toBeCloseTo(249, 10);
    });
});

describe('player against walls: below, above and tunnel prevention', () => {
    it('stops the rise at the wall bottom and zeroes vy when jumping into it from below', () => {
        const p = mover({ x: 150, y: 120 + PLAYER_H + 5, vy: -JUMP_SPEED });
        move(p, 0, 1 / 60, [blockWall]);
        expect(p.y).toBe(120 + PLAYER_H);
        expect(p.vy).toBe(0);
        expect(p.onGround).toBe(false);
    });

    it('stops at the nearest wall bottom when two walls are above in the same step', () => {
        // upper wall bottom 105, lower wall bottom 120; the nearer one (120) wins
        const upper = wallRect(80, 105, 100, 200);
        const p = mover({ x: 150, y: 150, vy: -JUMP_SPEED });
        move(p, 0, DT_MAX, [upper, blockWall]);
        expect(p.y).toBe(120 + PLAYER_H);
        expect(p.vy).toBe(0);
        const reversed = mover({ x: 150, y: 150, vy: -JUMP_SPEED });
        move(reversed, 0, DT_MAX, [blockWall, upper]);
        expect(reversed.y).toBe(120 + PLAYER_H);
    });

    it('ignores a wall below the player and one the rise does not reach yet', () => {
        const below = wallRect(200, 220, 100, 200);
        const rising = mover({ x: 150, y: 153, vy: -JUMP_SPEED });
        move(rising, 0, 1 / 60, [below]);
        expect(rising.y).toBeCloseTo(153 - 535 / 60, 8);
        expect(rising.vy).toBeCloseTo(-535, 8);

        const short = mover({ x: 150, y: 153, vy: -100 });
        move(short, 0, 1 / 60, [blockWall]);
        expect(short.y).toBeCloseTo(153 - 75 / 60, 8);
        expect(short.vy).toBeCloseTo(-75, 8);
        expect(short.onGround).toBe(false);
    });

    it('lands on the higher of a platform top and a wall top crossed in the same step', () => {
        const platformBelowWall = mover({ x: 150, y: 95, vy: 200 });
        move(platformBelowWall, 0, 0.1, [blockWall], [createBuiltPlatform(150, 110)]);
        expect(platformBelowWall.y).toBe(100); // wall top 100 is above the platform top 110

        const platformAboveWall = mover({ x: 150, y: 95, vy: 200 });
        const lowerWall = wallRect(110, 130, 100, 200);
        move(platformAboveWall, 0, 0.1, [lowerWall], [createBuiltPlatform(150, 100)]);
        expect(platformAboveWall.y).toBe(100); // platform top 100 wins over the wall top 110
    });

    it('lands on the wall top when falling from above, and jogs onto onGround', () => {
        const p = mover({ x: 150, y: 95, vy: 100 });
        move(p, 0, 0.1, [blockWall]);
        expect(p.y).toBe(100);
        expect(p.vy).toBe(0);
        expect(p.onGround).toBe(true);
    });

    it('lands when the feet start exactly at the wall top', () => {
        const p = mover({ x: 150, y: 100, vy: 0 });
        move(p, 0, 1 / 60, [blockWall]);
        expect(p.y).toBe(100);
        expect(p.onGround).toBe(true);
    });

    it('lands on the highest top when two walls are crossed in one step', () => {
        const lower = wallRect(110, 130, 100, 200);
        const upper = wallRect(100, 120, 100, 200);
        const p = mover({ x: 150, y: 95, vy: 200 });
        move(p, 0, 0.1, [lower, upper]);
        expect(p.y).toBe(100);
        expect(p.onGround).toBe(true);
    });

    it('lets the player jump from the wall top', () => {
        const p = mover({ x: 150, y: 100, onGround: true });
        const platforms: Platform[] = [];
        expect(pressAction(p, platforms, [blockWall])).toBe('jump');
        expect(p.vy).toBe(-JUMP_SPEED);
        expect(platforms).toHaveLength(0);
    });

    it('does not block or land on anything in the gap beside the wall', () => {
        const falling = mover({ x: 50, y: 95, vy: 100 });
        move(falling, 0, 0.1, [blockWall]);
        expect(falling.y).toBeCloseTo(120, 10);
        expect(falling.onGround).toBe(false);

        const rising = mover({ x: 50, y: 153, vy: -JUMP_SPEED });
        move(rising, 0, 1 / 60, [blockWall]);
        expect(rising.y).toBeCloseTo(153 - 535 / 60, 8);
        expect(rising.vy).toBeCloseTo(-535, 8);
    });

    it('does not tunnel through a wall when falling at MAX_FALL with dt at DT_MAX', () => {
        const p = mover({ x: 150, y: 99, vy: MAX_FALL });
        move(p, 0, DT_MAX, [blockWall]);
        expect(p.y).toBe(100);
        expect(p.vy).toBe(0);
        expect(p.onGround).toBe(true);
    });

    it('does not tunnel through a thin wall when falling at MAX_FALL with dt at DT_MAX', () => {
        const thin = wallRect(100, 105, 100, 200);
        const p = mover({ x: 150, y: 99, vy: MAX_FALL });
        move(p, 0, DT_MAX, [thin]);
        expect(p.y).toBe(100);
        expect(p.onGround).toBe(true);
    });

    it('does not tunnel through a wall when rising at JUMP_SPEED with dt at DT_MAX', () => {
        const p = mover({ x: 150, y: 120 + PLAYER_H + 1, vy: -JUMP_SPEED });
        move(p, 0, DT_MAX, [blockWall]);
        expect(p.y).toBe(120 + PLAYER_H);
        expect(p.vy).toBe(0);
    });

    it('does not tunnel through a thin wall when rising at JUMP_SPEED with dt at DT_MAX', () => {
        const thin = wallRect(100, 105, 100, 200);
        const p = mover({ x: 150, y: 105 + PLAYER_H + 1, vy: -JUMP_SPEED });
        move(p, 0, DT_MAX, [thin]);
        expect(p.y).toBe(105 + PLAYER_H);
        expect(p.vy).toBe(0);
    });
});

describe('stepSim uses the walls of its stage', () => {
    it('lands on a stage 2 wall from above', () => {
        const s = createSim(H, TWO);
        s.field.spawnTimer = 1e9;
        s.viewTop = -400;
        s.player.x = 100;
        s.player.y = -287; // 1 px above the 55 m wall top (-286)
        s.player.vy = 100;
        s.player.onGround = false;
        stepSim(s, 0, 0, DT_MAX, idle);
        expect(s.player.y).toBe(-286);
        expect(s.player.onGround).toBe(true);
    });
});

describe('platform creation overlapping walls', () => {
    it('does not create a platform overlapping a wall and returns none', () => {
        const p = mover({ x: 230, y: 105, lock: 0 }); // platform spans x 190..270, overlapping the wall x 100..200
        const platforms: Platform[] = [];
        expect(pressAction(p, platforms, [blockWall])).toBe('none');
        expect(platforms).toHaveLength(0);
    });

    it('keeps existing platforms when a new platform is refused at the wall', () => {
        const kept = [createBuiltPlatform(50, 150), createBuiltPlatform(60, 160)];
        const platforms = [...kept];
        const p = mover({ x: 230, y: 105, lock: 0 });
        expect(pressAction(p, platforms, [blockWall])).toBe('none');
        expect(platforms).toEqual(kept);
        expect(platforms).toHaveLength(2);
    });

    it('creates a platform in the gap, including when its edge only touches the wall edge', () => {
        const p = mover({ x: 240, y: 105, lock: 0 }); // platform x 200..280: left edge touches the wall right edge 200
        const platforms: Platform[] = [];
        expect(pressAction(p, platforms, [blockWall])).toBe('platform');
        expect(platforms).toHaveLength(1);
        expect(platforms[0]).toMatchObject({ kind: 'built', x: 240, y: 105, w: PLATFORM_W, h: PLATFORM_H });
    });

    it('still jumps when on the wall top instead of building a platform', () => {
        const p = mover({ x: 150, y: 100, onGround: true, lock: 0 });
        const platforms: Platform[] = [];
        expect(pressAction(p, platforms, [blockWall])).toBe('jump');
        expect(platforms).toHaveLength(0);
    });
});

describe('bullets against walls', () => {
    const stepWalls = (f: BulletField, dt: number, walls: readonly Wall[], viewTop = 0) => {
        stepBullets(f, dt, viewTop, H, 0, idle, undefined, undefined, walls);
    };

    it('removes a vertical bullet that reaches the wall', () => {
        const f = quietField([{ x: 150, y: 80, vx: 0, vy: 200 }]);
        stepWalls(f, 0.1, [blockWall]); // moves to y = 100 (wall top)
        expect(f.bullets).toHaveLength(0);
    });

    it('removes a diagonal bullet that crosses the wall', () => {
        const f = quietField([{ x: 120, y: 80, vx: 110, vy: 200 }]);
        stepWalls(f, 0.2, [blockWall]); // moves to (142, 120), crossing the wall
        expect(f.bullets).toHaveLength(0);
    });

    it('removes a homing bullet that hits the wall too', () => {
        const f = quietField([{ x: 150, y: 80, vx: 0, vy: 200, homingLeft: 0.4 }]);
        stepWalls(f, 0.1, [blockWall]);
        expect(f.bullets).toHaveLength(0);
    });

    it('keeps a bullet that flies through the gap', () => {
        const f = quietField([{ x: 50, y: 80, vx: 0, vy: 200 }]);
        stepWalls(f, 0.2, [blockWall]);
        expect(f.bullets).toHaveLength(1);
        expect(f.bullets[0]).toMatchObject({ x: 50, y: 120 });
    });

    it('removes a fast bullet at dt = DT_MAX without tunneling', () => {
        const f = quietField([{ x: 150, y: 90, vx: 0, vy: 380 }]);
        stepWalls(f, DT_MAX, [blockWall]); // moves 12.67 px into the wall
        expect(f.bullets).toHaveLength(0);
    });

    it("removes a bullet at exactly BULLET_R from the wall and keeps it just beyond that distance", () => {
        const exact = quietField([{ x: 150, y: 92, vx: 0, vy: 200 }]);
        stepWalls(exact, 0.005, [blockWall]); // moves to y = 93: distance to the wall top 100 is exactly 7
        expect(exact.bullets).toHaveLength(0);
        const beyond = quietField([{ x: 150, y: 92, vx: 0, vy: 200 }]);
        stepWalls(beyond, 0.004, [blockWall]); // moves to y = 92.8: distance 7.2 > 7
        expect(beyond.bullets).toHaveLength(1);
    });

    it('removes a newly created bullet that appears inside a wall and keeps one in the gap', () => {
        const inside = quietField([], { warns: [{ x: 150, vx: 0, vy: 200, t: 0.1 }] });
        // bullet spawns at viewTop - BULLET_R = 114 - 7 = 107, inside the wall y 100..120
        stepWalls(inside, 0.1, [blockWall], 114);
        expect(inside.warns).toHaveLength(0);
        expect(inside.bullets).toHaveLength(0);

        const gap = quietField([], { warns: [{ x: 50, vx: 0, vy: 200, t: 0.1 }] });
        stepWalls(gap, 0.1, [blockWall], 114);
        expect(gap.warns).toHaveLength(0);
        expect(gap.bullets).toHaveLength(1);
    });

    it('keeps the wall between a bullet and the player: the player in the wall shadow is not hit', () => {
        const setup = (stage: StageDef): Sim => {
            const s = createSim(H, stage);
            s.field.spawnTimer = 1e9;
            s.viewTop = -500;
            s.player.x = 180;
            s.player.y = -235; // head -263: below the stage 2 55 m wall (bottom -266)
            s.player.vy = 0;
            s.player.onGround = true;
            s.highestFeetY = -235;
            s.platforms.push(createBuiltPlatform(180, -235));
            s.field.bullets.push({ x: 180, y: -350, vx: 0, vy: 200 }); // above the wall
            return s;
        };
        const walled = setup(TWO);
        for (let i = 0; i < 36; i++) stepSim(walled, 0, 0, 1 / 60, idle);
        expect(walled.field.bullets).toHaveLength(0); // stopped at the wall
        expect(walled.lives).toBe(3);
        expect(walled.outcome).toBeNull();

        const open = setup(ONE);
        for (let i = 0; i < 36; i++) stepSim(open, 0, 0, 1 / 60, idle);
        expect(open.lives).toBe(2); // without a wall the bullet reaches the player
    });
});

describe('sweptCircleTouchesRect', () => {
    it('is true for a point inside or on the rectangle, false for a point outside the radius', () => {
        expect(sweptCircleTouchesRect(150, 110, 150, 110, blockWall, 0)).toBe(true); // inside
        expect(sweptCircleTouchesRect(150, 120, 150, 120, blockWall, 0)).toBe(true); // on the edge
        expect(sweptCircleTouchesRect(50, 50, 50, 50, blockWall, BULLET_R)).toBe(false); // zero length, far
        expect(sweptCircleTouchesRect(96, 106, 50, 106, blockWall, BULLET_R)).toBe(true); // start point within 7 of the edge
        expect(sweptCircleTouchesRect(50, 106, 96, 106, blockWall, BULLET_R)).toBe(true); // end point within 7 of the edge
    });

    it('catches a segment crossing the rectangle in either direction', () => {
        expect(sweptCircleTouchesRect(150, 50, 150, 150, blockWall, 0)).toBe(true);
        expect(sweptCircleTouchesRect(150, 150, 150, 50, blockWall, 0)).toBe(true);
        expect(sweptCircleTouchesRect(150, 50, 100, 90, blockWall, 0)).toBe(false);
        expect(sweptCircleTouchesRect(50, 50, 90, 90, blockWall, 0)).toBe(false);
    });

    it('returns false for segments parallel to edges and outside the rectangle', () => {
        expect(sweptCircleTouchesRect(50, 100, 50, 120, blockWall, 0)).toBe(false); // vertical left
        expect(sweptCircleTouchesRect(250, 100, 250, 120, blockWall, 0)).toBe(false); // vertical right
        expect(sweptCircleTouchesRect(100, 50, 200, 50, blockWall, 0)).toBe(false); // horizontal above
        expect(sweptCircleTouchesRect(100, 200, 200, 200, blockWall, 0)).toBe(false); // horizontal below
    });

    it('catches a grazing corner within the radius even when both endpoints are outside the radius', () => {
        const grazing = (d: number) => {
            const closest = 100 - d / Math.SQRT2;
            const tangent = 5 / Math.SQRT2;
            const ax = closest + tangent;
            const ay = closest - tangent;
            const bx = closest - tangent;
            const by = closest + tangent;
            return sweptCircleTouchesRect(ax, ay, bx, by, blockWall, BULLET_R);
        };
        expect(grazing(6)).toBe(true);
        expect(grazing(7)).toBe(true);
        expect(grazing(7.01)).toBe(false);
    });
});
