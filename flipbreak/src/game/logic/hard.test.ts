// Hard blocks (docs/spec.md "ルール" 硬いブロック): two hits to break, the first hit bounces like a block
// without breaking or scoring, and only the second hit breaks it with the normal chain multiplier.
import { describe, expect, it } from 'vitest';
import { BLOCK_H, BLOCK_W, BLOCK_X0, BLOCK_Y0, HARD_BLOCK_HITS, SCORE_BLOCK } from '../params';
import { makeFlippers, stepWorld, type Ball, type World } from './physics';
import { GameSession, type FrameInput } from './session';
import type { Block } from './stages';

const DT = 1 / 240;
const idle: FrameInput = { left: false, right: false, charge: false };

const hardBlock = (row: number, col: number): Block => ({
    row,
    col,
    alive: true,
    hard: true,
    hitsLeft: HARD_BLOCK_HITS,
});

const ball = (x: number, y: number, vx = 0, vy = 0, chain = 0, bumperHits = 0): Ball => ({
    x,
    y,
    vx,
    vy,
    chain,
    bumperHits,
});

/** A table with only the given blocks (no bumpers or slings) and the given balls; the first ball is `ball`. */
function table(blocks: Block[], balls: Ball[]): World {
    const [first, ...rest] = balls;
    return { ball: first, extras: rest, flippers: makeFlippers(), bumpers: [], slings: [], blocks };
}

/** Put the ball just under the block cell, moving up, so the next step hits it. */
function under(b: Ball, row: number, col: number): void {
    b.x = BLOCK_X0 + col * BLOCK_W + BLOCK_W / 2;
    b.y = BLOCK_Y0 + row * BLOCK_H + (BLOCK_H - 1) + 6.9;
    b.vx = 0;
    b.vy = -300;
}

/** Reach the private stage setup (the Scene never calls it directly). */
const startStage = (s: GameSession, stage: number) => (s as unknown as { startStage(n: number): void }).startStage(stage);

describe('a hard block', () => {
    it('stands after the first hit, loses one hit and bounces the ball like a normal block without scoring', () => {
        const hb = hardBlock(0, 0);
        const b = ball(0, 0, 0, 0, 2, 5);
        const w = table([hb], [b]);
        under(b, 0, 0);
        const ev = stepWorld(w, false, false, DT);
        expect(hb.alive).toBe(true);
        expect(hb.hitsLeft).toBe(HARD_BLOCK_HITS - 1);
        expect([ev.blocks, ev.blockHits, ev.blockPoints]).toEqual([0, 1, 0]);
        expect(b.y).toBeCloseTo(84, 9);
        expect(b.vy).toBeCloseTo(297.0833, 3);
        expect(b.chain).toBe(2);
        expect(b.bumperHits).toBe(0);
    });

    it('breaks on the second hit and scores like a normal block', () => {
        const hb = hardBlock(0, 0);
        const b = ball(0, 0);
        const w = table([hb], [b]);
        under(b, 0, 0);
        stepWorld(w, false, false, DT);
        under(b, 0, 0);
        const ev = stepWorld(w, false, false, DT);
        expect(hb.alive).toBe(false);
        expect(hb.hitsLeft).toBe(0);
        expect([ev.blocks, ev.blockHits]).toEqual([1, 0]);
        expect(ev.blockPoints).toBe(SCORE_BLOCK);
        expect(b.chain).toBe(1);
    });

    it('treats a hard block with no recorded remaining hits as one hit left', () => {
        const hb: Block = { row: 0, col: 0, alive: true, hard: true };
        const b = ball(0, 0);
        const w = table([hb], [b]);
        under(b, 0, 0);
        const ev = stepWorld(w, false, false, DT);
        expect(hb.alive).toBe(false);
        expect(hb.hitsLeft).toBe(0);
        expect([ev.blocks, ev.blockHits]).toEqual([1, 0]);
    });

    it('counts one hit per ball when two balls overlap the same hard block in one step', () => {
        const hb = hardBlock(0, 0);
        const first = ball(0, 0);
        const second = ball(0, 0);
        const w = table([hb], [first, second]);
        under(first, 0, 0);
        under(second, 0, 0);
        const ev = stepWorld(w, false, false, DT);
        expect(hb.alive).toBe(false);
        expect(hb.hitsLeft).toBe(0);
        expect([ev.blocks, ev.blockHits]).toEqual([1, 1]);
        expect(ev.blockPoints).toBe(SCORE_BLOCK);
        expect([first.chain, second.chain]).toEqual([0, 1]);
    });
});

describe('a hard block in a game', () => {
    it('redraws on the first hit without scoring, and breaks with score on the second', () => {
        const s = new GameSession();
        const hb = hardBlock(0, 0);
        s.world.blocks = [hb];
        s.world.bumpers = [];
        s.world.slings = [];
        const version = s.blocksVersion;
        under(s.world.ball, 0, 0);
        const first = s.frame(idle, 5);
        expect(hb.alive).toBe(true);
        expect(hb.hitsLeft).toBe(HARD_BLOCK_HITS - 1);
        expect(s.blocksVersion).toBe(version + 1);
        expect(s.score).toBe(0);
        expect(first.brokenBlocks).toEqual([]);
        under(s.world.ball, 0, 0);
        s.frame(idle, 5);
        expect(hb.alive).toBe(false);
        expect(s.score).toBe(SCORE_BLOCK);
    });

    it('keeps stage 2 playing while a hard block stands, then clears when the last hard block breaks', () => {
        const s = new GameSession();
        startStage(s, 2);
        const blocks = s.world.blocks;
        const index = blocks.findIndex((b) => b.hard);
        expect(index).toBeGreaterThanOrEqual(0);
        blocks.forEach((b, i) => {
            if (i !== index) b.alive = false;
        });
        const hb = blocks[index];
        under(s.world.ball, hb.row, hb.col);
        s.frame(idle, 5);
        expect(hb.alive).toBe(true);
        expect(s.phase).toBe('playing');
        under(s.world.ball, hb.row, hb.col);
        s.frame(idle, 5);
        expect(hb.alive).toBe(false);
        expect(s.phase).toBe('stageClear');
    });
});
