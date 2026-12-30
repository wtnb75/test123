import { describe, expect, it } from 'vitest';
import { bindPauseTriggers } from 'pause';
import { DT_MAX_SEC, RESULT_DELAY } from '../params';
import { TypingInput } from '../scenes/typingInput';
import {
    acceptChar,
    createPause,
    isResumePress,
    keyCodeOf,
    PAUSE_ICON_RADIUS,
    PAUSE_TITLE,
    pauseKeyDown,
    acceptPointerDown,
} from './pause';
import { Round, type Word } from './round';
import { fallDistanceFor } from './screen';
import { seededRng } from './testing';

// Expected values are worked out by hand from docs/spec/pause.md.
const FRAME_MS = 16;
const D = fallDistanceFor(528);
const SPACE = ' ';
const ENTER = 'Enter';

const word = (id: number, text: string, p = 0.5): Word => ({ id, text, x: 10, p, typed: 0 });

function roundWith(...words: Word[]): Round {
    const r = new Round(() => 0);
    r.words.push(...words);
    return r;
}

/** A pause that has already been triggered and applied (the Game is paused). */
function paused(): ReturnType<typeof createPause> {
    const pause = createPause();
    pause.trigger();
    pause.frame(FRAME_MS);
    return pause;
}

/** Steps the Game update's moving part: the pause gives out the frame's seconds (0 while paused). */
function stepPlaying(round: Round, pause: ReturnType<typeof createPause> | null, deltaMs = FRAME_MS): number {
    const dt = pause ? pause.frame(deltaMs) : deltaMs / 1000;
    if (pause?.isPaused) return dt;
    round.step(dt, D);
    return dt;
}

interface Snapshot {
    elapsed: number;
    score: number;
    lives: number;
    combo: number;
    keystrokes: number;
    hits: number;
    words: { id: number; text: string; x: number; p: number; typed: number }[];
}

const snap = (round: Round): Snapshot => ({
    elapsed: round.elapsed,
    score: round.score,
    lives: round.lives,
    combo: round.combo,
    keystrokes: round.keystrokes,
    hits: round.hits,
    words: round.words.map((w) => ({ id: w.id, text: w.text, x: w.x, p: w.p, typed: w.typed })),
});

/**
 * Plays `runningFrames` frames the way the Game does (its deterministic bot types the next letter of the lowest
 * word every third running frame). Paused frames do not count and do not act.
 */
function advancePlay(round: Round, pause: ReturnType<typeof createPause> | null, runningFrames: number, startIndex = 0): void {
    let ran = 0;
    while (ran < runningFrames) {
        if (pause) {
            const dt = pause.frame(FRAME_MS);
            if (pause.isPaused) continue;
            playFrame(round, pause, startIndex + ran, dt);
        } else {
            playFrame(round, null, startIndex + ran, FRAME_MS / 1000);
        }
        ran++;
    }
}

function playFrame(round: Round, pause: ReturnType<typeof createPause> | null, index: number, dt: number): void {
    if (index % 3 === 0) {
        const lowest = [...round.words].sort((a, b) => b.p - a.p)[0];
        if (lowest) {
            const ch = lowest.text[lowest.typed];
            const accepted = pause ? acceptChar(pause, ch, false) : ch;
            if (accepted !== null) round.typeChar(accepted);
        }
    }
    round.step(dt, D);
}

interface FakeScene {
    scene: Parameters<typeof bindPauseTriggers>[0];
    emit(event: string): void;
    shutdown(): void;
}

/** A stand-in for the Phaser scene pieces `bindPauseTriggers` uses. */
function fakeScene(): FakeScene {
    const gameHandlers = new Map<string, Set<() => void>>();
    const shutdownHandlers: (() => void)[] = [];
    const scene = {
        events: {
            once(event: string, fn: () => void) {
                if (event === 'shutdown') shutdownHandlers.push(fn);
            },
        },
        game: {
            events: {
                on(event: string, fn: () => void) {
                    const set = gameHandlers.get(event) ?? new Set<() => void>();
                    set.add(fn);
                    gameHandlers.set(event, set);
                },
                off(event: string, fn: () => void) {
                    gameHandlers.get(event)?.delete(fn);
                },
            },
        },
    };
    return {
        scene,
        emit(event: string) {
            for (const fn of [...(gameHandlers.get(event) ?? [])]) fn();
        },
        shutdown() {
            for (const fn of shutdownHandlers.splice(0)) fn();
        },
    };
}

/** A tiny DOM stand-in for the hidden `<input>` (TypingInput only reads a few members). */
function fakeDom() {
    const listeners = new Map<string, Set<() => void>>();
    const fire = (type: string) => {
        for (const fn of [...(listeners.get(type) ?? [])]) fn();
    };
    const input = {
        value: '',
        style: { cssText: '' },
        ownerDocument: null as unknown,
        setAttribute: (_name: string, _value: string) => undefined,
        addEventListener: (type: string, fn: () => void) => {
            const set = listeners.get(type) ?? new Set<() => void>();
            set.add(fn);
            listeners.set(type, set);
        },
        focus: (_options?: unknown) => {
            doc.activeElement = input;
            fire('focus');
        },
        blur: () => {
            if (doc.activeElement === input) doc.activeElement = null;
            fire('blur');
        },
    };
    const doc = {
        activeElement: null as unknown,
        body: { appendChild: (_el: unknown) => undefined },
        createElement: (_tag: string) => input,
    };
    input.ownerDocument = doc;
    return { doc, input };
}

describe('createPause and the pause keys', () => {
    it('shows PAUSED and a play icon (no Japanese hint text)', () => {
        expect(PAUSE_TITLE).toBe('PAUSED');
        expect(PAUSE_ICON_RADIUS).toBeGreaterThan(0);
    });

    it('advances by the frame delta capped at DT_MAX_SEC while running', () => {
        const pause = createPause();
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.frame(1000)).toBeCloseTo(DT_MAX_SEC, 9);
    });

    it('stops from the first frame after a trigger and stays stopped with no input', () => {
        const pause = createPause();
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        for (let i = 0; i < 120; i++) expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it.each([
        ['Space', SPACE],
        ['Enter', ENTER],
    ])('resumes on a fresh %s press after the pause', (_name, key) => {
        const pause = paused();
        expect(pauseKeyDown(pause, key, false, false)).toBe(false); // taken by the pause, not a game key
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('does not resume on a letter, Backspace, an arrow or another key', () => {
        for (const key of ['a', 'A', 'Backspace', 'ArrowUp', 'ArrowLeft', 'Tab', 'Escape', 'Space']) {
            const pause = paused();
            expect(pauseKeyDown(pause, key, false, false)).toBe(false);
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
        }
    });

    it('does not resume on auto-repeat of a held key, only on pressing it fresh again', () => {
        for (const key of [SPACE, ENTER]) {
            const pause = createPause();
            expect(pauseKeyDown(pause, key, false, false)).toBe(true); // pressed before the pause
            pause.trigger();
            pause.frame(FRAME_MS);
            expect(pauseKeyDown(pause, key, true, false)).toBe(false); // held: auto-repeat
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
            expect(pauseKeyDown(pause, key, false, false)).toBe(false); // released and pressed again
            expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        }
    });

    it('resumes only once when several resume operations arrive in the same frame', () => {
        const pause = paused();
        expect(pauseKeyDown(pause, SPACE, false, false)).toBe(false);
        expect(pauseKeyDown(pause, ENTER, false, false)).toBe(false);
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
    });

    it('takes input in the frame of the trigger, and it does not resume the pause', () => {
        const pause = createPause();
        pause.trigger();
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pauseKeyDown(pause, SPACE, false, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0); // that input was from before the pause
        expect(pause.isPaused).toBe(true);
    });

    it('does not resume under the rotate notice; the notice going away does not resume either', () => {
        const pause = paused();
        expect(pauseKeyDown(pause, SPACE, false, true)).toBe(false); // the notice takes it, not a normal press
        expect(acceptPointerDown(pause, true)).toBe(true); // the notice takes it, not the pause
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0); // the notice disappeared: still paused
        expect(pause.isPaused).toBe(true);
        // A new operation after the notice resumes.
        expect(pauseKeyDown(pause, ENTER, false, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
    });

    it('maps Space and Enter to their DOM key codes and every other key to -1', () => {
        expect(keyCodeOf(SPACE)).toBe(32);
        expect(keyCodeOf(ENTER)).toBe(13);
        for (const key of ['a', 'A', 'Backspace', 'ArrowUp', 'Tab', 'Space', '']) expect(keyCodeOf(key)).toBe(-1);
    });

    it('tells a fresh resume press from auto-repeat and other keys', () => {
        expect(isResumePress(SPACE, false)).toBe(true);
        expect(isResumePress(ENTER, false)).toBe(true);
        expect(isResumePress(SPACE, true)).toBe(false);
        expect(isResumePress(ENTER, true)).toBe(false);
        for (const key of ['a', 'A', 'Backspace', 'ArrowUp', 'Space', '']) expect(isResumePress(key, false)).toBe(false);
    });

    it('gives a normal key press to the game while running', () => {
        const pause = createPause();
        expect(pauseKeyDown(pause, 'a', false, false)).toBe(true);
        expect(pauseKeyDown(pause, SPACE, false, false)).toBe(true);
    });
});

describe('acceptPointerDown and acceptChar', () => {
    it('does not take a tap while running, and takes a tap while paused to resume', () => {
        const pause = createPause();
        expect(acceptPointerDown(pause, false)).toBe(true); // running: the game's tap
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(acceptPointerDown(pause, false)).toBe(false); // resume tap
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
        expect(acceptPointerDown(pause, false)).toBe(true); // running again
    });

    it('takes letters typed while paused or under the notice, and gives them back while running', () => {
        const pause = paused();
        expect(acceptChar(pause, 'a', false)).toBeNull();
        expect(acceptChar(pause, 'a', true)).toBeNull();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(acceptChar(pause, 'a', false)).toBe('a');
        expect(acceptChar(pause, 'a', true)).toBeNull();
    });

    it('drops a letter that arrives after the trigger but before the frame applies the pause', () => {
        const pause = createPause();
        const round = roundWith(word(1, 'cat', 0.4));
        expect(acceptChar(pause, 'c', false)).toBe('c');
        pause.trigger();
        const accepted = acceptChar(pause, 'c', false);
        expect(accepted).toBeNull();
        if (accepted !== null) round.typeChar(accepted);
        expect(round.keystrokes).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });
});

describe('input focus does not pause by itself', () => {
    it('keeps playing when only the hidden input loses focus (no HIDDEN / BLUR)', () => {
        const fake = fakeScene();
        const pause = createPause();
        bindPauseTriggers(fake.scene, pause);
        const dom = fakeDom();
        const typing = new TypingInput(dom.doc as unknown as Document);
        const changes: boolean[] = [];
        typing.onFocusChange((focused) => changes.push(focused));

        typing.focus();
        expect(typing.focused).toBe(true);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);

        typing.blur(); // the keyboard is closed: focus is gone, but the window is still focused and visible
        expect(typing.focused).toBe(false);
        expect(changes).toEqual([true, false]);
        expect(pause.isPaused).toBe(false);
        expect(acceptChar(pause, 'a', false)).toBe('a');
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);

        // Only HIDDEN / BLUR pauses.
        fake.emit('hidden');
        expect(pause.isPaused).toBe(false); // applies on the next frame
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);

        // The listeners are removed on shutdown.
        fake.shutdown();
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        fake.emit('blur');
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });

    it('pauses on BLUR and unpauses the listeners on shutdown', () => {
        const fake = fakeScene();
        const pause = createPause();
        bindPauseTriggers(fake.scene, pause);
        fake.emit('blur');
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        fake.shutdown();
        fake.emit('hidden');
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
        fake.emit('hidden');
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
    });
});

describe('a play with auto-pause', () => {
    it('stops elapsed time, word positions and spawning on paused frames', () => {
        const pause = createPause();
        const round = new Round(seededRng(5));
        for (let i = 0; i < 40; i++) stepPlaying(round, pause);
        expect(round.words.length).toBeGreaterThan(0);
        pause.trigger();
        expect(stepPlaying(round, pause)).toBe(0);
        const frozen = snap(round);
        for (let i = 0; i < 300; i++) expect(stepPlaying(round, pause)).toBe(0);
        expect(stepPlaying(round, pause, 10_000)).toBe(0);
        expect(snap(round)).toEqual(frozen);

        // Resume: the resume frame advances by its own delta, capped at DT_MAX_SEC.
        expect(pauseKeyDown(pause, SPACE, false, false)).toBe(false);
        const dt = stepPlaying(round, pause, 10_000);
        expect(dt).toBeCloseTo(DT_MAX_SEC, 9);
        expect(round.elapsed).toBeCloseTo(frozen.elapsed + DT_MAX_SEC, 9);
    });

    it('does not count typed letters or held Space / Enter while paused', () => {
        const pause = createPause();
        const round = roundWith(word(1, 'cat', 0.4), word(2, 'dog', 0.2));
        expect(round.typeChar('c').kind).toBe('hit');
        expect(round.typeChar('x').kind).toBe('miss');
        const before = snap(round);

        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        for (const ch of ['a', 't']) {
            const accepted = acceptChar(pause, ch, false);
            expect(accepted).toBeNull();
            if (accepted !== null) round.typeChar(accepted);
        }
        for (const key of [SPACE, ENTER]) expect(pauseKeyDown(pause, key, true, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(snap(round)).toEqual(before);
        expect(round.words.find((w) => w.id === 1)?.typed).toBe(1);
    });

    it.each([
        ['Space', SPACE],
        ['Enter', ENTER],
    ])('resumes on a fresh %s after the pause, and that key is not game input', (_name, key) => {
        const pause = createPause();
        const round = roundWith(word(1, 'cat', 0.4));
        expect(round.typeChar('c').kind).toBe('hit');
        pause.trigger();
        pause.frame(FRAME_MS);
        const before = snap(round);

        // Held from before the pause: auto-repeat does not resume.
        expect(pauseKeyDown(pause, key, true, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        // Released and pressed again while paused: resumes, and the pause takes the key.
        expect(pauseKeyDown(pause, key, false, false)).toBe(false);
        const dt = pause.frame(FRAME_MS);
        expect(dt).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
        // The resume key was not a typed letter or a miss.
        expect(snap(round)).toEqual(before);
        expect(round.words[0].typed).toBe(1);
        // Time moves again on the resume frame; typing works again.
        round.step(dt, D);
        expect(round.keystrokes).toBe(before.keystrokes);
        expect(acceptChar(pause, 'a', false)).toBe('a');
        expect(round.typeChar('a').kind).toBe('hit');
    });

    it('resumes on a tap while paused, and the tap is not game input', () => {
        const pause = createPause();
        const round = roundWith(word(1, 'cat', 0.4));
        expect(acceptPointerDown(pause, false)).toBe(true); // running: the game's tap (focuses the keyboard)
        pause.trigger();
        pause.frame(FRAME_MS);
        const before = snap(round);

        expect(acceptPointerDown(pause, false)).toBe(false); // the resume tap
        const dt = pause.frame(FRAME_MS);
        expect(dt).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
        expect(snap(round)).toEqual(before);
        round.step(dt, D);
        expect(round.keystrokes).toBe(before.keystrokes);
        expect(acceptPointerDown(pause, false)).toBe(true); // a later tap is the game's again
    });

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
        expect(endElapsed).toBeCloseTo(0.48, 9);
        expect(acceptPointerDown(pause, false)).toBe(false);
        for (let i = 0; i < 20; i++) step(); // 0.32 s more on resume frames
        expect(endElapsed).toBeCloseTo(0.8, 9);
    });

    it('makes the same progress as a play without a pause for the same number of running frames', () => {
        const control = new Round(seededRng(23));
        advancePlay(control, null, 200);
        expect(control.keystrokes).toBeGreaterThan(0);
        expect(control.score).toBeGreaterThan(0);

        const round = new Round(seededRng(23));
        const pause = createPause();
        advancePlay(round, pause, 40);
        pause.trigger();
        const frozen = snap(round);
        for (let i = 0; i < 100; i++) expect(stepPlaying(round, pause, 1000)).toBe(0);
        expect(snap(round)).toEqual(frozen);
        expect(acceptPointerDown(pause, false)).toBe(false);
        advancePlay(round, pause, 160, 40);

        expect(snap(round)).toEqual(snap(control));
    });
});
