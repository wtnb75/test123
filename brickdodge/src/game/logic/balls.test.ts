import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, BLOCK_BOTTOM, BLOCK_H, BLOCK_TOP, BLOCK_W, COLS, PADDLE_Y, ROWS } from '../params';
import { ballCount, ballSpeed, hitNearestBlock, moveBall, steer } from './balls';
import { isStanding, type Block } from './blocks';
import { createState, waitingBall, type Ball } from './state';

const ball = (over: Partial<Ball> = {}): Ball => ({ ...waitingBall(), wait: 0, x: 270, y: 300, vx: 100, vy: 100, ...over });
const blank = (): Block[][] => Array.from({ length: ROWS }, () => Array.from({ length: COLS }, (): Block => 'empty'));
const emptyState = () => {
    const state = createState();
    state.blocks = blank();
    return state;
};
/** Angle from straight down, in degrees, positive to the right. */
const downAngle = (b: Ball) => (Math.atan2(b.vx, b.vy) * 180) / Math.PI;
const noAim = () => 0.99;

describe('ball speed and count', () => {
    it.each([
        [1, 0, 240],
        [2, 0, 270],
        [3, 0, 300],
        [1, 10, 270],
        [2, 10, 300],
        [3, 10, 330],
        [3, 60, 480],
        [1, 500, 480],
    ])('on stage %s at %s s in the stage the speed is %s px/s', (stage, time, speed) => {
        expect(ballSpeed(stage, time)).toBe(speed);
    });

    it.each([
        [1, 0, 1],
        [1, 19.99, 1],
        [1, 20, 2],
        [2, 0, 2],
        [2, 20, 3],
        [3, 0, 2],
        [3, 20, 3],
        [3, 60, 5],
        [1, 1000, 5],
    ])('on stage %s at %s s in the stage there are %s balls', (stage, time, count) => {
        expect(ballCount(stage, time)).toBe(count);
    });
});

describe('steer', () => {
    const run = (vx: number, vy: number) => {
        const b = ball();
        steer(b, vx, vy, 100);
        return b;
    };

    it('keeps at least 15% horizontal speed, going right and down when a component is zero', () => {
        const vertical = run(0, 5);
        expect(vertical.vx).toBeCloseTo(15);
        expect(vertical.vy).toBeGreaterThan(0);
        const flat = run(-5, 0);
        expect(flat.vx).toBeLessThan(0);
        expect(flat.vy).toBeCloseTo(35);
    });

    it('keeps the signs and the speed of a direction that is already allowed', () => {
        const b = run(-3, -4);
        expect(b.vx).toBeCloseTo(-60);
        expect(b.vy).toBeCloseTo(-80);
    });

    it('turns a near-vertical direction only as far as the floor', () => {
        expect(run(-0.01, -1).vx).toBeCloseTo(-15);
    });
});

describe('serving', () => {
    it('waits, then serves from just below the paddle within 60 degrees of straight down', () => {
        const state = emptyState();
        state.paddleX = 100;
        const waiting = waitingBall();
        moveBall(waiting, state, 0.5, () => 0);
        expect(waiting.wait).toBeCloseTo(0.5);
        moveBall(waiting, state, 0.5, () => 0);
        expect([waiting.x, waiting.y]).toEqual([100, PADDLE_Y + 14]);
        expect(downAngle(waiting)).toBeCloseTo(-60);
        const right = waitingBall();
        moveBall(right, state, 1, () => 0.999999);
        expect(downAngle(right)).toBeCloseTo(60, 2);
    });
});

describe('walls and edges', () => {
    it('bounces off the left and right walls', () => {
        const left = ball({ x: BALL_RADIUS + 0.1, vx: -100 });
        moveBall(left, emptyState(), 0.1, noAim);
        expect(left.x).toBe(BALL_RADIUS);
        expect(left.vx).toBeGreaterThan(0);
        const right = ball({ x: 540 - BALL_RADIUS - 0.1 });
        moveBall(right, emptyState(), 0.1, noAim);
        expect(right.x).toBe(540 - BALL_RADIUS);
        expect(right.vx).toBeLessThan(0);
    });

    it('keeps a ball until its centre is more than a radius above the screen', () => {
        const after = (y: number) => {
            const b = ball({ x: 20, y, vy: -100 });
            moveBall(b, emptyState(), 1e-6, noAim);
            return b.wait > 0;
        };
        expect([after(-5), after(-BALL_RADIUS - 0.5)]).toEqual([false, true]);
    });

    it.each([
        ['top', ball({ x: 20, y: -BALL_RADIUS + 0.5, vy: -100, side: 1, counted: true })],
        ['bottom', ball({ y: BLOCK_BOTTOM + BALL_RADIUS - 0.5, vy: 100, side: 1, stomped: true })],
    ])('a ball leaving through the %s goes back to waiting and forgets what it did', (_edge, leaving) => {
        moveBall(leaving, emptyState(), 0.1, noAim);
        expect(leaving).toEqual(waitingBall());
    });
});

describe('a ball in flight', () => {
    it('takes the speed of the stage and its time in it, not the total time', () => {
        const state = emptyState();
        state.stage = 2;
        state.stageTime = 10;
        state.time = 500;
        const b = ball({ vx: 60, vy: 80 });
        moveBall(b, state, 0.5, noAim);
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(300);
        expect([b.x, b.y]).toEqual([270 + b.vx * 0.5, 300 + b.vy * 0.5]);
    });
});

describe('paddle returns', () => {
    const near = (over: Partial<Ball>) => ball({ x: 270, y: PADDLE_Y, vx: 30, vy: -200, ...over });
    const returned = (b: Ball, rng = noAim, playerX = 270, stage = 1) => {
        const state = emptyState();
        state.stage = stage;
        state.player.x = playerX;
        moveBall(b, state, 1e-6, rng);
        return b;
    };

    it.each([
        [318, 60],
        [294, 30],
        [222, -60],
    ])('a ball at x %s leaves at %s degrees from straight down', (x, angle) => {
        expect(downAngle(returned(near({ x })))).toBeCloseTo(angle, 0);
    });

    it('returns a ball caught beyond the end of the paddle at 60 degrees at most', () => {
        expect(downAngle(returned(near({ x: 322 })))).toBeCloseTo(60);
        expect(downAngle(returned(near({ x: 218 })))).toBeCloseTo(-60);
    });

    it('reaches a ball 15 px below the middle of the paddle', () => {
        expect(returned(near({ y: PADDLE_Y + 15 })).vy).toBeGreaterThan(0);
    });

    it('aims at the player when the roll is under the aim rate, clamped to 60 degrees', () => {
        const aimed = returned(near({ x: 270 }), () => 0.14, 270 + 542);
        expect(downAngle(aimed)).toBeCloseTo(45, 0);
        const clamped = returned(near({ x: 270 }), () => 0, 270 - 5000);
        expect(downAngle(clamped)).toBeCloseTo(-60);
        expect(downAngle(returned(near({ x: 294 }), () => 0.15, 800))).toBeCloseTo(30, 0);
    });

    it.each([
        [1, 0.15],
        [2, 0.3],
        [3, 0.55],
    ])('stage %s aims only when the roll is under its rate %s', (stage, rate) => {
        const aimed = returned(near({ x: 294 }), () => rate - 0.0001, 812, stage);
        expect(downAngle(aimed)).toBeCloseTo(44, 0);
        const plain = returned(near({ x: 294 }), () => rate, 812, stage);
        expect(downAngle(plain)).toBeCloseTo(30, 0);
    });

    it('leaves a ball that is moving down on its own course', () => {
        const b = returned(near({ x: 294, vx: 36, vy: 200 }));
        expect(b.vx / b.vy).toBeCloseTo(36 / 200);
    });

    it.each([
        ['too high above', near({ y: PADDLE_Y - 16 })],
        ['beside the paddle', near({ x: 270 + 57 })],
    ])('leaves a ball alone when it is %s', (_case, b) => {
        const vy = Math.sign(b.vy);
        expect(Math.sign(returned(b).vy)).toBe(vy);
    });
});

describe('hitting blocks', () => {
    const full = () => createState().blocks;
    const standing = (blocks: Block[][]) => blocks.flat().filter(isStanding).length;

    it('breaks one block from above and sends the ball up', () => {
        const blocks = full();
        const b = ball({ x: 27, y: BLOCK_TOP - 8, vy: 100 });
        hitNearestBlock(b, blocks);
        expect(blocks[0][0]).toBe('empty');
        expect(standing(blocks)).toBe(COLS * ROWS - 1);
        expect(b.vy).toBe(-100);
        expect(b.vx).toBe(100);
    });

    it('turns the ball sideways when it hits a side face', () => {
        const blocks = blank();
        blocks[0][2] = 'normal';
        const b = ball({ x: 2 * BLOCK_W - 8, y: BLOCK_TOP + 14, vx: 100 });
        hitNearestBlock(b, blocks);
        expect(b.vx).toBe(-100);
        expect(b.vy).toBe(100);
    });

    it('sends a ball that hits from below downwards', () => {
        const b = ball({ x: 27, y: BLOCK_TOP + ROWS * BLOCK_H + 8, vy: -100 });
        hitNearestBlock(b, full());
        expect(b.vy).toBe(100);
    });

    it('sends a ball that hits a right face to the right', () => {
        const blocks = blank();
        blocks[0][2] = 'normal';
        const b = ball({ x: 3 * BLOCK_W + 8, y: BLOCK_TOP + 14, vx: -100 });
        hitNearestBlock(b, blocks);
        expect(b.vx).toBe(100);
    });

    it('compares the offset from the block centre relative to its width and height', () => {
        const blocks = blank();
        blocks[0][2] = 'normal';
        // 25 px beside and 22 px above the centre: farther in px sideways, farther in block sizes upwards.
        const b = ball({ x: 160, y: BLOCK_TOP - 8, vx: -100, vy: 100 });
        hitNearestBlock(b, blocks);
        expect([b.vx, b.vy]).toEqual([-100, -100]);
    });

    it('sends a ball at the exact centre of a block upwards', () => {
        const b = ball({ x: 135, y: BLOCK_TOP + BLOCK_H / 2, vy: 100 });
        hitNearestBlock(b, full());
        expect(b.vy).toBe(-100);
    });

    it('does not turn back a ball that is already leaving the block it breaks', () => {
        const above = ball({ x: 27, y: BLOCK_TOP - 8, vy: -100 });
        hitNearestBlock(above, full());
        expect(above.vy).toBe(-100);
        const blocks = blank();
        blocks[0][2] = 'normal';
        const beside = ball({ x: 2 * BLOCK_W - 8, y: BLOCK_TOP + 14, vx: -100 });
        hitNearestBlock(beside, blocks);
        expect(beside.vx).toBe(-100);
    });

    it('breaks the block a flying ball runs into', () => {
        const state = createState();
        const b = ball({ x: 27, y: BLOCK_TOP - 8, vx: 30 });
        moveBall(b, state, 1e-6, noAim);
        expect(state.blocks[0][0]).toBe('empty');
        expect(b.vy).toBeLessThan(0);
    });

    it('does nothing at exactly one radius away', () => {
        const blocks = full();
        hitNearestBlock(ball({ y: BLOCK_TOP - BALL_RADIUS }), blocks);
        expect(standing(blocks)).toBe(COLS * ROWS);
    });

    it('takes the left block, then the upper one, when two are equally near', () => {
        const sideways = full();
        hitNearestBlock(ball({ x: BLOCK_W, y: BLOCK_TOP - 5 }), sideways);
        expect([sideways[0][0], sideways[0][1]]).toEqual(['empty', 'normal']);
        const stacked = full();
        stacked[0][1] = 'empty';
        stacked[1][1] = 'empty';
        hitNearestBlock(ball({ x: BLOCK_W + 5, y: BLOCK_TOP + BLOCK_H }), stacked);
        expect([stacked[0][0], stacked[1][0]]).toEqual(['empty', 'normal']);
    });

    it('always hits the nearest block, matching a brute-force search (seeded)', () => {
        let seed = 1;
        const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        let broke = 0;
        let missed = 0;
        for (let i = 0; i < 3000; i++) {
            const blocks = full().map((line) => line.map((): Block => (random() < 0.6 ? 'normal' : 'empty')));
            const b = ball({ x: random() * 540, y: BLOCK_TOP - 30 + random() * (ROWS * BLOCK_H + 60) });
            const near: { d: number; row: number; col: number }[] = [];
            blocks.forEach((line, row) =>
                line.forEach((alive, col) => {
                    const cx = Math.min((col + 1) * BLOCK_W, Math.max(col * BLOCK_W, b.x));
                    const cy = Math.min(BLOCK_TOP + (row + 1) * BLOCK_H, Math.max(BLOCK_TOP + row * BLOCK_H, b.y));
                    const d = Math.sqrt((b.x - cx) ** 2 + (b.y - cy) ** 2);
                    if (isStanding(alive) && d < BALL_RADIUS) near.push({ d, row, col });
                }),
            );
            near.sort((a, c) => a.d - c.d || a.row - c.row || a.col - c.col);
            const before = blocks.map((line) => [...line]);
            hitNearestBlock(b, blocks);
            const gone = before.flatMap((line, row) =>
                line.flatMap((alive, col) => (isStanding(alive) && !isStanding(blocks[row][col]) ? [[row, col]] : [])),
            );
            const expected = near.length > 0 ? [[near[0].row, near[0].col]] : [];
            if (JSON.stringify(gone) !== JSON.stringify(expected)) expect.fail(`case ${i}: ${JSON.stringify({ gone, expected })}`);
            if (near.length > 0) broke++;
            else missed++;
        }
        expect(broke).toBeGreaterThan(100);
        expect(missed).toBeGreaterThan(100);
    });
});

describe('hard and explosive blocks', () => {
    it('cracks a hard block on the first hit, leaves it standing and reflects the ball like a normal block', () => {
        const blocks = blank();
        blocks[0][2] = 'hard';
        const b = ball({ x: 2 * BLOCK_W + 27, y: BLOCK_TOP - 8, vx: 100, vy: 100 });
        hitNearestBlock(b, blocks);
        expect(blocks[0][2]).toBe('cracked');
        expect([b.vx, b.vy]).toEqual([100, -100]);
        const second = ball({ x: 2 * BLOCK_W - 8, y: BLOCK_TOP + 14, vx: 100, vy: 100 });
        hitNearestBlock(second, blocks);
        expect(blocks[0][2]).toBe('empty');
        expect([second.vx, second.vy]).toEqual([-100, 100]);
    });

    it('breaks an explosive block and its neighbours on one hit and reflects like a normal block', () => {
        const blocks = blank();
        blocks[0][1] = 'hard';
        blocks[0][2] = 'explosive';
        blocks[0][3] = 'normal';
        blocks[1][2] = 'cracked';
        const b = ball({ x: 2 * BLOCK_W + 27, y: BLOCK_TOP - 8, vx: 100, vy: 100 });
        hitNearestBlock(b, blocks);
        expect(blocks.flat().filter(isStanding)).toEqual([]);
        expect([b.vx, b.vy]).toEqual([100, -100]);
    });

    it('leaves the player and the ball speed alone when an explosion clears blocks', () => {
        const state = createState();
        state.blocks = blank();
        state.blocks[0][4] = 'explosive';
        state.blocks[0][5] = 'normal';
        state.player = { x: 200, y: 700, vy: -50, onGround: false, jumping: true };
        const b = ball({ x: 4 * BLOCK_W + 27, y: BLOCK_TOP - 8 });
        moveBall(b, state, 1e-6, noAim);
        expect([state.blocks[0][4], state.blocks[0][5]]).toEqual(['empty', 'empty']);
        expect(state.player).toEqual({ x: 200, y: 700, vy: -50, onGround: false, jumping: true });
        expect([b.vx > 0, b.vy < 0]).toEqual([true, true]);
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(240);
    });
});
