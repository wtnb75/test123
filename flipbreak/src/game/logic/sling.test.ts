// The slingshots above the flippers (docs/spec.md "台の幾何" / "ルール").
import { describe, expect, it } from 'vitest';
import {
    BALL_R,
    FIELD_W,
    PHYSICS_DT,
    SCORE_BLOCK,
    SLING_LEFT,
    SLING_MIN_OUT,
    SLING_SCORE,
    STAGE_COUNT,
} from '../params';
import {
    ballSpeed,
    collideSling,
    makeFlippers,
    SLINGS,
    stepWorld,
    WALLS,
    type Ball,
    type Sling,
    type World,
} from './physics';
import { GameSession } from './session';
import { loadBumpers } from './stages';

const ball = (x: number, y: number, vx = 0, vy = 0): Ball => ({ x, y, vx, vy });
const emptyWorld = (b: Ball): World => ({ ball: b, extras: [], flippers: makeFlippers(), bumpers: [], blocks: [] });

/** A ball just touching the inner face at fraction `t` from the top, with velocity (along the normal, along the face). */
const atFace = (s: Sling, t: number, vn: number, vt: number): Ball => {
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
    const tx = (s.bx - s.ax) / len;
    const ty = (s.by - s.ay) / len;
    const d = BALL_R - 0.01;
    return ball(
        s.ax + (s.bx - s.ax) * t + s.nx * d,
        s.ay + (s.by - s.ay) * t + s.ny * d,
        s.nx * vn + tx * vt,
        s.ny * vn + ty * vt,
    );
};

const SIDES: Array<[string, number, 1 | -1]> = [
    ['left', 0, 1],
    ['right', 1, -1],
];

/** Step an empty-handed table until the ball drains; returns the sling hits, or null when it never drained. */
const runUntilDrain = (w: World, seconds: number, left = false, right = false): number | null => {
    let hits = 0;
    for (let i = 0; i < 240 * seconds; i++) {
        const ev = stepWorld(w, left, right, PHYSICS_DT);
        hits += ev.slings;
        if (ev.drained) return hits;
    }
    return null;
};

describe('sling geometry', () => {
    it('mirrors the right sling from the left one about the middle of the table', () => {
        const [l, r] = SLINGS;
        expect([r.ax, r.bx, r.cx]).toEqual([FIELD_W - l.ax, FIELD_W - l.bx, FIELD_W - l.cx]);
        expect([r.ay, r.by, r.cy]).toEqual([l.ay, l.by, l.cy]);
        expect([l.ax, l.ay]).toEqual([SLING_LEFT.top.x, SLING_LEFT.top.y]);
    });

    it.each(SIDES)('faces the %s sling up and toward the middle of the table', (_name, i, s) => {
        expect(SLINGS[i].nx * s).toBeGreaterThan(0.5);
        expect(SLINGS[i].ny).toBeLessThan(0);
        expect(Math.hypot(SLINGS[i].nx, SLINGS[i].ny)).toBeCloseTo(1, 9);
    });

    it('leaves more than a ball of room between each sling and the slant, and the side wall', () => {
        const slant = WALLS[6];
        const slope = (slant[3] - slant[1]) / slant[2];
        const cos = 1 / Math.hypot(1, slope);
        for (const p of [SLING_LEFT.bottom, SLING_LEFT.inner]) {
            expect((slant[1] + slope * p.x - p.y) * cos).toBeGreaterThan(2 * BALL_R + 6);
        }
        expect(SLING_LEFT.top.x).toBeGreaterThan(2 * BALL_R + 6);
    });
});

describe.each(SIDES)('the %s sling kick', (_name, i, s) => {
    const sling = SLINGS[i];

    it.each([
        ['a ball barely moving into the face', -1, 0],
        ['a slow ball', -100, 0],
        ['a ball rolling down the face', -10, 300],
        ['a ball grazing it on the way up fast', -10, -900],
        ['a ball sliding down it fast', -10, 900],
    ])('sends %s toward the middle at SLING_MIN_OUT at least', (_case, vn, vt) => {
        const b = atFace(sling, 0.5, vn, vt);
        expect(collideSling(b, sling)).toBe(true);
        expect(ballSpeed(b)).toBeGreaterThanOrEqual(SLING_MIN_OUT - 1e-6);
        expect(b.vx * s).toBeGreaterThan(0);
        expect(b.vx * sling.nx + b.vy * sling.ny).toBeGreaterThanOrEqual(SLING_MIN_OUT - 1e-6);
    });

    it('keeps a fast ball fast (900 px/s straight into the face leaves at 900)', () => {
        const b = atFace(sling, 0.5, -900, 0);
        collideSling(b, sling);
        expect(ballSpeed(b)).toBeCloseTo(900, 6);
    });

    it('does not kick a ball that is already leaving the face', () => {
        const b = atFace(sling, 0.5, 50, 0);
        expect(collideSling(b, sling)).toBe(false);
        expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(50, 6);
    });

    /** The velocity along the face, from the top end toward the inner one. */
    const alongFace = (b: Ball): number =>
        (b.vx * (sling.bx - sling.ax) + b.vy * (sling.by - sling.ay)) /
        Math.hypot(sling.bx - sling.ax, sling.by - sling.ay);

    it.each([
        ['keeps the speed along the face, down it', -600, 200, 200],
        ['keeps the speed along the face, up it', -600, -200, -200],
        ['cuts the speed down the face to the normal one', -10, 900, SLING_MIN_OUT],
        ['cuts the speed up the face to the normal one', -10, -900, -SLING_MIN_OUT],
    ])('%s', (_case, vn, vt, expected) => {
        const b = atFace(sling, 0.5, vn, vt);
        collideSling(b, sling);
        expect(alongFace(b)).toBeCloseTo(expected, 6);
    });

    it.each([
        ['top', -0.001],
        ['inner', 1.001],
    ])('does not kick a ball touching the %s end of the face', (_end, t) => {
        const b = atFace(sling, t, -200, 0);
        const before = { ...b };
        expect(collideSling(b, sling)).toBe(false);
        expect(b).not.toEqual(before); // it did touch: the end is a plain wall
        expect(ballSpeed(b)).toBeLessThanOrEqual(200);
    });

    it('scores two balls hitting it in one frame twice, and lists it once', () => {
        const session = new GameSession();
        session.world.bumpers = [];
        session.world.ball = atFace(sling, 0.3, -200, 0);
        session.world.extras.push(atFace(sling, 0.7, -200, 0));
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(session.score).toBe(2 * SLING_SCORE);
        expect(ev.hitSlings).toEqual([i]);
    });

    it('is a plain wall on the outer side: a ball from the side wall bounces back without a kick', () => {
        const b = ball(sling.ax - s * (BALL_R - 1), (sling.ay + sling.cy) / 2, s * 100, 0);
        expect(collideSling(b, sling)).toBe(false);
        expect(b.vx * s).toBeLessThan(0);
        expect(ballSpeed(b)).toBeLessThan(100);
    });

    it('is a plain wall underneath: a rising ball is turned down without a kick', () => {
        const x = (sling.cx + sling.bx) / 2;
        const y = (sling.cy + sling.by) / 2 + BALL_R - 1;
        const b = ball(x, y, 0, -100);
        expect(collideSling(b, sling)).toBe(false);
        expect(b.vy).toBeGreaterThan(-100);
    });

    it('leaves a ball that is away from the sling alone', () => {
        const b = ball(165, 480, 10, 20);
        expect(collideSling(b, sling)).toBe(false);
        expect(b).toEqual(ball(165, 480, 10, 20));
    });

    it('is counted by stepWorld and told to the sink by index, without ending the ball chain', () => {
        const w = emptyWorld({ ...atFace(sling, 0.5, -200, 0), chain: 3 });
        const hit: number[] = [];
        const ev = stepWorld(w, false, false, PHYSICS_DT, {
            block: () => undefined,
            bumper: () => undefined,
            sling: (k) => hit.push(k),
        });
        expect(ev.slings).toBe(1);
        expect(hit).toEqual([i]);
        expect(w.ball.chain).toBe(3);
    });

    it('scores SLING_SCORE per hit with no multiplier, and the chain goes on to the next block', () => {
        const session = new GameSession();
        const w = session.world;
        w.bumpers = [];
        w.ball = { ...atFace(sling, 0.5, -200, 0), chain: 3 };
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(session.score).toBe(SLING_SCORE);
        expect(ev.hitSlings).toEqual([i]);
        expect(w.ball.chain).toBe(3);

        // The next block this ball breaks is the 4th in a row.
        Object.assign(w.ball, { x: 57, y: 69, vx: 0, vy: 0 });
        w.blocks.length = 3;
        w.blocks[1].alive = false;
        session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(session.score).toBe(SLING_SCORE + 4 * SCORE_BLOCK);
    });

    it('empties hitSlings on the next frame', () => {
        const session = new GameSession();
        session.world.ball = atFace(sling, 0.5, -200, 0);
        session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(ev.hitSlings).toEqual([]);
    });
});

describe('both slings in one frame', () => {
    it('lists them in ascending order, even when the right one kicks first', () => {
        const session = new GameSession();
        session.world.bumpers = [];
        session.world.ball = atFace(SLINGS[1], 0.5, -200, 0);
        session.world.extras.push(atFace(SLINGS[0], 0.5, -200, 0));
        const ev = session.frame({ left: false, right: false, charge: false }, 1000 / 240);
        expect(ev.hitSlings).toEqual([0, 1]);
        expect(session.score).toBe(2 * SLING_SCORE);
    });
});

describe('balls around the slings (no stall, no endless rally)', () => {
    // Positions all around both slings: the channel by the wall, over the slant, the top vertex and the face.
    const starts: Array<[number, number, number]> = [];
    for (let x = 8; x <= 104; x += 8) {
        for (let y = 400; y <= 536; y += 8) {
            for (const vx of [-60, 0, 60]) {
                // Skip starts below the slant: they are outside the table.
                if (y > 501.56 + 0.5317 * x - BALL_R) continue;
                starts.push([x, y, vx], [FIELD_W - x, y, -vx]);
            }
        }
    }

    it('drains every ball dropped around them within 20 s', () => {
        const stuck = starts.filter(([x, y, vx]) => runUntilDrain(emptyWorld(ball(x, y, vx, 0)), 20) === null);
        expect(starts.length).toBeGreaterThan(500);
        expect(stuck).toEqual([]);
    });

    it('never keeps a ball going between the two slings (at most 8 hits before it drains), on any stage', () => {
        let most = 0;
        for (let stage = 1; stage <= STAGE_COUNT; stage++) {
            const bumpers = loadBumpers(stage);
            for (let x = 10; x <= 320; x += 10) {
                for (let vx = -300; vx <= 300; vx += 50) {
                    const w = emptyWorld(ball(x, 200, vx, 0));
                    w.bumpers = bumpers;
                    // Counted over 30 s whether or not the ball drains (some are kept up by the bumpers alone).
                    let hits = 0;
                    for (let i = 0; i < 240 * 30; i++) {
                        const ev = stepWorld(w, false, false, PHYSICS_DT);
                        hits += ev.slings;
                        if (ev.drained) break;
                    }
                    most = Math.max(most, hits);
                }
            }
        }
        expect(most).toBeLessThanOrEqual(8);
    });

    it('lets a ball held next to a sling by raised flippers drain once they drop', () => {
        for (let x = 60; x <= 120; x += 4) {
            const w = emptyWorld(ball(x, 505, 0, 0));
            // Hold both flippers up, then let go: the ball must come out.
            for (let i = 0; i < 240 * 5; i++) stepWorld(w, true, true, PHYSICS_DT);
            expect(runUntilDrain(w, 15)).not.toBeNull();
        }
    });
});
