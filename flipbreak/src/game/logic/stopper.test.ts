// The stopper block and pin (docs/spec/stopper.md). Expected values are worked out by hand from the spec:
// STOPPER (165, 600) r 6, BALL_R 7, STOPPER_KICK 500, STOPPER_TIME 8 s, PHYSICS_DT 1/240 s.
import { describe, expect, it } from 'vitest';
import {
    BALL_R,
    FLIPPER_R,
    H,
    LANE_BALL_X,
    LANE_FLOOR_Y,
    MAX_SPEED,
    SCORE_BLOCK,
    STAGE_COUNT,
    STALL_SPEED,
    STOPPER_KICK,
    STOPPER_R,
    STOPPER_TIME,
    STOPPER_X,
    STOPPER_Y,
} from '../params';
import {
    ballSpeed,
    collideStopper,
    flipperTip,
    launchSpeed,
    makeBall,
    makeFlippers,
    stepWorld,
    type Ball,
    type World,
} from './physics';
import { GameSession, type FrameInput } from './session';
import { loadBlocks, loadBumpers, loadSlings } from './stages';

const idle: FrameInput = { left: false, right: false, charge: false };
const DT = 1 / 240;
const FRAME_MS = 50; // 12 physics steps a frame
const STAGES_1_TO_N = Array.from({ length: STAGE_COUNT }, (_, i) => i + 1);
const ball = (x: number, y: number, vx = 0, vy = 0): Ball => ({ x, y, vx, vy });

/** An empty table (one far-away block, so it is never "cleared") with the given ball and the stopper out or not. */
const table = (b: Ball, stopper: boolean): World => ({
    ball: b,
    extras: [],
    flippers: makeFlippers(),
    bumpers: [],
    slings: [],
    blocks: [{ col: 0, row: 0, alive: true }],
    stopper,
});

describe('the stopper block in the stage definitions', () => {
    const STOPPERS: Array<[number, number]> = [
        [2, 4],
        [3, 7],
        [4, 3],
        [3, 3],
        [4, 4],
        [3, 4],
        [4, 3],
        [4, 3],
        [2, 5],
        [4, 4],
    ];

    it.each(STAGES_1_TO_N)('puts exactly one stopper block in stage %i at the spec position', (stage) => {
        const found = loadBlocks(stage).filter((b) => b.stopper);
        expect(found.map((b) => [b.row, b.col])).toEqual([STOPPERS[stage - 1]]);
        expect(found[0].special).toBeUndefined();
        expect(found[0].hard).toBeUndefined();
    });

    it('keeps the block count per stage the same', () => {
        expect(STAGES_1_TO_N.map((s) => loadBlocks(s).length)).toEqual([24, 16, 26, 20, 34, 24, 26, 22, 16, 30]);
    });
});

describe('the special blocks are not broken by chance at the launch', () => {
    /** The share (%) of 201 launches, with no flipper input, that break each block before the ball comes down. */
    function launchRates(stage: number): number[] {
        const hits = loadBlocks(stage).map(() => 0);
        for (let i = 0; i <= 200; i++) {
            const w: World = {
                ball: makeBall(),
                extras: [],
                flippers: makeFlippers(),
                bumpers: loadBumpers(stage),
                slings: loadSlings(stage),
                blocks: loadBlocks(stage).map((b) => ({ ...b, special: false, stopper: false })),
            };
            w.ball.vy = -launchSpeed(0.75 + (0.25 * i) / 200);
            for (let step = 0; step < 240 * 30; step++) {
                const b = w.ball;
                if (b.y > 530 && b.x > 80 && b.x < 250) break;
                if (stepWorld(w, false, false, DT, { block: (k) => hits[k]++, bumper: () => {} }).drained) break;
            }
        }
        return hits.map((n) => (100 * n) / 201);
    }

    it.each(STAGES_1_TO_N)('stage %i: every special block breaks in at most 20 %% of the launches', (stage) => {
        const rates = launchRates(stage);
        expect(rates.reduce((a, b) => a + b, 0)).toBeGreaterThan(0); // the launches do reach the blocks
        loadBlocks(stage).forEach((b, i) => {
            if (b.special || b.stopper) expect(rates[i], `row ${b.row} col ${b.col}`).toBeLessThanOrEqual(20);
        });
    });
});

describe('the stopper pin', () => {
    it('pushes a ball falling on it out to 13 px and sends it up at STOPPER_KICK', () => {
        const b = ball(165, 588, 0, 100);
        expect(collideStopper(b)).toBe(true);
        expect(b).toEqual({ x: 165, y: 587, vx: 0, vy: -STOPPER_KICK });
    });

    it('keeps the speed of a ball faster than the kick', () => {
        const b = ball(165, 588, 0, 800);
        collideStopper(b);
        expect(b.vy).toBeCloseTo(-800, 9);
    });

    it('keeps the speed along the surface, and leaves a ball that is moving away alone', () => {
        const falling = ball(165, 588, 70, 100);
        collideStopper(falling);
        expect(falling.vx).toBeCloseTo(70, 9);
        const leaving = ball(165, 588, 30, -40);
        collideStopper(leaving);
        expect([leaving.vx, leaving.vy]).toEqual([30, -40]);
        expect(leaving.y).toBe(587);
    });

    it('does not touch a ball exactly 13 px away', () => {
        const b = ball(165, STOPPER_Y - BALL_R - STOPPER_R, 0, 100);
        expect(collideStopper(b)).toBe(false);
        expect(b.vy).toBe(100);
    });

    it('pushes a ball at its centre straight up', () => {
        const b = ball(STOPPER_X, STOPPER_Y, 0, 0.1);
        collideStopper(b);
        expect([b.x, b.y]).toEqual([STOPPER_X, STOPPER_Y - 13]);
        expect(b.vy).toBe(-STOPPER_KICK);
    });

    it('lets the same ball drain when it is not out', () => {
        const w = table(ball(165, 560), false);
        let drained = false;
        for (let i = 0; i < 240 * 5 && !drained; i++) drained = stepWorld(w, false, false, DT).drained;
        expect(drained).toBe(true);
    });

    it('is applied after the flippers: a ball touching both ends up outside the pin', () => {
        const w = table(ball(155, 593.5), true);
        stepWorld(w, false, false, DT);
        expect(Math.hypot(w.ball.x - STOPPER_X, w.ball.y - STOPPER_Y)).toBeCloseTo(BALL_R + STOPPER_R, 9);
    });

    it('leaves less than a ball of room between the resting flipper tips and the pin', () => {
        for (const f of makeFlippers()) {
            const [tx, ty] = flipperTip(f);
            const d = Math.hypot(tx - STOPPER_X, ty - STOPPER_Y);
            expect(d).toBeCloseTo(22.72, 2);
            expect(d - FLIPPER_R - STOPPER_R).toBeLessThan(2 * BALL_R);
        }
    });

    it('with the flippers down, no ball drains in 8 s and none stays still for 1 s', () => {
        const bad: string[] = [];
        let runs = 0;
        for (let x = 60; x <= 270; x += 5) {
            for (const y of [400, 460, 520]) {
                for (const vx of [-200, -60, 0, 60, 200]) {
                    for (const vy of [0, 300]) {
                        runs++;
                        const w = table(ball(x, y, vx, vy), true);
                        let still = 0;
                        for (let i = 0; i < 240 * 8; i++) {
                            const drained = stepWorld(w, false, false, DT).drained;
                            still = ballSpeed(w.ball) < STALL_SPEED ? still + 1 : 0;
                            if (drained || still >= 240) {
                                bad.push(`${x},${y},${vx},${vy} ${drained ? 'drained' : 'stuck'}`);
                                break;
                            }
                        }
                    }
                }
            }
        }
        expect(runs).toBe(1290);
        expect(bad).toEqual([]);
    }, 60000);

    it('with the flippers down, no fast ball aimed at the gaps beside the pin gets through', () => {
        const bad: string[] = [];
        let runs = 0;
        // Both gaps (between a resting tip and the pin), from several angles, up to MAX_SPEED.
        for (const gx of [152, 154, 156, 158, 172, 174, 176, 178]) {
            for (let deg = -50; deg <= 50; deg += 5) {
                for (const speed of [500, 700, 900, MAX_SPEED]) {
                    runs++;
                    const dx = Math.sin((deg * Math.PI) / 180);
                    const dy = Math.cos((deg * Math.PI) / 180);
                    const w = table(ball(gx - dx * 60, 593 - dy * 60, dx * speed, dy * speed), true);
                    for (let i = 0; i < 240 * 8; i++) {
                        if (stepWorld(w, false, false, DT).drained) {
                            bad.push(`${gx},${deg},${speed}`);
                            break;
                        }
                    }
                }
            }
        }
        expect(runs).toBe(672);
        expect(bad).toEqual([]);
    }, 60000);
});

/** Keep only the listed blocks alive and put the ball just under `index`, going up. */
function aimAtBlock(s: GameSession, index: number, keep: number[] = [index]): void {
    s.world.blocks.forEach((b, i) => (b.alive = keep.includes(i)));
    const b = s.world.blocks[index];
    const x = 21 + b.col * 36 + 18;
    const y = 60 + b.row * 18 + 17 + BALL_R - 0.1;
    Object.assign(s.world.ball, { x, y, vx: 0, vy: -300 });
}

/** Put the (first) ball safely in the lane, still and ready. */
function parkInLane(s: GameSession): void {
    Object.assign(s.world.ball, { x: LANE_BALL_X, y: LANE_FLOOR_Y - BALL_R, vx: 0, vy: 0 });
}

/** Run `n` frames of FRAME_MS with the ball parked in the lane before each frame. */
function runParked(s: GameSession, n: number): void {
    for (let i = 0; i < n; i++) {
        parkInLane(s);
        s.frame(idle, FRAME_MS);
    }
}

const stopperIndex = (s: GameSession): number => s.world.blocks.findIndex((b) => b.stopper);

/** Break the stopper block (keeping one other block so the stage is not cleared) and park the ball again. */
function breakStopper(s: GameSession): number {
    const index = stopperIndex(s);
    aimAtBlock(s, index, [index, 0]);
    s.frame(idle, 5); // one physics step
    parkInLane(s);
    return index;
}

describe('the stopper in a game session', () => {
    it('puts the pin out for 8 s when the stopper block breaks, scoring like an ordinary block', () => {
        const s = new GameSession();
        const index = stopperIndex(s);
        expect(s.world.stopper).toBeFalsy();
        aimAtBlock(s, index, [index, 0]);
        const ev = s.frame(idle, 5);
        expect(ev.brokenBlocks).toEqual([index]);
        expect([...ev.blockPoints]).toEqual([SCORE_BLOCK]);
        expect([...ev.blockChain]).toEqual([1]);
        expect(s.score).toBe(SCORE_BLOCK);
        expect(s.world.stopper).toBe(true);
        expect(s.stopperTimer).toBeCloseTo(STOPPER_TIME, 9);
    });

    it('takes the pin away after 8 s (1920 physics steps), not before', () => {
        const s = new GameSession();
        breakStopper(s);
        runParked(s, 159); // 1908 steps = 7.95 s
        expect(s.world.stopper).toBe(true);
        runParked(s, 1);
        expect(s.world.stopper).toBe(false);
        expect(s.stopperTimer).toBe(0);
    });

    it('goes back to 8 s when another stopper block breaks while it is out', () => {
        const s = new GameSession();
        const first = breakStopper(s);
        runParked(s, 80); // 4 s used
        expect(s.stopperTimer).toBeCloseTo(4, 6);
        s.world.blocks[1].stopper = true;
        aimAtBlock(s, 1, [first, 0, 1]);
        s.world.blocks[first].alive = false;
        s.frame(idle, 5);
        parkInLane(s);
        expect(s.stopperTimer).toBeCloseTo(STOPPER_TIME, 9);
    });

    it('bounces the ball in play without changing the score or the chain', () => {
        const s = new GameSession();
        breakStopper(s);
        Object.assign(s.world.ball, { x: 165, y: 588, vx: 0, vy: 100, chain: 3, bumperHits: 2 });
        const ev = s.frame(idle, 5);
        expect(s.world.ball.chain).toBe(3);
        expect(s.world.ball.bumperHits).toBe(2);
        expect(s.world.ball.vy).toBeLessThan(0);
        expect(s.score).toBe(SCORE_BLOCK);
        expect(ev.blockPoints).toHaveLength(0);
    });

    it('stays out while a special block adds a ball, and bounces the added balls too', () => {
        const s = new GameSession();
        breakStopper(s);
        const special = s.world.blocks.findIndex((b) => b.special);
        aimAtBlock(s, special, [special, 0]);
        s.frame(idle, 5);
        expect(s.world.extras).toHaveLength(1);
        expect(s.world.stopper).toBe(true);
        Object.assign(s.world.ball, { x: 165, y: 400, vx: 0, vy: 0 });
        Object.assign(s.world.extras[0], { x: 165, y: 588, vx: 0, vy: 100 });
        s.frame(idle, 5);
        expect(s.world.extras[0].vy).toBeLessThan(0);
    });

    it('does not put the pin out when the stopper block is the last one of the stage', () => {
        const s = new GameSession();
        const index = stopperIndex(s);
        aimAtBlock(s, index);
        s.frame(idle, 5);
        expect(s.phase).toBe('stageClear');
        expect(s.world.stopper).toBeFalsy();
        expect(s.stopperTimer).toBe(0);
    });

    it('takes the pin away when a life is lost', () => {
        const s = new GameSession();
        breakStopper(s);
        s.world.ball.y = H + 100;
        s.frame(idle, FRAME_MS);
        expect(s.lives).toBe(2);
        expect(s.world.stopper).toBe(false);
        expect(s.stopperTimer).toBe(0);
    });

    it('takes the pin away when the last life is lost', () => {
        const s = new GameSession();
        s.lives = 1;
        breakStopper(s);
        s.world.ball.y = H + 100;
        s.frame(idle, FRAME_MS);
        expect(s.phase).toBe('ending');
        expect(s.world.stopper).toBe(false);
        expect(s.stopperTimer).toBe(0);
    });

    it('keeps the pin out when a stalled ball is rescued to the lane', () => {
        const s = new GameSession();
        breakStopper(s);
        let frames = 0;
        do {
            Object.assign(s.world.ball, { x: 165, y: 400, vx: 0, vy: 0 });
            s.frame(idle, 1000 / 1024); // short frames: the ball stays below STALL_SPEED
        } while (++frames < 6000 && s.world.ball.x !== LANE_BALL_X);
        expect(s.world.ball.x).toBe(LANE_BALL_X);
        expect(s.world.stopper).toBe(true);
        expect(s.stopperTimer).toBeGreaterThan(0);
    });

    it('keeps the pin out when one of several balls parks in the lane and is removed', () => {
        const s = new GameSession();
        breakStopper(s);
        s.world.extras.push(ball(LANE_BALL_X, LANE_FLOOR_Y - BALL_R));
        Object.assign(s.world.ball, { x: 165, y: 400, vx: 0, vy: 0 });
        s.frame(idle, 5);
        expect(s.world.extras).toHaveLength(0);
        expect(s.world.stopper).toBe(true);
    });

    it('does not count the stopper down while the stage is cleared', () => {
        const s = new GameSession();
        breakStopper(s);
        aimAtBlock(s, 23);
        s.frame(idle, 5);
        expect(s.phase).toBe('stageClear');
        const left = s.stopperTimer;
        expect(left).toBeGreaterThan(0);
        s.frame(idle, FRAME_MS);
        expect(s.stopperTimer).toBe(left);
    });

    it('takes the pin away when the next stage starts', () => {
        const s = new GameSession();
        breakStopper(s);
        aimAtBlock(s, 23);
        s.frame(idle, 5);
        expect(s.phase).toBe('stageClear');
        runParked(s, 22); // past CLEAR_PAUSE
        expect(s.stage).toBe(2);
        expect(s.world.stopper).toBeFalsy();
        expect(s.stopperTimer).toBe(0);
    });
});
