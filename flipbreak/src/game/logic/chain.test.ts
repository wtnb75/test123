// The chain multiplier (docs/spec.md "ルール" 連鎖の倍率): the k-th block a ball breaks in a row scores
// SCORE_BLOCK * min(k, CHAIN_MAX). Expected values are worked out by hand from the spec.
import { describe, expect, it } from 'vitest';
import { BLOCK_H, BLOCK_W, BLOCK_X0, BLOCK_Y0, BUMPER_SCORE, SCORE_BLOCK } from '../params';
import { popColor, popText } from './hud';
import { chainMultiplier, makeBall, makeFlippers, stepWorld, type Ball, type StepEvents, type StepSink, type World } from './physics';
import { GameSession, type FrameInput } from './session';
import { loadBlocks, loadSlings, type Block } from './stages';

const idle: FrameInput = { left: false, right: false, charge: false };
const hold: FrameInput = { ...idle, charge: true };
const DT = 1 / 240;

/** What a step reported through the sink, in order. */
interface Seen {
    points: number[];
    chain: number[];
}
const newSeen = (): Seen => ({ points: [], chain: [] });
const sinkFor = (seen: Seen): StepSink => ({
    block: (_i, points, multiplier) => {
        seen.points.push(points);
        seen.chain.push(multiplier);
    },
    bumper: () => undefined,
});

/** A table with only the given blocks (no bumpers) and the given balls; the first ball is the world's `ball`. */
function table(blocks: Block[], balls: Ball[]): World {
    const [first, ...rest] = balls;
    return { ball: first, extras: rest, flippers: makeFlippers(), bumpers: [], slings: loadSlings(1), blocks };
}
const live = (row: number, col: number, special = false): Block => ({ row, col, alive: true, ...(special ? { special } : {}) });
const ball = (x: number, y: number, vx = 0, vy = 0, chain = 0): Ball => ({ x, y, vx, vy, chain });

/** Put `b` just under the block at (row, col), moving up, so the next step breaks it. */
function under(b: Ball, row: number, col: number): Ball {
    b.x = BLOCK_X0 + col * BLOCK_W + BLOCK_W / 2;
    b.y = BLOCK_Y0 + row * BLOCK_H + (BLOCK_H - 1) + 6.9; // bottom edge of the drawn block + 6.9 (< BALL_R 7)
    b.vx = 0;
    b.vy = -300;
    return b;
}

/** Break the blocks at the given cells one after another with `b` and report what each step gave. */
function breakAll(w: World, b: Ball, cells: Array<[number, number]>): Seen {
    const seen = newSeen();
    for (const [row, col] of cells) {
        under(b, row, col);
        stepWorld(w, false, false, DT, sinkFor(seen));
    }
    return seen;
}

/** Cells of a row of blocks that a ball can break one per step. */
const rowCells = (n: number): Array<[number, number]> => Array.from({ length: n }, (_, c) => [0, c]);
const rowBlocks = (n: number): Block[] => rowCells(n).map(([r, c]) => live(r, c));

describe('chainMultiplier', () => {
    it.each([
        [1, 1],
        [2, 2],
        [4, 4],
        [5, 5],
        [6, 5],
        [100, 5],
    ])('maps chain %i to multiplier %i (capped at CHAIN_MAX)', (k, m) => {
        expect(chainMultiplier(k)).toBe(m);
    });

    it('treats 0, negatives and NaN as 1', () => {
        expect([0, -3, Number.NaN, 0.5].map(chainMultiplier)).toEqual([1, 1, 1, 1]);
    });

    it('cuts a fraction down', () => {
        expect(chainMultiplier(2.9)).toBe(2);
    });
});

describe('popText / popColor', () => {
    it.each([
        [1, '+100', 0xffffff],
        [2, '+200 ×2', 0xffffff],
        [3, '+300 ×3', 0xffe14d],
        [4, '+400 ×4', 0xffe14d],
        [5, '+500 ×5', 0xff9f43],
        [9, '+500 ×5', 0xff9f43],
    ])('multiplier %i reads %s in colour %i', (m, text, color) => {
        expect(popText(m)).toBe(text);
        expect(popColor(m)).toBe(color);
    });
});

describe('a ball that keeps breaking blocks', () => {
    it('scores 100, 200, 300 for three blocks in a row (600)', () => {
        const w = table(rowBlocks(3), [ball(0, 0)]);
        const seen = breakAll(w, w.ball, rowCells(3));
        expect(seen.points).toEqual([100, 200, 300]);
        expect(seen.points.reduce((a, b) => a + b, 0)).toBe(600);
    });

    it('tops out at CHAIN_MAX: seven blocks give 100, 200, 300, 400, 500, 500, 500 (2,500)', () => {
        const w = table(rowBlocks(7), [ball(0, 0)]);
        const seen = breakAll(w, w.ball, rowCells(7));
        expect(seen.points).toEqual([100, 200, 300, 400, 500, 500, 500]);
        expect(seen.chain).toEqual([1, 2, 3, 4, 5, 5, 5]);
        expect(seen.points.reduce((a, b) => a + b, 0)).toBe(2500);
    });

    it('starts from the ball of a world made without a chain field (absent counts as 0)', () => {
        const b: Ball = { x: 0, y: 0, vx: 0, vy: 0 };
        const w = table(rowBlocks(2), [b]);
        expect(breakAll(w, b, rowCells(2)).points).toEqual([100, 200]);
    });

    it('reports the points of the step in StepEvents.blockPoints', () => {
        const w = table(rowBlocks(2), [ball(0, 0, 0, 0, 1)]);
        under(w.ball, 0, 0);
        const ev: StepEvents = stepWorld(w, false, false, DT);
        expect([ev.blocks, ev.blockPoints]).toEqual([1, 200]);
    });

    it('keeps the chain across a wall and a bumper, and a bumper hit stays 10 points without a multiplier', () => {
        const w = table(rowBlocks(3), [ball(0, 0)]);
        const seen = newSeen();
        under(w.ball, 0, 0);
        stepWorld(w, false, false, DT, sinkFor(seen)); // 100
        // Left wall: the ball is pushed back out of it.
        Object.assign(w.ball, { x: 3, y: 300, vx: -100, vy: 0 });
        stepWorld(w, false, false, DT, sinkFor(seen));
        // A bumper at the ball's place.
        w.bumpers = [{ x: 165, y: 300 }];
        Object.assign(w.ball, { x: 165, y: 300, vx: 0, vy: 0 });
        const bump = stepWorld(w, false, false, DT, sinkFor(seen));
        expect(bump.bumpers).toBe(1);
        expect(w.ball.chain).toBe(1);
        under(w.ball, 0, 1);
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(seen.points).toEqual([100, 200]);
    });
});

describe('surfaces that do not end the chain', () => {
    // A ball pressed into each wall of the table (left, top, right, lane wall, deflector, slants).
    it.each([
        ['left wall', 3, 300],
        ['top wall', 165, 3],
        ['right wall', 357, 300],
        ['lane wall', 331, 300],
        ['deflector', 330, 60],
        ['left slant', 60, 535],
        ['right slant', 270, 535],
    ])('keeps the chain on the %s', (_name, x, y) => {
        const w = table([], [ball(x, y, 0, 0, 3)]);
        stepWorld(w, false, false, DT);
        expect(w.ball.chain).toBe(3);
    });
});

describe('where the chain goes back to 0', () => {
    it('after a flipper touch: the next block is worth 100 again', () => {
        const w = table(rowBlocks(4), [ball(0, 0)]);
        const seen = breakAll(w, w.ball, rowCells(2)); // 100, 200
        // The ball sits on the left flipper's body.
        const f = w.flippers[0];
        Object.assign(w.ball, { x: f.px + 25.6, y: f.py + 13.6, vx: 0, vy: 0 });
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(w.ball.chain).toBe(0);
        const after = breakAll(w, w.ball, [[0, 2], [0, 3]]);
        expect(seen.points).toEqual([100, 200]);
        expect(after.points).toEqual([100, 200]);
    });

    it('when a flipper touch and a block hit land in the same step, the block counts from 1 (flippers are handled first)', () => {
        // A block placed on top of the left flipper: a ball (chain 4) resting on the flipper body also overlaps it.
        const w = table([], [ball(0, 0, 0, 0, 4)]);
        const f = w.flippers[0];
        Object.assign(w.ball, { x: f.px + 25.6, y: f.py + 13.6, vx: 0, vy: 0 });
        // Grid cell (row 28, col 2): x 93..129, y 564..582 holds the ball's spot (the drawn block is 1 px inside).
        w.blocks = [live(28, 2)];
        const seen = newSeen();
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(seen.points).toEqual([100]);
        expect(seen.chain).toEqual([1]);
    });

    it('when the ball is launched from the lane', () => {
        const s = new GameSession();
        s.world.ball.chain = 3;
        s.frame(hold, 50);
        s.frame(idle, 16);
        expect(s.world.ball.vy).toBeLessThan(0);
        expect(s.world.ball.chain).toBe(0);
    });

    it('when the ball is lost: the ball back in the lane starts at 0', () => {
        const s = new GameSession();
        s.world.ball.chain = 4;
        s.world.ball.y = 700;
        s.frame(idle, 50);
        expect(s.lives).toBe(2);
        expect(s.world.ball.chain).toBe(0);
    });

    it('when the stall rescue puts the only ball back in the lane', () => {
        const s = new GameSession();
        Object.assign(s.world.ball, { x: 165, y: 200, vx: 0, vy: 0, chain: 3 });
        s.world.bumpers = [];
        s.world.ball.vy = 0;
        // Hold it still: gravity would move it, so keep resetting its speed each frame for 5 s (STALL_TIME).
        let rescued = false;
        for (let i = 0; i < 400 && !rescued; i++) {
            if (s.world.ball.y > 100 && s.world.ball.x < 300) {
                s.world.ball.vx = 0;
                s.world.ball.vy = 0;
            }
            s.frame(idle, 16);
            rescued = s.world.ball.x > 300;
        }
        expect(rescued).toBe(true);
        expect(s.world.ball.chain).toBe(0);
    });

    it('when the next stage starts after a stage clear (the last block breaks, then CLEAR_PAUSE passes)', () => {
        const s = new GameSession();
        s.world.blocks.forEach((b, i) => (b.alive = i === 0));
        Object.assign(s.world.ball, { x: 40, y: 83.9, vx: 0, vy: -300, chain: 4 });
        s.frame(idle, 5);
        expect(s.phase).toBe('stageClear');
        for (let i = 0; i < 70 && s.phase === 'stageClear'; i++) s.frame(idle, 16);
        expect(s.stage).toBe(2);
        expect(s.world.ball.chain).toBe(0);
    });
});

describe('with several balls', () => {
    it('counts each ball on its own: a chain-2 ball scores 300 and a chain-0 ball 100 in the same step', () => {
        const w = table(rowBlocks(4), [ball(0, 0, 0, 0, 2), ball(0, 0, 0, 0, 0)]);
        under(w.ball, 0, 0);
        under(w.extras[0], 0, 3);
        const seen = newSeen();
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(seen.points).toEqual([300, 100]);
        expect([w.ball.chain, w.extras[0].chain]).toEqual([3, 1]);
    });

    it('starts the ball a special block adds at 0 while the breaking ball keeps going', () => {
        const w = table([live(0, 0, true), live(0, 1), live(0, 2)], [ball(0, 0, 0, 0, 2)]);
        under(w.ball, 0, 0);
        const seen = newSeen();
        stepWorld(w, false, false, DT, sinkFor(seen)); // +300, a ball is added
        expect(w.extras).toHaveLength(1);
        expect(w.extras[0].chain).toBe(0);
        expect(w.ball.chain).toBe(3);
        under(w.ball, 0, 1);
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(seen.points).toEqual([300, 400]);
        // The added ball's first block is 100.
        under(w.extras[0], 0, 2);
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(seen.points).toEqual([300, 400, 100]);
    });

    it('gives the block two balls overlap in one step to the first ball only', () => {
        const w = table([live(0, 0)], [ball(0, 0, 0, 0, 2), ball(0, 0, 0, 0, 0)]);
        under(w.ball, 0, 0);
        under(w.extras[0], 0, 0);
        const seen = newSeen();
        stepWorld(w, false, false, DT, sinkFor(seen));
        expect(seen.points).toEqual([300]);
        expect([w.ball.chain, w.extras[0].chain]).toEqual([3, 0]);
    });

    it('leaves the other ball’s chain alone when one ball falls out', () => {
        const s = new GameSession();
        s.world.extras.push(ball(165, 300, 0, 0, 2));
        s.world.ball.y = 700;
        s.frame(idle, 16);
        expect(s.world.extras).toHaveLength(0);
        expect(s.world.ball.chain).toBe(2);
    });
});

describe('the frame result', () => {
    it('lists the points and multiplier of each broken block in the order they broke (100 then 200)', () => {
        const s = new GameSession();
        s.world.ball.x = 57;
        s.world.ball.y = 69;
        const ev = s.frame(idle, 5);
        expect([...ev.brokenBlocks]).toHaveLength(2);
        expect([...ev.blockPoints]).toEqual([100, 200]);
        expect([...ev.blockChain]).toEqual([1, 2]);
    });

    it('scores 500 and 500 for two blocks in one step at chain 4 (the second is chain 6, capped at 5)', () => {
        const s = new GameSession();
        s.world.ball.x = 57;
        s.world.ball.y = 69;
        s.world.ball.chain = 4;
        const ev = s.frame(idle, 5);
        expect([...ev.blockPoints]).toEqual([500, 500]);
        expect([...ev.blockChain]).toEqual([5, 5]);
        expect(s.score).toBe(1000);
    });

    it('does not keep the previous frame’s lists', () => {
        const s = new GameSession();
        s.world.ball.x = 57;
        s.world.ball.y = 69;
        s.frame(idle, 5);
        const ev = s.frame(idle, 5);
        expect([...ev.brokenBlocks, ...ev.blockPoints, ...ev.blockChain]).toEqual([]);
    });

    it('adds the chain points (not blocks × 100) to the score', () => {
        const s = new GameSession();
        s.world.ball.chain = 1;
        s.world.ball.x = 40;
        s.world.ball.y = 119.9;
        s.world.ball.vy = -300;
        s.frame(idle, 5);
        expect(s.score).toBe(2 * SCORE_BLOCK);
    });

    it('gives a bumper hit exactly 10 points even for a ball with a long chain', () => {
        const s = new GameSession();
        s.world.ball.chain = 4;
        s.world.ball.x = 95;
        s.world.ball.y = 280;
        s.frame(idle, 5);
        expect(s.score).toBe(BUMPER_SCORE);
        expect(s.world.ball.chain).toBe(4);
    });
});

describe('a fresh ball', () => {
    it('starts at chain 0', () => {
        expect(makeBall().chain).toBe(0);
    });

    it('scores 24 blocks broken in one unbroken chain as 100 + 200 + 300 + 400 + 500 × 20 = 11,000', () => {
        const blocks = loadBlocks(1).map((b) => ({ ...b, special: false }));
        expect(blocks).toHaveLength(24);
        const w = table(blocks, [ball(0, 0)]);
        const cells = blocks.map((b): [number, number] => [b.row, b.col]);
        // Break from the bottom row up, so no live block sits between the ball and the next one.
        cells.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
        const seen = newSeen();
        for (const [row, col] of cells) {
            under(w.ball, row, col);
            stepWorld(w, false, false, DT, sinkFor(seen));
        }
        expect(seen.points.reduce((a, b) => a + b, 0)).toBe(100 + 200 + 300 + 400 + 500 * 20);
    });
});
