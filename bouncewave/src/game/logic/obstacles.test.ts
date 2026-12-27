import { describe, expect, it } from 'vitest';
import { OBSTACLE_OFFSET_X, SCREEN_WIDTH } from '../params';
import type { Enemy, Formation } from './formation';
import { bounceOffObstacles, crushObstacles, obstaclesForWave } from './obstacles';
import type { Ball, Rect } from './physics';

const block = (over: Partial<Rect> = {}): Rect => ({ x: 180, y: 452, w: 56, h: 14, ...over });
const ball = (over: Partial<Ball>): Ball => ({ id: 1, x: 180, y: 452, vx: 0, vy: 0, owner: 'mine', tier: 1, ...over });
const enemy = (bottom: number): Enemy => ({
    id: 1,
    col: 0,
    row: 0,
    kind: 'normal',
    baseX: 95,
    rect: { x: 95, y: bottom - 15, w: 56, h: 30 },
});
const formationOf = (enemies: Enemy[], fallen: Enemy[] = []): Formation => ({
    enemies,
    fallen: fallen.map((e) => ({ enemy: e, timer: 1 })),
    offsetX: 0,
    dir: 1,
    total: enemies.length + fallen.length,
    drop: 0,
});

describe('obstaclesForWave', () => {
    it('places no blocks in waves 1 and 2', () => {
        expect(obstaclesForWave(1, 612)).toEqual([]);
        expect(obstaclesForWave(2, 612)).toEqual([]);
    });

    it('places two 56 x 14 blocks at (180, 452) and (360, 452) from wave 3 on height 792 (danger 612)', () => {
        expect(obstaclesForWave(3, 612)).toEqual([
            { x: 180, y: 452, w: 56, h: 14 },
            { x: 360, y: 452, w: 56, h: 14 },
        ]);
    });

    it('is left-right symmetric around the screen centre', () => {
        const [a, b] = obstaclesForWave(3, 612);
        expect(a.x + b.x).toBe(SCREEN_WIDTH);
        expect(a.x).toBe(SCREEN_WIDTH / 2 - OBSTACLE_OFFSET_X);
        expect(a.y).toBe(b.y);
        expect([a.w, a.h]).toEqual([b.w, b.h]);
    });

    it('puts the centre halfway between the spawned formation bottom and the danger line: 640.5 on height 1169', () => {
        expect(obstaclesForWave(3, 989).map((r) => r.y)).toEqual([640.5, 640.5]);
    });

    it('uses the wave row count for the formation bottom: wave 5 on height 792 is (336 + 612) / 2 = 474', () => {
        expect(obstaclesForWave(5, 612).map((r) => r.y)).toEqual([474, 474]);
    });

    it('keeps placing blocks in every later wave', () => {
        for (const wave of [4, 6, 10, 20]) expect(obstaclesForWave(wave, 612)).toHaveLength(2);
    });
});

describe('bounceOffObstacles', () => {
    it('bounces an own ball off the left face: back to x = 180 - 28 - 9 = 143, moving left', () => {
        const b = ball({ x: 145, y: 452, vx: 100, vy: 30 });
        bounceOffObstacles(b, [block()]);
        expect(b.x).toBeCloseTo(143, 10);
        expect(b.vx).toBe(-100);
        expect(b.vy).toBe(30);
    });

    it('bounces an own ball off the right face: back to x = 180 + 28 + 9 = 217, moving right', () => {
        const b = ball({ x: 215, y: 452, vx: -100 });
        bounceOffObstacles(b, [block()]);
        expect(b.x).toBeCloseTo(217, 10);
        expect(b.vx).toBe(100);
    });

    it('bounces an own ball off the top face: back to y = 452 - 7 - 9 = 436, moving up', () => {
        const b = ball({ x: 180, y: 437, vx: 30, vy: 100 });
        bounceOffObstacles(b, [block()]);
        expect(b.y).toBeCloseTo(436, 10);
        expect(b.vy).toBe(-100);
        expect(b.vx).toBe(30);
    });

    it('bounces an own ball off the bottom face: back to y = 452 + 7 + 9 = 468, moving down', () => {
        const b = ball({ x: 180, y: 467, vx: 30, vy: -100 });
        bounceOffObstacles(b, [block()]);
        expect(b.y).toBeCloseTo(468, 10);
        expect(b.vy).toBe(100);
        expect(b.vx).toBe(30);
    });

    it('keeps the speed unchanged', () => {
        const b = ball({ x: 145, y: 450, vx: 120, vy: -160 });
        bounceOffObstacles(b, [block()]);
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(200, 10);
    });

    it('bounces on y when the two penetrations are equal', () => {
        const b = ball({ x: 205, y: 448, vx: 50, vy: 50 }); // px = 37 - 25 = 12, py = 16 - 4 = 12
        bounceOffObstacles(b, [block()]);
        expect(b.y).toBeCloseTo(436, 10);
        expect(b.vy).toBe(-50);
        expect(b.vx).toBe(50);
    });

    it('misses a ball that only touches the block (penetration 0) or is clear of it', () => {
        const touching = ball({ x: 143, y: 452, vx: 100 });
        const clear = ball({ x: 300, y: 300, vx: 100 });
        bounceOffObstacles(touching, [block()]);
        bounceOffObstacles(clear, [block()]);
        expect(touching).toMatchObject({ x: 143, vx: 100 });
        expect(clear).toMatchObject({ x: 300, vx: 100 });
    });

    it('lets an enemy ball pass straight through without a push or a velocity change', () => {
        const b = ball({ x: 215, y: 452, vx: -100, vy: 20, owner: 'enemy' });
        bounceOffObstacles(b, [block()]);
        expect(b).toMatchObject({ x: 215, vx: -100, vy: 20 });
        const inside = ball({ x: 180, y: 452, vx: 40, vy: 240, owner: 'enemy' });
        bounceOffObstacles(inside, [block()]);
        expect(inside).toMatchObject({ x: 180, y: 452, vx: 40, vy: 240 });
    });

    it('checks the blocks from left to right', () => {
        // Overlapping synthetic blocks: the left one pushes the ball right (x 137), then the right one bounces it on y.
        // With the other order the ball is pushed left to 113 first and the left one bounces it on y there.
        const left = { x: 100, y: 100, w: 56, h: 14 };
        const right = { x: 150, y: 100, w: 56, h: 14 };
        const b = ball({ x: 128, y: 100, vx: 100 });
        bounceOffObstacles(b, [left, right]);
        expect(b.x).toBeCloseTo(137, 10);
        expect(b.vx).toBe(100);
        expect(b.y).toBeCloseTo(116, 10);
    });
});

describe('crushObstacles', () => {
    it('removes both blocks once the formation bottom reaches their top (445) and returns the same array before', () => {
        const blocks = obstaclesForWave(3, 612);
        expect(blocks.map((r) => r.y - r.h / 2)).toEqual([445, 445]);
        expect(crushObstacles(blocks, formationOf([enemy(444.99)]))).toBe(blocks);
        expect(crushObstacles(blocks, formationOf([enemy(445)]))).toEqual([]);
    });

    it('takes the lowest enemy bottom, including a fallen one waiting to return', () => {
        const blocks = obstaclesForWave(3, 612);
        expect(crushObstacles(blocks, formationOf([enemy(300)], [enemy(445)]))).toEqual([]);
        expect(crushObstacles(blocks, formationOf([enemy(445)]))).toEqual([]);
    });

    it('does not crush at 0.01 above the top and does crush within the 0.001 tolerance', () => {
        const blocks = obstaclesForWave(3, 612);
        expect(crushObstacles(blocks, formationOf([enemy(444.99)]))).toHaveLength(2);
        expect(crushObstacles(blocks, formationOf([enemy(444.999)]))).toEqual([]);
    });

    it('drops only the block whose top the formation reached', () => {
        const leftBlock = { x: 180, y: 452, w: 56, h: 14 }; // top 445
        const rightBlock = { x: 360, y: 462, w: 56, h: 14 }; // top 455
        const left = crushObstacles([leftBlock, rightBlock], formationOf([enemy(450)]));
        expect(left).toEqual([rightBlock]);
    });

    it('does nothing while the formation has no enemies and fallen enemies left', () => {
        const blocks = obstaclesForWave(3, 612);
        expect(crushObstacles(blocks, formationOf([]))).toBe(blocks);
        expect(crushObstacles([], formationOf([enemy(445)]))).toEqual([]);
    });
});
