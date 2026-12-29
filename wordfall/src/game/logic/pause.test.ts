import { describe, expect, it } from 'vitest';
import { RESULT_DELAY, SPAWN_INTERVAL_MS } from '../params';
import { fallDistance, stepSpawn } from './falling';
import { createPause, keyCodeOf, pauseKeyDown, acceptPointerDown } from './pause';
import { Round } from './round';
import { seeded } from './testing';

// Expected values are worked out by hand from docs/spec/pause.md.
const FRAME_MS = 16;
const FRAMES_PER_SEC = 1000 / FRAME_MS;
const FIELD_HEIGHT = 218;
const SPACE = ' ';
const ENTER = 'Enter';

describe('createPause', () => {
    it('advances by the frame delta while running, with no frame cap', () => {
        const pause = createPause();
        expect(pause.frame(16)).toBeCloseTo(0.016, 9);
        expect(pause.frame(10000)).toBe(10); // wordfall has no cap of its own
    });

    it('stops from the first frame after a trigger and resumes on a fresh Space or Enter', () => {
        for (const key of [SPACE, ENTER]) {
            const pause = createPause();
            pause.trigger();
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
            expect(pauseKeyDown(pause, key, false)).toBe(false); // taken by the pause
            expect(pause.frame(5000)).toBe(5); // resume frame keeps the frame's time, uncapped
            expect(pause.isPaused).toBe(false);
        }
    });

    it('does not resume on a letter, Backspace, an arrow or another key', () => {
        for (const key of ['a', 'A', 'Backspace', 'ArrowUp', 'ArrowLeft', 'Tab', 'Escape']) {
            const pause = createPause();
            pause.trigger();
            pause.frame(FRAME_MS);
            expect(pauseKeyDown(pause, key, false)).toBe(false);
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
        }
    });

    it('does not resume on auto-repeat of a held key, only on pressing it fresh again', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        pause.acceptKeyDown(keyCodeOf(SPACE), true); // auto-repeat: not a fresh press
        expect(pause.frame(FRAME_MS)).toBe(0);
        pause.acceptKeyDown(keyCodeOf(SPACE), false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
    });
});

describe('keyCodeOf', () => {
    it('maps the resume keys to their DOM key codes', () => {
        expect(keyCodeOf(SPACE)).toBe(32);
        expect(keyCodeOf(ENTER)).toBe(13);
    });

    it('gives a value no resume key has for any other key', () => {
        for (const key of ['a', 'A', 'Backspace', 'ArrowUp', 'Tab', '']) expect(keyCodeOf(key)).toBe(-1);
    });
});

describe('pauseKeyDown', () => {
    it('is a normal press while running', () => {
        expect(pauseKeyDown(createPause(), 'a', false)).toBe(true);
    });

    it('takes a letter or Backspace while paused, so it never reaches the game', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pauseKeyDown(pause, 'a', false)).toBe(false);
        expect(pauseKeyDown(pause, 'Backspace', false)).toBe(false);
        expect(pauseKeyDown(pause, SPACE, false)).toBe(false);
        expect(pause.isPaused).toBe(true);
    });

    it('takes the press in the frame of the trigger (before the pause is applied)', () => {
        const pause = createPause();
        pause.trigger();
        expect(pauseKeyDown(pause, SPACE, false)).toBe(false);
        pause.frame(FRAME_MS);
        expect(pause.frame(FRAME_MS)).toBe(0); // that press was from before the pause: no resume
    });

    it('gives the press to the rotate notice while it is active, and never resumes the pause', () => {
        const running = createPause();
        expect(pauseKeyDown(running, SPACE, true)).toBe(true);

        const paused = createPause();
        paused.trigger();
        paused.frame(FRAME_MS);
        expect(pauseKeyDown(paused, SPACE, true)).toBe(true); // the notice takes it: the Game acts on nothing
        expect(paused.frame(FRAME_MS)).toBe(0);
        expect(paused.isPaused).toBe(true);
    });
});

describe('acceptPointerDown', () => {
    it('does not take a tap while running', () => {
        expect(acceptPointerDown(createPause(), false)).toBe(true);
    });

    it('takes a tap while paused and resumes on the next frame', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });

    it('does not resume on a tap made under the rotate notice; a later tap does', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(acceptPointerDown(pause, true)).toBe(true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
    });

    it('does not resume by itself when the notice goes away', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        acceptPointerDown(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });
});

describe('a play with auto-pause', () => {
    interface Snapshot {
        timeLeft: number;
        elapsed: number;
        score: number;
        fallY: number;
        spawned: number;
    }

    /** Steps the part of the Scene update that moves the game, only when the pause gives out time. */
    function run(frames: number, onFrame?: (frame: number, pause: ReturnType<typeof createPause>) => void) {
        const round = new Round(seeded(7));
        const pause = createPause();
        let fallY = 0;
        let spawnAcc = 0;
        let spawned = 0;
        let played = 0;
        for (let i = 0; played < frames; i++) {
            onFrame?.(i, pause);
            const dt = pause.frame(FRAME_MS);
            if (pause.isPaused) continue;
            if (round.isOver) continue;
            round.tick(dt);
            const due = stepSpawn(spawnAcc, dt * 1000, SPAWN_INTERVAL_MS);
            spawnAcc = due.accMs;
            spawned += due.count;
            fallY += fallDistance(round.fallSpeed, FIELD_HEIGHT, dt);
            played++;
        }
        const snap: Snapshot = {
            timeLeft: round.timeLeft,
            elapsed: round.elapsed,
            score: round.score,
            fallY,
            spawned,
        };
        return { round, snap };
    }

    it('holds the ending-to-Result timer (RESULT_DELAY) through a pause too', () => {
        const pause = createPause();
        let endElapsed = 0;
        const step = () => {
            const dt = pause.frame(FRAME_MS);
            if (pause.isPaused) return;
            if (endElapsed < RESULT_DELAY) endElapsed += dt;
        };
        for (let i = 0; i < 30; i++) step(); // 0.48 s of the 0.8 s delay
        expect(endElapsed).toBeCloseTo(0.48, 9);
        pause.trigger();
        for (let i = 0; i < 120; i++) step();
        expect(endElapsed).toBeCloseTo(0.48, 9); // still not at the Result switch
        expect(acceptPointerDown(pause, false)).toBe(false);
        for (let i = 0; i < 20; i++) step(); // 0.32 s more: reaches the delay on resume frames
        expect(endElapsed).toBeCloseTo(0.8, 9);
    });

    it('holds the remaining time and falling letters through a pause, then continues from there', () => {
        const round = new Round(seeded(3));
        const pause = createPause();
        let fallY = 0;
        const step = () => {
            const dt = pause.frame(FRAME_MS);
            if (pause.isPaused) return;
            round.tick(dt);
            fallY += fallDistance(round.fallSpeed, FIELD_HEIGHT, dt);
        };
        for (let i = 0; i < 60; i++) step();

        const before = { timeLeft: round.timeLeft, elapsed: round.elapsed, fallY };
        pause.trigger();
        for (let i = 0; i < 600; i++) step(); // 9.6 s paused: nothing moves
        expect(round.timeLeft).toBe(before.timeLeft);
        expect(round.elapsed).toBe(before.elapsed);
        expect(fallY).toBe(before.fallY);

        expect(acceptPointerDown(pause, false)).toBe(false); // resume tap
        step();
        expect(round.timeLeft).toBeCloseTo(before.timeLeft - FRAME_MS / 1000, 9);
        expect(round.elapsed).toBeCloseTo(before.elapsed + FRAME_MS / 1000, 9);
        expect(fallY).toBeGreaterThan(before.fallY);
    });

    it('plays the same number of running frames to the same state as without a pause', () => {
        const playedFrames = Math.round(8 * FRAMES_PER_SEC);
        const plain = run(playedFrames);

        // Pause in the middle, resume by tap; pause again in ending? (here: still playing) resume by Space.
        const paused = run(playedFrames, (i, pause) => {
            if (i === 90) pause.trigger();
            if (i === 300) acceptPointerDown(pause, false);
            if (i === 420) pause.trigger();
            if (i === 480) pauseKeyDown(pause, SPACE, false);
        });
        expect(paused.snap).toEqual(plain.snap);
        expect(paused.round.phase).toBe(plain.round.phase);
        expect(paused.round.tray).toEqual(plain.round.tray);
        expect(paused.round.targets).toEqual(plain.round.targets);
        expect(paused.round.appeared).toEqual(plain.round.appeared);
    });

    it('keeps a resumed tap out of the tray and letter keys out of the game while paused', () => {
        const round = new Round(seeded(11));
        const pause = createPause();
        // Scene-like input path: the pause decides before the game's pick / discard runs.
        const tapLetter = () => {
            if (!acceptPointerDown(pause, false)) return;
            round.pick('A');
        };
        const tapTray = () => {
            if (!acceptPointerDown(pause, false)) return;
            round.discardAt(0);
        };
        const pressKey = (key: string) => {
            if (!pauseKeyDown(pause, key, false)) return;
            if (key === 'Backspace') round.discardLast();
            else round.pick(key.toUpperCase());
        };

        pressKey('a');
        expect(round.tray).toEqual(['A']);

        pause.trigger();
        pause.frame(FRAME_MS);
        pressKey('b'); // paused: consumed, no pick
        expect(round.tray).toEqual(['A']);
        pressKey('Backspace'); // paused: consumed, no discard
        expect(round.tray).toEqual(['A']);

        tapTray(); // resumes the pause, but does not discard the letter under the tap
        expect(round.tray).toEqual(['A']);
        pause.frame(FRAME_MS);
        expect(pause.isPaused).toBe(false);

        pressKey('b'); // running again: the next fresh letter key picks
        expect(round.tray).toEqual(['A', 'B']);
        tapLetter(); // and a normal tap picks as before
        expect(round.tray).toEqual(['A', 'B', 'A']);
        tapTray();
        expect(round.tray).toEqual(['B', 'A']);
    });
});
