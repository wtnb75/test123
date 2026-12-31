import { describe, expect, it } from 'vitest';
import { BALL_RADIUS, BLOCK_BOTTOM, BLOCK_TOP, FIXED_STEP, GRAVITY, PADDLE_Y, PLAYER_H } from '../params';
import { ballCount, ballSpeed, moveBall } from './balls';
import type { Block } from './blocks';
import { isStomp, resolveContacts, steppedOver, touches } from './contacts';
import { movePaddle, paddleTarget } from './paddle';
import { movePlayer } from './player';
import { STAGE_COUNT, stageBlocks, stageTop } from './stages';
import { createState, waitingBall, type Ball, type GameEvent, type State } from './state';
import { score, step } from './step';

const IDLE = { left: false, right: false, jump: false };
const START_Y = BLOCK_TOP - PLAYER_H / 2;
const ball = (over: Partial<Ball> = {}): Ball => ({ ...waitingBall(), wait: 0, x: 270, y: 300, vx: 100, vy: 100, ...over });
const rng = () => 0.5;

function run(state: State, input: Partial<typeof IDLE>, steps: number): GameEvent[] {
    const events: GameEvent[] = [];
    for (let i = 0; i < steps; i++) movePlayer(state, { ...IDLE, ...input }, FIXED_STEP, events);
    return events;
}

describe('player', () => {
    it('starts standing on the middle of the top row and stays there', () => {
        const state = createState();
        run(state, {}, 60);
        expect(state.player).toEqual({ x: 270, y: START_Y, vy: 0, onGround: true, jumping: false });
    });

    it('moves at 220 px/s and stops at both walls', () => {
        const state = createState();
        run(state, { right: true }, 60);
        expect(state.player.x).toBeCloseTo(380);
        run(state, { right: true }, 600);
        expect(state.player.x).toBe(528);
        run(state, { left: true }, 600);
        expect(state.player.x).toBe(12);
    });

    it('stands still when both directions are held', () => {
        const state = createState();
        run(state, { left: true, right: true }, 30);
        expect(state.player.x).toBe(270);
    });

    it('jumps about two rows from the ground, and not again in the air', () => {
        const state = createState();
        expect(run(state, { jump: true }, 1)).toEqual(['jump']);
        expect(state.player.jumping).toBe(true);
        let top = state.player.y;
        const events: GameEvent[] = [];
        for (let i = 0; i < 40; i++) {
            events.push(...run(state, { jump: true }, 1));
            top = Math.min(top, state.player.y);
        }
        expect(events).toEqual([]);
        expect(START_Y - top).toBeGreaterThan(56);
        expect(START_Y - top).toBeLessThan(70);
        run(state, {}, 60);
        expect([state.player.y, state.player.onGround, state.player.jumping]).toEqual([START_Y, true, false]);
    });

    it('falls into a hole and cannot walk out through its side', () => {
        const state = createState();
        state.blocks[0][5] = 'empty';
        state.player.x = 297;
        run(state, {}, 60);
        expect(state.player.y).toBe(START_Y + 28);
        expect(state.player.jumping).toBe(false);
        run(state, { right: true }, 60);
        expect(state.player.x).toBe(324 - 12);
        run(state, { left: true }, 60);
        expect(state.player.x).toBe(270 + 12);
    });

    it('is not a jump to walk into a hole and fall', () => {
        const state = createState();
        state.blocks[0][5] = 'empty';
        state.player.x = 297;
        run(state, {}, 5);
        expect([state.player.onGround, state.player.jumping]).toEqual([false, false]);
    });

    it('stops rising when the head meets a block', () => {
        const state = createState();
        state.player = { x: 270, y: BLOCK_TOP + 28 + PLAYER_H / 2 + 1, vy: -400, onGround: false, jumping: true };
        state.blocks = state.blocks.map((line, row) => line.map((): Block => (row === 0 ? 'normal' : 'empty')));
        run(state, {}, 1);
        expect(state.player.y).toBe(BLOCK_TOP + 28 + PLAYER_H / 2);
        expect(state.player.vy).toBe(0);
    });

    it.each(['hard', 'cracked', 'explosive'] as const)('stands on a %s block like on a normal one', (kind) => {
        const state = createState();
        state.blocks = state.blocks.map((line, row) => line.map((): Block => (row === 0 ? kind : 'empty')));
        run(state, {}, 60);
        expect(state.player).toEqual({ x: 270, y: START_Y, vy: 0, onGround: true, jumping: false });
    });
});

describe('paddle', () => {
    const withBalls = (...balls: Ball[]) => Object.assign(createState(), { balls });

    it('follows the topmost ball that is coming up below it', () => {
        const state = withBalls(
            ball({ x: 100, y: 400, vy: -50 }),
            ball({ x: 500, y: 200, vy: -50 }),
            ball({ x: 40, y: 150, vy: 50 }),
            ball({ x: 60, y: PADDLE_Y - 1, vy: -50 }),
            { ...waitingBall(), x: 30, y: 120, vy: -50 },
        );
        expect(paddleTarget(state)).toBe(500);
    });

    it('returns to the middle without such a ball', () => {
        expect(paddleTarget(withBalls(ball()))).toBe(270);
    });

    it('moves at 360 px/s and stays inside the screen', () => {
        const state = withBalls(ball({ x: 539, y: 200, vy: -50 }));
        movePaddle(state, 0.5);
        expect(state.paddleX).toBeCloseTo(450);
        movePaddle(state, 1);
        expect(state.paddleX).toBe(492);
        state.balls[0].x = 1;
        movePaddle(state, 5);
        expect(state.paddleX).toBe(48);
    });
});

describe('contacts', () => {
    const FEET = 500 + PLAYER_H / 2;
    const airborne = (over: Partial<State['player']> = {}) => {
        const state = createState();
        state.player = { x: 270, y: 500, vy: 100, onGround: false, jumping: true, ...over };
        return state;
    };
    const resolve = (state: State, ...balls: Ball[]) => {
        state.balls = balls;
        const events: GameEvent[] = [];
        resolveContacts(state, events);
        return events;
    };

    it('touches only when closer than the radius', () => {
        const p = airborne().player;
        expect(touches(ball({ x: 270 + 12 + BALL_RADIUS, y: 500 }), p)).toBe(false);
        expect(touches(ball({ x: 270 + 12 + BALL_RADIUS - 0.1, y: 500 }), p)).toBe(true);
    });

    it('counts a stomp only below 6 px above the feet, while closing in and airborne', () => {
        const p = airborne().player;
        expect(isStomp(ball({ y: FEET - 5.9, vy: -50 }), p)).toBe(true);
        expect(isStomp(ball({ y: FEET - 6, vy: -50 }), p)).toBe(false);
        expect(isStomp(ball({ y: FEET, vy: 100 }), p)).toBe(false);
        expect(isStomp(ball({ y: FEET, vy: -50 }), { ...p, onGround: true })).toBe(false);
    });

    it('kicks a stomped ball down and bounces the player once, scoring each ball', () => {
        const state = airborne();
        const a = ball({ x: 260, y: FEET + 2, vy: -80 });
        const b = ball({ x: 280, y: FEET + 2, vy: -60 });
        expect(resolve(state, a, b)).toEqual(['stomp', 'stomp']);
        expect([a.vy, b.vy, a.y, a.stomped]).toEqual([80, 60, FEET + BALL_RADIUS, true]);
        expect([state.player.vy, state.stomps, state.result]).toEqual([-400, 2, null]);
    });

    it('sends a stomped ball downwards even if it was already falling', () => {
        const falling = ball({ y: FEET + 2, vy: 50 });
        resolve(airborne(), falling);
        expect(falling.vy).toBe(50);
    });

    it('measures the distance from the corner of the player, not a square around it', () => {
        expect(touches(ball({ x: 270 + 12 + 7, y: 500 + 18 + 7 }), airborne().player)).toBe(false);
    });

    it('ends on a miss and counts nothing else from that step, whatever the ball order', () => {
        const stomped = () => ball({ y: FEET + 2, vy: -80 });
        const passing = () => ball({ x: 300, y: FEET + 20, side: -1 });
        const hitting = () => ball({ y: 490 });
        for (const balls of [
            [stomped(), passing(), hitting()],
            [hitting(), passing(), stomped()],
        ]) {
            const state = airborne();
            expect(resolve(state, ...balls)).toEqual([]);
            expect([state.result, state.stomps, state.stepOvers]).toEqual(['hit', 0, 0]);
        }
    });

    it('is a miss to meet a ball with the feet while standing', () => {
        const state = airborne({ onGround: true, jumping: false, vy: 0 });
        expect(resolve(state, ball({ y: FEET + 2, vy: -80 }))).toEqual([]);
        expect(state.result).toBe('hit');
    });

    it('starts an airtime by stomping while falling, so a later pass counts', () => {
        const state = airborne({ jumping: false });
        resolve(state, ball({ y: FEET + 2, vy: -80 }));
        expect(state.player.jumping).toBe(true);
        const other = ball({ x: 240, y: FEET + 20, side: 1 });
        expect(resolve(state, other)).toEqual(['stepOver']);
    });

    it('ignores balls that are waiting to be served', () => {
        const state = airborne();
        expect(resolve(state, { ...waitingBall(), x: 270, y: 500 })).toEqual([]);
        expect(state.result).toBeNull();
    });

    describe('stepping over', () => {
        const cross = (from: number, to: number, depth: number, over: Partial<State['player']> = {}) => {
            const p = airborne(over).player;
            const b = ball({ x: from, y: FEET + depth });
            const first = steppedOver(b, p);
            b.x = to;
            return [first, steppedOver(b, p)];
        };

        it.each([
            [240, 300],
            [300, 240],
        ])('counts a ball passing from %s to %s under a jumping player', (from, to) => {
            expect(cross(from, to, 20)).toEqual([false, true]);
        });

        it.each([
            [0, false],
            [0.1, true],
            [90, true],
            [90.1, false],
        ])('at depth %s counts: %s', (depth, counted) => {
            expect(cross(240, 300, depth)[1]).toBe(counted);
        });

        it('does not count while falling without a jump', () => {
            expect(cross(240, 300, 20, { jumping: false })[1]).toBe(false);
        });

        it('counts a ball once per airtime, also when it passes through the exact middle', () => {
            const state = airborne();
            const b = ball({ y: FEET + 20 });
            const at = (x: number) => {
                b.x = x;
                return steppedOver(b, state.player);
            };
            expect([at(240), at(270), at(300), at(240)]).toEqual([false, false, true, false]);
            state.player.jumping = false;
            at(240);
            state.player.jumping = true;
            expect(at(300)).toBe(true);
        });

        it('does not count a ball after it was stomped, but keeps what was counted before', () => {
            const state = airborne();
            const b = ball({ x: 240, y: FEET + 20, side: 1 });
            expect(resolve(state, b)).toEqual(['stepOver']);
            Object.assign(b, { x: 270, y: FEET + 2, vy: -500 });
            expect(resolve(state, b)).toEqual(['stomp']);
            expect([state.stepOvers, state.stomps]).toEqual([1, 1]);
            const other = airborne();
            const stomped = ball({ x: 260, y: FEET + 2, vy: -80, side: -1 });
            resolve(other, stomped);
            Object.assign(stomped, { x: 310, y: other.player.y + PLAYER_H / 2 + 20 });
            expect(resolve(other, stomped)).toEqual([]);
            // Landing forgets the stomp: the same ball counts in the next jump.
            other.player.jumping = false;
            resolve(other, stomped);
            other.player.jumping = true;
            stomped.x = 230;
            expect(resolve(other, stomped)).toEqual(['stepOver']);
        });
    });
});

describe('a whole step', () => {
    const emptied = () => {
        const state = createState();
        state.blocks = state.blocks.map((line) => line.map((): Block => 'empty'));
        return state;
    };

    it('advances time, adds balls when they are due and serves them after a second', () => {
        const state = createState();
        state.stageTime = 20 - FIXED_STEP / 2;
        step(state, IDLE, FIXED_STEP, rng);
        expect(state.balls).toHaveLength(2);
        expect(state.steps).toBe(1);
        expect(state.stageTime).toBeCloseTo(20 + FIXED_STEP / 2);
        expect(state.time).toBeCloseTo(FIXED_STEP);
        expect(state.balls[1].wait).toBeCloseTo(1 - FIXED_STEP);
        for (let i = 0; i < 120; i++) step(state, IDLE, FIXED_STEP, rng);
        expect(state.balls[1].wait).toBeLessThanOrEqual(0);
        expect(state.balls[1].vy).toBeGreaterThan(0);
    });

    it('adds balls by the time in the stage and keeps the stage start count as the floor', () => {
        const state = createState();
        state.stage = 2;
        state.balls = Array.from({ length: 2 }, waitingBall);
        state.stageTime = 20 - FIXED_STEP / 2;
        step(state, IDLE, FIXED_STEP, rng);
        expect(state.balls).toHaveLength(3);
        expect(ballCount(state.stage, state.stageTime)).toBe(3);
    });

    it('moves the paddle towards a ball that is coming up', () => {
        const state = createState();
        state.balls = [ball({ x: 500, y: 300, vy: -100 })];
        step(state, IDLE, FIXED_STEP, rng);
        expect(state.paddleX).toBeCloseTo(273);
    });

    it('escapes once the top of the player is below the last row', () => {
        const state = emptied();
        state.player.y = BLOCK_BOTTOM + PLAYER_H / 2 - 1;
        state.player.onGround = false;
        step(state, IDLE, FIXED_STEP, rng);
        expect([state.stage, state.result]).toEqual([1, null]);
        for (let i = 0; i < 20 && state.stage === 1; i++) step(state, IDLE, FIXED_STEP, rng);
        expect([state.stage, state.result]).toEqual([2, null]);
    });

    it('is not an escape while the top of the player is level with the bottom of the last row', () => {
        const at = (y: number) => {
            const state = emptied();
            // The upward speed cancels this step's gravity, so the player does not move.
            state.player = { x: 270, y, vy: -GRAVITY * FIXED_STEP, onGround: false, jumping: false };
            step(state, IDLE, FIXED_STEP, rng);
            return state.stage;
        };
        expect(at(BLOCK_BOTTOM + PLAYER_H / 2)).toBe(1);
        expect(at(BLOCK_BOTTOM + PLAYER_H / 2 + 0.01)).toBe(2);
    });

    it('takes a miss over an escape in the same step', () => {
        const state = emptied();
        state.player = { x: 270, y: BLOCK_BOTTOM + PLAYER_H / 2 + 1, vy: 100, onGround: false, jumping: false };
        state.balls = [ball({ x: 270, y: BLOCK_BOTTOM - 1, vy: 300 })];
        step(state, IDLE, FIXED_STEP, rng);
        expect([state.result, state.stage, state.escapes]).toEqual(['hit', 1, 0]);
    });

    it('does nothing after the run has ended', () => {
        const state = createState();
        state.result = 'hit';
        expect(step(state, { left: true, right: false, jump: true }, FIXED_STEP, rng)).toEqual([]);
        expect([state.time, state.steps, state.player.x]).toEqual([0, 0, 270]);
    });
});

describe('stages', () => {
    it('starts on stage 1 with the original board', () => {
        const state = createState();
        expect([state.stage, state.escapes, state.result]).toEqual([1, 0, null]);
        expect(state.blocks).toEqual(stageBlocks(1));
    });

    it('advances to 2 and 3 on escape, and ends with clear on escaping 3', () => {
        const state = createState();
        const escape = () => {
            state.player.y = BLOCK_BOTTOM + PLAYER_H / 2 + 1;
            state.player.onGround = false;
            return step(state, IDLE, FIXED_STEP, rng);
        };
        expect(escape()).toContain('stageClear');
        expect([state.stage, state.result, state.escapes]).toEqual([2, null, 1]);
        expect(state.blocks).toEqual(stageBlocks(2));
        expect(state.player).toEqual({ x: 270, y: stageTop(2) - PLAYER_H / 2, vy: 0, onGround: true, jumping: false });
        expect(state.paddleX).toBe(270);
        expect(state.balls.every((b) => b.wait > 0)).toBe(true);
        expect(escape()).toContain('stageClear');
        expect([state.stage, state.result, state.escapes]).toEqual([3, null, 2]);
        expect(state.blocks).toEqual(stageBlocks(3));
        expect(escape()).not.toContain('stageClear');
        expect([state.stage, state.result, state.escapes]).toEqual([3, 'clear', 3]);
    });

    it('keeps time and score across stages, also on a miss', () => {
        const state = createState();
        Object.assign(state, { steps: 240, stepOvers: 2, stomps: 3, time: 30, stageTime: 30 });
        const before = score(state);
        state.player.y = BLOCK_BOTTOM + PLAYER_H / 2 + 1;
        state.player.onGround = false;
        step(state, IDLE, FIXED_STEP, rng);
        expect(state.stage).toBe(2);
        expect(state.steps).toBe(241);
        expect(state.time).toBeCloseTo(30 + FIXED_STEP);
        expect(score(state)).toEqual({
            survival: before.survival,
            stepOver: before.stepOver,
            stomp: before.stomp,
            escape: 1000,
            total: before.total + 1000,
        });
        state.result = 'hit';
        expect(score(state).escape).toBe(1000);
        expect(score(state).total).toBe(before.total + 1000);
    });

    it('starts each stage from its own ball count and speed, whatever the time spent before', () => {
        const state = createState();
        Object.assign(state, { time: 100, stageTime: 100 });
        state.balls = Array.from({ length: 5 }, waitingBall);
        const escape = () => {
            state.player.y = BLOCK_BOTTOM + PLAYER_H / 2 + 1;
            state.player.onGround = false;
            step(state, IDLE, FIXED_STEP, rng);
        };
        escape();
        expect(state.stage).toBe(2);
        expect(state.stageTime).toBe(0);
        expect(state.balls).toHaveLength(2);
        expect(state.balls.every((b) => b.wait > 0)).toBe(true);
        expect(ballSpeed(state.stage, state.stageTime)).toBe(270);
        expect(ballCount(state.stage, state.stageTime)).toBe(2);
        Object.assign(state, { stageTime: 100, time: 200 });
        state.balls = Array.from({ length: 5 }, waitingBall);
        escape();
        expect(state.stage).toBe(3);
        expect(state.stageTime).toBe(0);
        expect(state.balls).toHaveLength(2);
        expect(ballSpeed(state.stage, state.stageTime)).toBe(300);
        expect(ballCount(state.stage, state.stageTime)).toBe(2);
    });

    it('starts a retry from stage 1 with no points', () => {
        const lost = createState();
        Object.assign(lost, { stage: 2, escapes: 1, steps: 600, stepOvers: 2, stomps: 3, result: 'hit' });
        expect(score(lost).total).toBeGreaterThan(0);
        const retry = createState();
        expect([retry.stage, retry.escapes, retry.result, score(retry).total]).toEqual([1, 0, null, 0]);
        expect(retry.blocks).toEqual(stageBlocks(1));
        expect(retry.steps).toBe(0);
    });

    it('lets the player escape every stage by stomping through its platform', () => {
        const state = createState();
        const holdBall = () => ({ ...waitingBall(), wait: 1e9 });
        let guard = 0;
        while (!state.result && guard++ < 5000) {
            if (!state.player.onGround) {
                step(state, IDLE, FIXED_STEP, rng);
                state.balls = [holdBall()];
                continue;
            }
            // Two stomps cover the two columns the player at x = 270 stands on.
            for (let i = 0; i < 2; i++) {
                const p = state.player;
                Object.assign(p, { onGround: false, jumping: true, vy: 100 });
                const stomped = ball({ x: p.x, y: p.y + PLAYER_H / 2 + 2, vy: -80 });
                state.balls = [stomped];
                resolveContacts(state, []);
                expect(stomped.vy).toBeGreaterThan(0);
                moveBall(stomped, state, FIXED_STEP, rng);
                state.balls = [holdBall()];
            }
        }
        expect(guard).toBeLessThan(5000);
        expect([state.stage, state.result, state.escapes]).toEqual([STAGE_COUNT, 'clear', STAGE_COUNT]);
    });
});

describe('score', () => {
    it('counts whole seconds only', () => {
        const state = createState();
        state.steps = 119;
        expect(score(state).survival).toBe(0);
        state.steps = 120;
        expect(score(state).survival).toBe(10);
    });

    it('adds step-overs and stomps, and escape points for each stage cleared', () => {
        const state = createState();
        Object.assign(state, { steps: 45 * 120, stepOvers: 3, stomps: 4, escapes: 1, result: 'hit' });
        expect(score(state)).toEqual({ survival: 450, stepOver: 300, stomp: 200, escape: 1000, total: 1950 });
        Object.assign(state, { escapes: 3, result: 'clear' });
        expect(score(state)).toMatchObject({ escape: 3000, total: 3950 });
    });
});
