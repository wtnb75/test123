// The long-flipper block and its effect (docs/spec/long-flipper.md). Expected values are worked out by hand from
// the spec: FLIPPER_LEN 58, LONG_FLIPPER_SCALE 1.3, LONG_FLIPPER_TIME 8 s, PHYSICS_DT 1/240 s.
import { describe, expect, it } from 'vitest';
import {
    BALL_R,
    FLIPPER_E,
    FLIPPER_LEN,
    FLIPPER_R,
    FLIPPER_REST_DEG,
    H,
    LANE_BALL_X,
    LANE_FLOOR_Y,
    LONG_FLIPPER_SCALE,
    LONG_FLIPPER_TIME,
    SCORE_BLOCK,
    STAGE_COUNT,
} from '../params';
import {
    FLIPPER_LONG_LEN,
    FLIPPER_LONG_SHIFT,
    WALLS,
    ballOverlapsFlipper,
    collideSegment,
    flipperDir,
    flipperLength,
    flipperRoot,
    flipperTip,
    makeFlippers,
    stepWorld,
    type Ball,
    type Flipper,
    type World,
} from './physics';
import { GameSession, type FrameInput } from './session';
import { loadBlocks, loadSlings } from './stages';

const idle: FrameInput = { left: false, right: false, charge: false };
const DT = 1 / 240;
const FRAME_MS = 50; // 12 physics steps a frame
const DEG = Math.PI / 180;
const ball = (x: number, y: number, vx = 0, vy = 0): Ball => ({ x, y, vx, vy });

/** A table with no blocks or bumpers, stage 1's slings, both flippers long, and the given ball. */
const longWorld = (b: Ball): World => {
    const flippers = makeFlippers();
    for (const f of flippers) f.long = true;
    return { ball: b, extras: [], flippers, bumpers: [], slings: loadSlings(1), blocks: [] };
};

describe('the long-flipper block in the stage definitions', () => {
    const LONGS: Array<[number, number]> = [
        [0, 3],
        [0, 2],
        [0, 3],
        [0, 4],
        [0, 4],
        [0, 2],
        [0, 3],
        [0, 2],
        [1, 2],
        [0, 5],
    ];

    it.each(Array.from({ length: STAGE_COUNT }, (_, i) => i + 1))(
        'puts exactly one long-flipper block in stage %i at the spec position',
        (stage) => {
            const found = loadBlocks(stage)
                .filter((b) => b.long)
                .map((b) => [b.row, b.col]);
            expect(found).toEqual([LONGS[stage - 1]]);
        },
    );

    it('keeps the block count per stage the same (the long block replaces an ordinary one)', () => {
        const counts = Array.from({ length: STAGE_COUNT }, (_, i) => loadBlocks(i + 1).length);
        expect(counts).toEqual([24, 16, 26, 20, 34, 24, 26, 22, 16, 30]);
    });

    it('marks no long block as special or hard', () => {
        for (let stage = 1; stage <= STAGE_COUNT; stage++) {
            for (const b of loadBlocks(stage).filter((x) => x.long)) {
                expect(b.special).toBeUndefined();
                expect(b.hard).toBeUndefined();
            }
        }
    });
});

describe('the long flipper geometry', () => {
    it('is 1.3 times as long: FLIPPER_LONG_LEN = 58 * 1.3 = 75.4, extending 17.4 behind the pivot', () => {
        expect(LONG_FLIPPER_SCALE).toBe(1.3);
        expect(FLIPPER_LONG_LEN).toBeCloseTo(75.4, 9);
        expect(FLIPPER_LONG_SHIFT).toBeCloseTo(17.4, 9);
        const [l] = makeFlippers();
        expect(flipperLength(l)).toBe(FLIPPER_LEN);
        l.long = true;
        expect(flipperLength(l)).toBeCloseTo(FLIPPER_LEN * 1.3, 9);
    });

    it('keeps the resting tips where they were: a 23.58 px gap between the flipper bodies, more than one ball', () => {
        const short = makeFlippers();
        const long = makeFlippers();
        for (const f of long) f.long = true;
        const [slx, sly] = flipperTip(short[0]);
        const [srx, sry] = flipperTip(short[1]);
        const [llx, lly] = flipperTip(long[0]);
        const [lrx, lry] = flipperTip(long[1]);
        expect([llx, lly]).toEqual([expect.closeTo(slx, 9), expect.closeTo(sly, 9)]);
        expect([lrx, lry]).toEqual([expect.closeTo(srx, 9), expect.closeTo(sry, 9)]);
        expect(slx).toBeCloseTo(146.21, 2);
        expect(srx).toBeCloseTo(183.79, 2);
        expect(srx - slx - 2 * FLIPPER_R).toBeCloseTo(23.58, 2);
        expect(srx - slx - 2 * FLIPPER_R).toBeGreaterThan(2 * BALL_R);
    });

    it('extends the capsule behind the pivot by 17.4 along the flipper direction', () => {
        const [l] = makeFlippers();
        l.long = true;
        const [rx, ry] = flipperRoot(l);
        const a = FLIPPER_REST_DEG * DEG;
        expect(rx).toBeCloseTo(95 - Math.cos(a) * 17.4, 6);
        expect(ry).toBeCloseTo(560 - Math.sin(a) * 17.4, 6);
        const [tx, ty] = flipperTip(l);
        expect(Math.hypot(tx - rx, ty - ry)).toBeCloseTo(FLIPPER_LONG_LEN, 9);
    });

    it('keeps the long flipper flush with the slant guides (the root top lies on the slant line)', () => {
        const leftSlant = WALLS[6];
        const rightSlant = WALLS[7];
        const fl = makeFlippers()[0];
        fl.long = true;
        const [lrx, lry] = flipperRoot(fl);
        const a = FLIPPER_REST_DEG * DEG;
        // Upward normal of the resting left flipper.
        const nx = Math.sin(a);
        const ny = -Math.cos(a);
        const topX = lrx + nx * FLIPPER_R;
        const topY = lry + ny * FLIPPER_R;
        const lineY = (x: number) => leftSlant[1] + ((leftSlant[3] - leftSlant[1]) * x) / leftSlant[2];
        expect(topY).toBeCloseTo(lineY(topX), 3);

        const fr = makeFlippers()[1];
        fr.long = true;
        const [rrx, rry] = flipperRoot(fr);
        const topRX = rrx - nx * FLIPPER_R;
        const topRY = rry + ny * FLIPPER_R;
        const rightLineY = (x: number) =>
            rightSlant[1] + ((rightSlant[3] - rightSlant[1]) * (x - rightSlant[0])) / (rightSlant[2] - rightSlant[0]);
        expect(topRY).toBeCloseTo(rightLineY(topRX), 3);
    });
});

describe('the long flipper in physics', () => {
    const starts: Array<[number, number, number]> = [
        [30, 480, 0],
        [60, 470, 30],
        [300, 480, 0],
        [270, 470, -30],
        [150, 300, 0],
        [180, 300, 0],
    ];

    it.each(starts)('a slow ball dropped at (%d, %d) with vx %d rolls over the long slant join and drains within 15 s', (x, y, vx) => {
        const w = longWorld(ball(x, y, vx, 0));
        let drainedAt = -1;
        for (let i = 0; i < 240 * 15; i++) {
            if (stepWorld(w, false, false, DT).drained) {
                drainedAt = i;
                break;
            }
        }
        expect(drainedAt).toBeGreaterThanOrEqual(0);
    });

    it('lets a ball fall through the gap between the two long flippers and drain', () => {
        const w = longWorld(ball(165, 560));
        let drainedAt = -1;
        for (let i = 0; i < 240 * 15; i++) {
            if (stepWorld(w, false, false, DT).drained) {
                drainedAt = i;
                break;
            }
        }
        expect(drainedAt).toBeGreaterThanOrEqual(0);
    });

    it('kicks a ball at the same distance from the pivot the same way as the short flipper (surface speed uses the pivot distance)', () => {
        const a = -10 * DEG;
        const makeF = (long: boolean): Flipper => {
            const f: Flipper = { px: 95, py: 560, s: 1, a, omega: -18 };
            if (long) f.long = true;
            return f;
        };
        const contactBall = (): Ball => {
            const cx = 95 + Math.cos(a) * 29;
            const cy = 560 + Math.sin(a) * 29;
            const d = FLIPPER_R + BALL_R - 0.001;
            return ball(cx + Math.sin(a) * d, cy - Math.cos(a) * d);
        };
        const kick = (f: Flipper): Ball => {
            const [rx, ry] = flipperRoot(f);
            const [dx, dy] = flipperDir(f);
            const len = flipperLength(f);
            const b = contactBall();
            collideSegment(b, rx, ry, rx + dx * len, ry + dy * len, FLIPPER_R, FLIPPER_E, f);
            return b;
        };
        const short = kick(makeF(false));
        const long = kick(makeF(true));
        expect(long.vx).toBeCloseTo(short.vx, 9);
        expect(long.vy).toBeCloseTo(short.vy, 9);
        expect(long.vx).toBeCloseTo(-122.37, 0);
        expect(long.vy).toBeCloseTo(-693.99, 0);
    });

    it('collides with the extra tail behind the pivot while long, but not when short', () => {
        // A ball where the tail lies while resting: just below the tail's top surface near the root.
        const a = FLIPPER_REST_DEG * DEG;
        const [l] = makeFlippers();
        l.long = true;
        const [rx, ry] = flipperRoot(l);
        // Point a little below the tail's top (the ball overlapping the capsule from above).
        const d = 4; // along the tail from the root
        const cx = rx + Math.cos(a) * d;
        const cy = ry + Math.sin(a) * d;
        const nx = Math.sin(a);
        const ny = -Math.cos(a);
        const b = ball(cx + nx * (BALL_R + FLIPPER_R - 0.1), cy + ny * (BALL_R + FLIPPER_R - 0.1), 0, 0);
        const beforeY = b.y;
        expect(ballOverlapsFlipper(b, l, true)).toBe(true);
        expect(ballOverlapsFlipper(b, l, false)).toBe(false);
        const w: World = { ball: b, extras: [], flippers: [l, makeFlippers()[1]], bumpers: [], slings: [], blocks: [] };
        stepWorld(w, false, true, DT);
        // It was pushed out of the long capsule from above (despite gravity pulling it a hair down).
        expect(b.y).toBeLessThan(beforeY);
        expect(b.y).toBeCloseTo(cy + ny * (BALL_R + FLIPPER_R), 1);
    });
});

/** Keep only the listed blocks alive (so the ball breaks just the target) and put the ball under `index`. */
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
function runParked(s: GameSession, n: number, ms = FRAME_MS): void {
    for (let i = 0; i < n; i++) {
        parkInLane(s);
        s.frame(idle, ms);
    }
}

/** Break the long block of stage 1 (row 0, column 3, index 3) and park the ball again. */
function breakLong(s: GameSession): number {
    const index = s.world.blocks.findIndex((b) => b.long);
    const keep = [index, 23]; // keep the bottom-right ordinary block alive so the stage is not cleared
    aimAtBlock(s, index, keep);
    s.frame(idle, 5); // one physics step: breaks the block and starts the effect
    parkInLane(s);
    return index;
}

describe('the long-flipper effect in a game session', () => {
    const LONG_INDEX_STAGE1 = 3;

    it('makes both flippers 1.3 times as long for 8 s when the long block breaks', () => {
        const s = new GameSession();
        expect(s.world.flippers[0].long).toBeUndefined();
        const index = breakLong(s);
        expect(index).toBe(LONG_INDEX_STAGE1);
        expect(s.world.flippers[0].long).toBe(true);
        expect(s.world.flippers[1].long).toBe(true);
        expect(flipperLength(s.world.flippers[0])).toBeCloseTo(75.4, 9);
        expect(s.longTimer).toBeCloseTo(LONG_FLIPPER_TIME, 9);
    });

    it('returns to the normal length after 8 s (1920 physics steps), not before', () => {
        const s = new GameSession();
        breakLong(s);
        // 159 frames of 50 ms = 1908 steps = 7.95 s: still long.
        runParked(s, 159);
        expect(s.world.flippers[0].long).toBe(true);
        expect(s.longTimer).toBeGreaterThan(0);
        // 160 frames = 1920 steps = 8.0 s: back to normal.
        runParked(s, 1);
        expect(s.world.flippers[0].long).toBe(false);
        expect(s.world.flippers[1].long).toBe(false);
        expect(s.longTimer).toBe(0);
        expect(flipperLength(s.world.flippers[0])).toBe(FLIPPER_LEN);
    });

    it('scores and reflects the long block like an ordinary block (+100, chain 1, ball bounced back down)', () => {
        const s = new GameSession();
        const index = s.world.blocks.findIndex((b) => b.long);
        aimAtBlock(s, index, [index, 23]);
        const ev = s.frame(idle, 5);
        expect(ev.brokenBlocks).toEqual([index]);
        expect([...ev.blockPoints]).toEqual([SCORE_BLOCK]);
        expect([...ev.blockChain]).toEqual([1]);
        expect(s.score).toBe(SCORE_BLOCK);
        expect(s.world.ball.vy).toBeGreaterThan(0);
        expect(s.world.flippers[0].long).toBe(true);
    });

    it('does not make the flippers long when the long block is the last block of the stage', () => {
        const s = new GameSession();
        const index = s.world.blocks.findIndex((b) => b.long);
        aimAtBlock(s, index);
        const ev = s.frame(idle, 5);
        expect(ev.brokenBlocks).toEqual([index]);
        expect(s.phase).toBe('stageClear');
        expect(s.message).toBe('STAGE 1 CLEAR');
        expect(s.world.flippers[0].long).toBeUndefined();
        expect(s.longTimer).toBe(0);
    });

    it('resets the remaining time to 8 s when another long block breaks during the effect (it does not stack)', () => {
        const s = new GameSession();
        const first = breakLong(s);
        runParked(s, 80); // 4 s used: 4 s left
        expect(s.longTimer).toBeCloseTo(4, 6);
        // A second long block (not in the real stages, which have one each) breaks at t = 4 s.
        s.world.blocks[0].alive = true;
        s.world.blocks[0].long = true;
        delete s.world.blocks[0].special;
        aimAtBlock(s, 0, [first, 0]);
        s.frame(idle, 5);
        parkInLane(s);
        expect(s.longTimer).toBeCloseTo(LONG_FLIPPER_TIME, 9);
        // 4 s after the first break, still long (the timer was reset, not doubled).
        runParked(s, 79);
        expect(s.world.flippers[0].long).toBe(true);
        // 7.95 s after the second break: still long; at 8.0 s: short.
        runParked(s, 80);
        expect(s.world.flippers[0].long).toBe(true);
        runParked(s, 1);
        expect(s.world.flippers[0].long).toBe(false);
    });

    it('keeps the long flipper while a ball touches it at 8 s, and retracts on the step after it leaves', () => {
        const s = new GameSession();
        breakLong(s);
        // Leave the ball parked in the lane until just before the 8 s mark.
        runParked(s, 159);
        expect(s.world.flippers[0].long).toBe(true);
        // Put the ball resting on the long flipper's tail region (touching the long capsule).
        const f = s.world.flippers[0];
        const [rx, ry] = flipperRoot(f);
        const a = FLIPPER_REST_DEG * DEG;
        const nx = Math.sin(a);
        const ny = -Math.cos(a);
        const cx = rx + Math.cos(a) * 6;
        const cy = ry + Math.sin(a) * 6;
        Object.assign(s.world.ball, {
            x: cx + nx * (BALL_R + FLIPPER_R),
            y: cy + ny * (BALL_R + FLIPPER_R),
            vx: 0,
            vy: 0,
        });
        s.frame(idle, FRAME_MS); // crosses the 8 s mark while touching
        expect(s.world.flippers[0].long).toBe(true);
        expect(s.longTimer).toBe(0);
        // Keep it touching on the flipper: still long.
        s.frame(idle, FRAME_MS);
        expect(s.world.flippers[0].long).toBe(true);
        // Move the ball away: the next step retracts the flippers, and the ball is not inside them.
        Object.assign(s.world.ball, { x: 165, y: 300, vx: 0, vy: 0 });
        s.frame(idle, 1000 / 240);
        expect(s.world.flippers[0].long).toBe(false);
        expect(s.world.flippers[1].long).toBe(false);
        expect(ballOverlapsFlipper(s.world.ball, s.world.flippers[0], true)).toBe(false);
        expect(ballOverlapsFlipper(s.world.ball, s.world.flippers[0], false)).toBe(false);
    });

    it('does not retract onto a ball sitting where the restored flipper would be', () => {
        const s = new GameSession();
        breakLong(s);
        runParked(s, 159);
        // A ball touching the short flipper shape also touches the long one (the short capsule is inside the long).
        const f = s.world.flippers[0];
        const a = FLIPPER_REST_DEG * DEG;
        const d = 20;
        const nx = Math.sin(a);
        const ny = -Math.cos(a);
        Object.assign(s.world.ball, {
            x: 95 + Math.cos(a) * d + nx * (BALL_R + FLIPPER_R),
            y: 560 + Math.sin(a) * d + ny * (BALL_R + FLIPPER_R),
            vx: 0,
            vy: 0,
        });
        expect(ballOverlapsFlipper(s.world.ball, f, false)).toBe(true);
        s.frame(idle, FRAME_MS);
        expect(s.world.flippers[0].long).toBe(true);
        expect(ballOverlapsFlipper(s.world.ball, f, true)).toBe(true);
    });

    it('works with several balls and alongside the multiball special block', () => {
        const s = new GameSession();
        // Break the top-left special block too: the added ball stays, and the long effect still works.
        const longIndex = breakLong(s);
        expect(s.world.extras).toHaveLength(0);
        // Break the special block (index 0) while the effect is running, with the main ball under it.
        s.world.blocks[0].alive = true;
        const extra = ball(165, 300, 0, 0);
        s.world.extras.push(extra);
        aimAtBlock(s, 0, [longIndex, 0, 23]);
        s.frame(idle, 5); // one step: breaks the special block and adds a ball
        expect(s.world.extras).toHaveLength(2); // the other extra + the added ball
        expect(s.world.flippers[0].long).toBe(true);
        expect(s.longTimer).toBeGreaterThan(0);
        parkInLane(s);
    });

    it('restores the normal length when a life is lost', () => {
        const s = new GameSession();
        breakLong(s);
        expect(s.world.flippers[0].long).toBe(true);
        s.world.ball.y = H + 100;
        s.frame(idle, FRAME_MS);
        expect(s.lives).toBe(2);
        expect(s.world.flippers[0].long).toBe(false);
        expect(s.world.flippers[1].long).toBe(false);
        expect(s.longTimer).toBe(0);
        expect(flipperLength(s.world.flippers[0])).toBe(FLIPPER_LEN);
    });

    it('restores the normal length when the next stage starts', () => {
        const s = new GameSession();
        breakLong(s);
        // Clear the stage: leave just one ordinary block and break it.
        s.world.blocks.forEach((b, i) => (b.alive = i === 23));
        Object.assign(s.world.ball, { x: 21 + 7 * 36 + 18, y: 60 + 2 * 18 + 23.9, vx: 0, vy: -300 });
        s.frame(idle, 5);
        expect(s.phase).toBe('stageClear');
        // Wait through CLEAR_PAUSE (1 s = 20 frames of 50 ms) to stage 2.
        runParked(s, 22);
        expect(s.stage).toBe(2);
        expect(s.world.flippers[0].long).toBeUndefined();
        expect(flipperLength(s.world.flippers[0])).toBe(FLIPPER_LEN);
        expect(s.longTimer).toBe(0);
    });
});
