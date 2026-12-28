import { describe, expect, it } from 'vitest';
import type { PauseState } from 'pause';
import type { Pt } from './board';
import { LANDSCAPE } from './layout';
import { createPause, MAX_DT, RESUME_KEY_CODES } from './pause';
import { PointerTracker } from './pointers';
import { popState, type Pop } from './pop';
import { remainingMs } from './run';
import { combineScrollIn, keyDelta } from './scroll';

// The game's auto-pause glue (docs/spec/pause.md). The state itself is the shared `PauseState`.
// Game's handlers are modelled here the way the Scene uses them: the pause is offered the input first.
const SPACE = 32;
const ENTER = 13;
const FRAME_MS = 16;

/** Game.onPointerDown: the pause takes the press (resume or while paused), so it never reaches the tracker. */
const press = (pause: PauseState, tracker: PointerTracker, id: number, x: number, y: number): void => {
    if (!pause.pointerDown()) tracker.press(id, true, x, y);
};
/** Game.onPointerMove: nothing reaches the tracker while the pause takes input. */
const move = (pause: PauseState, tracker: PointerTracker, id: number, x: number, y: number): Pt | null =>
    pause.takesInput ? null : tracker.move(id, x, y);
/** Game.onPointerUp: a lifting finger strikes only when the pause is not holding input. */
const release = (pause: PauseState, tracker: PointerTracker, id: number, x: number, y: number): Pt | null =>
    pause.takesInput ? null : tracker.release(id, x, y, true);

describe('createPause (docs/spec/pause.md)', () => {
    it('gives no time while paused and caps a running frame at MAX_DT (0.05 s)', () => {
        expect(MAX_DT).toBe(0.05);
        expect(createPause().frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(createPause().frame(1000)).toBe(MAX_DT);
        const pause = createPause();
        pause.trigger();
        expect(pause.frame(1000)).toBe(0);
    });

    it('is set to resume on Space and Enter only', () => {
        expect(RESUME_KEY_CODES).toEqual([SPACE, ENTER]);
    });
});

describe('pause with the remaining time and pops', () => {
    it('freezes the remaining time and a mole through the pause and resumes from there', () => {
        const pause = createPause();
        let elapsedMs = 0;
        const step = (ms: number) => {
            const dt = pause.frame(ms);
            if (!pause.isPaused) elapsedMs += dt * 1000;
        };
        // A mole that appeared at 1 s: telegraph 0.8 s, then up for 3 s (until 4.8 s).
        const mole: Pop = { hole: 3, kind: 'mole', spawnedAt: 1000 };
        for (let i = 0; i < 125; i++) step(FRAME_MS); // 2.0 s of play
        expect(elapsedMs).toBeCloseTo(2000, 9);
        expect(remainingMs(elapsedMs)).toBeCloseTo(58000, 9);
        expect(popState(mole, elapsedMs)).toBe('up');

        pause.trigger();
        for (let i = 0; i < 625; i++) step(FRAME_MS); // 10 s of frames while paused
        expect(elapsedMs).toBeCloseTo(2000, 9);
        expect(remainingMs(elapsedMs)).toBeCloseTo(58000, 9);
        expect(popState(mole, elapsedMs)).toBe('up');

        expect(pause.pointerDown()).toBe(true); // the tap resumes, not a strike
        step(FRAME_MS);
        expect(pause.isPaused).toBe(false);
        expect(elapsedMs).toBeCloseTo(2016, 9);
        expect(remainingMs(elapsedMs)).toBeCloseTo(57984, 9);
        expect(popState(mole, elapsedMs)).toBe('up');
    });

    it('does not let a pop time out while paused; it times out after the resume as before', () => {
        const pause = createPause();
        let elapsedMs = 0;
        const step = (ms: number) => {
            const dt = pause.frame(ms);
            if (!pause.isPaused) elapsedMs += dt * 1000;
        };
        const mole: Pop = { hole: 0, kind: 'mole', spawnedAt: 0 }; // up until 3.8 s
        for (let i = 0; i < 175; i++) step(FRAME_MS); // 2.8 s
        expect(popState(mole, elapsedMs)).toBe('up');
        pause.trigger();
        for (let i = 0; i < 625; i++) step(FRAME_MS); // 10 s of frames while paused
        expect(elapsedMs).toBeCloseTo(2800, 9);
        expect(popState(mole, elapsedMs)).toBe('up');

        expect(pause.keyDown(SPACE, false)).toBe(false); // Space resumes, it does not strike
        step(FRAME_MS);
        expect(elapsedMs).toBeCloseTo(2816, 9);
        for (let i = 0; i < 62; i++) step(FRAME_MS); // 992 ms more: 3.808 s
        expect(elapsedMs).toBeCloseTo(3808, 9);
        expect(popState(mole, elapsedMs)).toBe('gone');
    });

    it('cuts a long resumed frame to MAX_DT instead of the paused time', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        pause.pointerDown();
        expect(pause.frame(1000)).toBe(MAX_DT);
    });
});

describe('pause and input in flight', () => {
    it('takes the tap that resumes: it neither drags nor whacks on lifting', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        const tracker = new PointerTracker(() => true);
        press(pause, tracker, 1, 200, 200);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
        expect(move(pause, tracker, 1, 260, 200)).toBeNull();
        expect(release(pause, tracker, 1, 260, 200)).toBeNull();

        // A fresh tap after the resume whacks at the release position.
        press(pause, tracker, 2, 200, 200);
        expect(release(pause, tracker, 2, 200, 200)).toEqual({ x: 200, y: 200 });
    });

    it('drops a drag whose finger was down when the pause began; it neither scrolls nor whacks after', () => {
        const pause = createPause();
        const tracker = new PointerTracker(() => true);
        press(pause, tracker, 1, 100, 100);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(move(pause, tracker, 1, 160, 100)).toEqual({ x: -60, y: 0 }); // dragged 60 px: scrolls

        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        tracker.clear(); // Game forgets every pointer when the pause begins
        press(pause, tracker, 2, 50, 50); // a tap while paused resumes and is ignored until lifted
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(move(pause, tracker, 1, 220, 100)).toBeNull();
        expect(release(pause, tracker, 1, 220, 100)).toBeNull();
        expect(release(pause, tracker, 2, 50, 50)).toBeNull();
    });

    it('takes a fresh Space as resume instead of a whack; a repeat never whacks', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.keyDown(SPACE, false)).toBe(false); // taken to resume, no whack
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
        expect(pause.keyDown(SPACE, true)).toBe(false); // a held key's auto-repeat
        expect(pause.keyDown(SPACE, false)).toBe(true); // a fresh press whacks as before
    });

    it('resumes on Enter as well', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.keyDown(ENTER, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it.each([
        ['ArrowLeft', 37],
        ['ArrowUp', 38],
        ['ArrowRight', 39],
        ['ArrowDown', 40],
        ['A', 65],
        ['W', 87]
    ])('does not resume or whack on %s', (_name, code) => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.keyDown(code, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('holds the scroll while paused, and the Space that resumes is not a scroll key', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        let at: Pt = { x: 500, y: 500 };
        const scrollStep = (ms: number, rightDown: boolean) => {
            const dtMs = pause.frame(ms) * 1000;
            if (pause.isPaused) return;
            at = combineScrollIn(LANDSCAPE, at, [keyDelta(false, rightDown, false, false, dtMs)]);
        };
        for (let i = 0; i < 30; i++) scrollStep(FRAME_MS, true); // a held arrow while paused
        expect(at).toEqual({ x: 500, y: 500 });

        expect(pause.keyDown(SPACE, false)).toBe(false);
        scrollStep(FRAME_MS, false);
        expect(at).toEqual({ x: 500, y: 500 });

        scrollStep(FRAME_MS, true); // after the resume the arrow scrolls as usual
        expect(at.x).toBeCloseTo(500 + (700 * FRAME_MS) / 1000, 9); // scrollSpeed 700 px/s
        expect(at.y).toBe(500);
    });
});
