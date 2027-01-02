import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, PLAYER_H, PLAYER_W, STEP_OVER_RANGE, STOMP_TOLERANCE } from '../params';
import {
    FIGURE_ACTS,
    FIGURE_ACT_MS,
    FIGURE_BLOCK_BOTTOM,
    FIGURE_BLOCK_TOP,
    FIGURE_BOUNDS,
    FIGURE_COLS,
    FIGURE_CYCLE_MS,
    FIGURE_ROWS,
    FIGURE_STAND_Y,
    figureActAt,
    figureAt,
    type FigureAct,
} from './titleFigure';

/** The frame at `u` (0..1) through the act. */
const at = (act: FigureAct, u: number) => figureAt(FIGURE_ACTS.indexOf(act) * FIGURE_ACT_MS + u * FIGURE_ACT_MS);

describe('Title figure', () => {
    it('cycles through the three acts (stomp, step over, escape)', () => {
        expect(FIGURE_ACTS).toEqual(['stomp', 'stepOver', 'escape']);
        expect(FIGURE_CYCLE_MS).toBe(FIGURE_ACTS.length * FIGURE_ACT_MS);
        expect(figureActAt(0).act).toBe('stomp');
        expect(figureActAt(FIGURE_ACT_MS).act).toBe('stepOver');
        expect(figureActAt(2 * FIGURE_ACT_MS).act).toBe('escape');
        expect(figureActAt(FIGURE_CYCLE_MS).act).toBe('stomp');
        expect(figureActAt(FIGURE_ACT_MS - 1).act).toBe('stomp');
        const seen = new Set<string>();
        for (let t = 0; t < FIGURE_CYCLE_MS; t += 40) seen.add(figureAt(t).act);
        expect([...seen].sort()).toEqual([...FIGURE_ACTS].sort());
    });

    it('wraps negative times into the cycle', () => {
        const negative = figureAt(-10);
        const wrapped = figureAt(FIGURE_CYCLE_MS - 10);
        expect(negative.act).toBe(wrapped.act);
        expect(negative.player).toEqual(wrapped.player);
        expect(negative.ball).toEqual(wrapped.ball);
    });

    it('stomp: a descending player lands on the ball, kicks it down, bounces up and breaks the block', () => {
        const start = at('stomp', 0);
        const contact = at('stomp', 0.55);
        const hit = at('stomp', 0.7);
        const after = at('stomp', 0.75);
        expect(start.ball).not.toBeNull();
        // Start: the ball is above the standing player on a full platform.
        expect(start.player.y).toBeCloseTo(FIGURE_STAND_Y, 6);
        expect(start.ball!.y).toBeLessThan(start.player.y - PLAYER_H / 2);
        expect(start.blocks.every((row) => row.every(Boolean))).toBe(true);
        // Before contact the ball never touches the player (no miss), and the player rises then falls onto it.
        for (let u = 0; u < 0.55; u += 0.001) {
            const frame = at('stomp', u);
            const ball = frame.ball!;
            const dx = Math.max(0, Math.abs(ball.x - frame.player.x) - PLAYER_W / 2);
            const dy = Math.max(0, Math.abs(ball.y - frame.player.y) - PLAYER_H / 2);
            expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(BALL_RADIUS - 0.001);
        }
        expect(at('stomp', 0.45).player.y).toBeLessThan(contact.player.y);
        // Contact: the airborne player is descending, the ball centre sits a radius below the feet.
        expect(contact.player.y).toBeLessThan(FIGURE_STAND_Y - 1);
        const feet = contact.player.y + PLAYER_H / 2;
        expect(contact.ball!.x).toBeCloseTo(0, 6);
        expect(contact.ball!.y - feet).toBeCloseTo(BALL_RADIUS, 6);
        expect(contact.ball!.y).toBeGreaterThan(feet - STOMP_TOLERANCE);
        // The player moves down faster than the ball at contact, so the contact is a stomp and not a miss.
        const h = 0.001;
        const before = at('stomp', 0.55 - h);
        const playerVy = (contact.player.y - before.player.y) / h;
        const ballVy = (contact.ball!.y - before.ball!.y) / h;
        expect(playerVy).toBeGreaterThan(0);
        expect(playerVy).toBeGreaterThan(ballVy);
        // After contact the ball is kicked down, the player bounces up, the top-row block breaks and +50 shows.
        const bounced = at('stomp', 0.56);
        expect(bounced.player.y).toBeLessThan(contact.player.y);
        expect(bounced.ball!.y).toBeGreaterThan(contact.ball!.y);
        expect(hit.ball!.y).toBeGreaterThan(contact.ball!.y);
        expect(after.blocks[0][2]).toBe(false);
        expect(after.blocks[1][2]).toBe(true);
        expect(after.blocks[0][1]).toBe(true);
        expect(after.blocks[0][3]).toBe(true);
        expect(after.popup?.text).toBe('+50');
        expect(at('stomp', 0.95).popup?.text).toBe('+50');
        expect(start.popup).toBeNull();
        // The popup floats above the bouncing player for the whole time it shows.
        for (let u = 0.55; u < 0.949; u += 0.005) {
            const frame = at('stomp', u);
            expect(frame.popup).not.toBeNull();
            expect(frame.popup!.y + 20).toBeLessThanOrEqual(frame.player.y - PLAYER_H / 2 + 0.001);
        }
        // The kicked ball rests on the second row, always apart from the player and above the second row.
        const end = at('stomp', 0.999);
        const secondRowTop = FIGURE_BLOCK_TOP + 28;
        expect(end.ball!.y + BALL_RADIUS).toBeCloseTo(secondRowTop, 3);
        for (let u = 0.55; u < 1; u += 0.005) {
            const frame = at('stomp', u);
            const ball = frame.ball!;
            const dx = Math.max(0, Math.abs(ball.x - frame.player.x) - PLAYER_W / 2);
            const dy = Math.max(0, Math.abs(ball.y - frame.player.y) - PLAYER_H / 2);
            expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(BALL_RADIUS - 0.001);
            expect(ball.y + BALL_RADIUS).toBeLessThanOrEqual(secondRowTop + 0.001);
        }
    });

    it('step over: the player jumps over a ball passing under the feet and scores +100', () => {
        const landing = at('stepOver', 0);
        const crossing = at('stepOver', 0.46);
        expect(landing.player.y).toBeCloseTo(FIGURE_STAND_Y, 6);
        expect(landing.popup).toBeNull();
        expect(crossing.player.y).toBeLessThan(FIGURE_STAND_Y - 1);
        expect(crossing.ball).not.toBeNull();
        const feet = crossing.player.y + PLAYER_H / 2;
        expect(crossing.ball!.y).toBeGreaterThan(feet);
        expect(crossing.ball!.y - feet).toBeLessThanOrEqual(STEP_OVER_RANGE);
        expect(crossing.popup?.text).toBe('+100');
        // The whole act never touches the player: the ball always stays a ball radius from the player's box.
        for (let t = 0; t < FIGURE_ACT_MS; t += 10) {
            const frame = at('stepOver', t / FIGURE_ACT_MS);
            const ball = frame.ball!;
            const dx = Math.max(0, Math.abs(ball.x - frame.player.x) - PLAYER_W / 2);
            const dy = Math.max(0, Math.abs(ball.y - frame.player.y) - PLAYER_H / 2);
            expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(BALL_RADIUS);
            expect(frame.blocks.every((row) => row.every(Boolean))).toBe(true);
        }
    });

    it('escape: the player drops through a hole in the blocks into the exit below', () => {
        const start = at('escape', 0);
        const end = at('escape', 0.9);
        expect(start.blocks[0][2]).toBe(false);
        expect(start.blocks[1][2]).toBe(false);
        expect(start.blocks[0][1]).toBe(true);
        expect(start.blocks[1][3]).toBe(true);
        expect(start.ball).toBeNull();
        expect(start.arrow).toBe(true);
        expect(end.player.y).toBeGreaterThan(FIGURE_BLOCK_BOTTOM);
        expect(end.player.y).toBeGreaterThan(FIGURE_BLOCK_TOP);
        expect(end.player.y).toBeGreaterThan(start.player.y);
        expect(end.popup).toBeNull();
    });

    it('keeps every drawn part inside the figure box', () => {
        expect(FIGURE_BOUNDS.minX).toBeLessThan(-((FIGURE_COLS * 54) / 2));
        expect(FIGURE_BOUNDS.maxX).toBeGreaterThan((FIGURE_COLS * 54) / 2);
        for (let t = 0; t < FIGURE_CYCLE_MS; t += 10) {
            const frame = figureAt(t);
            expect(frame.player.x - PLAYER_W / 2).toBeGreaterThanOrEqual(FIGURE_BOUNDS.minX);
            expect(frame.player.x + PLAYER_W / 2).toBeLessThanOrEqual(FIGURE_BOUNDS.maxX);
            expect(frame.player.y - PLAYER_H / 2).toBeGreaterThanOrEqual(FIGURE_BOUNDS.minY);
            expect(frame.player.y + PLAYER_H / 2).toBeLessThanOrEqual(FIGURE_BOUNDS.maxY);
            if (frame.ball) {
                expect(frame.ball.x - BALL_RADIUS).toBeGreaterThanOrEqual(FIGURE_BOUNDS.minX);
                expect(frame.ball.x + BALL_RADIUS).toBeLessThanOrEqual(FIGURE_BOUNDS.maxX);
                expect(frame.ball.y - BALL_RADIUS).toBeGreaterThanOrEqual(FIGURE_BOUNDS.minY);
                expect(frame.ball.y + BALL_RADIUS).toBeLessThanOrEqual(FIGURE_BOUNDS.maxY);
            }
            if (frame.popup) {
                // Popup text at 36 px: about 46 px wide and 20 px tall around its centre.
                expect(frame.popup.x - 46).toBeGreaterThanOrEqual(FIGURE_BOUNDS.minX);
                expect(frame.popup.x + 46).toBeLessThanOrEqual(FIGURE_BOUNDS.maxX);
                expect(frame.popup.y - 20).toBeGreaterThanOrEqual(FIGURE_BOUNDS.minY);
                expect(frame.popup.y + 20).toBeLessThanOrEqual(FIGURE_BOUNDS.maxY);
            }
            expect(frame.blocks).toHaveLength(FIGURE_ROWS);
            for (const row of frame.blocks) expect(row).toHaveLength(FIGURE_COLS);
        }
    });
});
