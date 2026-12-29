import { describe, expect, it } from 'vitest';
import { CLEAR_PAUSE, FRAME_DT_MAX, RESULT_DELAY } from '../params';
import { InputRouter, type PointerState } from './input';
import { applyPause, createPause, RESUME_KEY_CODES } from './pause';
import { GameSession, type FrameInput } from './session';

const FRAME_MS = 16;
const KEY = { space: 32, enter: 13, down: 40, left: 37, right: 39, z: 90, slash: 191, esc: 27, a: 65 };

/** What the Scene's update does each frame: pause first, then route, then the session only while running. */
class Rig {
    readonly session = new GameSession();
    readonly router = new InputRouter();
    readonly pause = createPause();
    readonly pointers: PointerState[] = [];
    readonly keys = new Set<string>();
    result: unknown = null;
    last = { left: false, right: false, charge: false };

    step(ms = FRAME_MS): void {
        const gate = applyPause(
            this.pause,
            this.router,
            this.session,
            this.pointers.map((p) => p.id),
            ms,
        );
        this.last = this.router.route({ pointers: this.pointers, keys: this.keys, ready: this.session.ready });
        if (gate.paused) return;
        const ev = this.session.frame(this.last satisfies FrameInput, gate.dt * 1000);
        if (ev.result) this.result = ev.result;
    }

    run(n: number, ms = FRAME_MS): void {
        for (let i = 0; i < n; i++) this.step(ms);
    }
}

describe('createPause', () => {
    it('caps a frame at FRAME_DT_MAX seconds', () => {
        const p = createPause();
        expect(p.frame(1000)).toBe(FRAME_DT_MAX);
        expect(p.frame(10)).toBeCloseTo(0.01, 9);
    });

    it('resumes on the game keys and Enter, and not on Esc or other keys', () => {
        const resumedBy = (code: number): boolean => {
            const p = createPause();
            p.trigger();
            p.frame(FRAME_MS);
            p.acceptKeyDown(code, false);
            return p.frame(FRAME_MS) > 0;
        };
        for (const code of [KEY.space, KEY.enter, KEY.down, KEY.left, KEY.right, KEY.z, KEY.slash]) {
            expect(resumedBy(code), `code ${code}`).toBe(true);
        }
        expect(resumedBy(KEY.esc)).toBe(false);
        expect(resumedBy(KEY.a)).toBe(false);
        expect(RESUME_KEY_CODES).toHaveLength(7);
    });

    it('does not resume on a tap made before the trigger, nor on auto-repeat', () => {
        const p = createPause();
        p.trigger();
        p.acceptPointerDown(); // same frame as the trigger
        expect(p.frame(FRAME_MS)).toBe(0);
        p.acceptKeyDown(KEY.space, true);
        expect(p.frame(FRAME_MS)).toBe(0);
        p.acceptPointerDown();
        expect(p.frame(FRAME_MS)).toBeGreaterThan(0);
    });
});

describe('applyPause', () => {
    it('reports the frame the pause began, the paused frames and the resuming frame', () => {
        const rig = new Rig();
        const gate = (ms = FRAME_MS) =>
            applyPause(rig.pause, rig.router, rig.session, [], ms);
        expect(gate()).toEqual({ dt: FRAME_MS / 1000, paused: false, started: false });
        rig.pause.trigger();
        expect(gate()).toEqual({ dt: 0, paused: true, started: true });
        expect(gate()).toEqual({ dt: 0, paused: true, started: false });
        rig.pause.acceptPointerDown();
        expect(gate(1000)).toEqual({ dt: FRAME_DT_MAX, paused: false, started: false });
    });

    it('does not ignore the fingers of an ordinary running frame', () => {
        const rig = new Rig();
        rig.pointers.push({ id: 1, x: 10 });
        rig.step();
        expect(rig.last.charge).toBe(true); // the ball is in the lane: a finger charges
    });
});

describe('time stands still while paused', () => {
    it('keeps the ball and score where they were, and counts no stall time', () => {
        const rig = new Rig();
        rig.session.world.ball.x = 100;
        rig.session.world.ball.y = 300;
        rig.session.world.ball.vx = 0;
        rig.session.world.ball.vy = 0;
        rig.run(10);
        rig.pause.trigger();
        rig.step();
        const before = { ...rig.session.world.ball };
        const score = rig.session.score;
        rig.run(1000, 1000); // far longer than STALL_TIME
        expect(rig.session.world.ball).toEqual(before);
        expect(rig.session.score).toBe(score);
    });

    it('waits only the rest of CLEAR_PAUSE after a stop in the middle of stageClear', () => {
        const rig = new Rig();
        rig.session.world.blocks.forEach((b) => (b.alive = false));
        rig.step();
        expect(rig.session.phase).toBe('stageClear');
        rig.run(Math.floor((CLEAR_PAUSE * 0.5) / (FRAME_MS / 1000)));
        const stage = rig.session.stage;
        rig.pause.trigger();
        rig.run(2000, 1000); // a long time away
        expect(rig.session.stage).toBe(stage);
        expect(rig.session.phase).toBe('stageClear');
        rig.pause.acceptPointerDown();
        rig.run(Math.ceil((CLEAR_PAUSE * 0.5) / (FRAME_MS / 1000)) + 2);
        expect(rig.session.stage).toBe(stage + 1);
    });

    it('waits only the rest of RESULT_DELAY after a stop during ending', () => {
        const rig = new Rig();
        rig.session.lives = 1;
        rig.session.world.ball.y = 10000; // drops this frame
        rig.step();
        expect(rig.session.phase).toBe('ending');
        rig.run(Math.floor((RESULT_DELAY * 0.5) / (FRAME_MS / 1000)));
        rig.pause.trigger();
        rig.run(2000, 1000);
        expect(rig.result).toBeNull();
        rig.pause.acceptPointerDown();
        rig.run(Math.ceil((RESULT_DELAY * 0.5) / (FRAME_MS / 1000)) + 2);
        expect(rig.result).not.toBeNull();
    });
});

describe('charge and held fingers', () => {
    it('drops the charge when the pause begins, and a resume does not launch', () => {
        const rig = new Rig();
        rig.pointers.push({ id: 1, x: 340 });
        rig.run(20); // charging
        expect(rig.session.charge).toBeGreaterThan(0);
        rig.pause.trigger();
        rig.step();
        expect(rig.session.charge).toBe(0);
        rig.pointers.length = 0; // the finger lifted during the pause
        rig.pause.acceptPointerDown();
        rig.run(5);
        expect(rig.session.ready).toBe(true); // nothing was launched
        expect(rig.session.world.ball.y).toBeGreaterThan(600); // still on the lane floor
    });

    it('ignores the resuming finger (flipper or plunger) until it is released', () => {
        const rig = new Rig();
        rig.pause.trigger();
        rig.step();
        // The finger touches during the pause: it is the tap that resumes.
        rig.pointers.push({ id: 2, x: 340 });
        rig.pause.acceptPointerDown();
        rig.step(); // the resuming frame
        expect(rig.pause.isPaused).toBe(false);
        expect(rig.last).toEqual({ left: false, right: false, charge: false });
        rig.run(30);
        expect(rig.session.charge).toBe(0); // held on, still not charging
        rig.pointers.length = 0;
        rig.step();
        rig.pointers.push({ id: 2, x: 340 }); // pressed again: counts
        rig.step();
        expect(rig.last.charge).toBe(true);
    });

    it('ignores a finger that was down on the resuming frame even if the pause never saw it', () => {
        const rig = new Rig();
        rig.pause.trigger();
        rig.step();
        rig.step();
        rig.pointers.push({ id: 3, x: 40 });
        rig.pause.acceptPointerDown(); // down and resumed within one frame
        rig.step();
        expect(rig.last.left).toBe(false);
        rig.run(3);
        expect(rig.last.left).toBe(false);
    });

    it('lets a flipper finger work again after it is lifted and pressed anew', () => {
        const rig = new Rig();
        rig.session.world.ball.x = 100; // the ball is on the table, so a touch moves a flipper
        rig.session.world.ball.y = 300;
        rig.pointers.push({ id: 4, x: 40 });
        rig.step();
        expect(rig.last.left).toBe(true);
        rig.pause.trigger();
        rig.step();
        rig.pause.acceptPointerDown();
        rig.step();
        expect(rig.last.left).toBe(false); // held through the pause
        rig.pointers.length = 0;
        rig.step();
        rig.pointers.push({ id: 4, x: 40 });
        rig.step();
        expect(rig.last.left).toBe(true);
    });
});
