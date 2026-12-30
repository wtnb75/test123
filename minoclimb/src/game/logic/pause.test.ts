// Auto-pause (docs/spec/pause.md). The state is the shared PauseState; these tests drive it the way Game's
// update does: the frame's seconds come from pause.frame(), and Round does not step while paused.
import { describe, expect, it } from 'vitest';
import { P } from '../params';
import type { MoveInput } from './player';
import { createPause, PAUSE_HINT, PAUSE_TITLE, RESUME_KEY_CODES } from './pause';
import { Round, type RoundOptions } from './round';

const FRAME_MS = 16; // 62.5 fps: one frame is 16 ms, capped at MAX_DT (0.05 s) only for a longer frame
const FRAME_S = FRAME_MS / 1000;
const NONE: MoveInput = { left: false, right: false, jump: false };
// DOM key codes: Space 32, Enter 13, X 88, R 82, T 84, ArrowUp 38, W 87.
const SPACE = 32;
const ENTER = 13;
const X = 88;
const R = 82;
const T = 84;
const UP = 38;
const W = 87;

/** Deterministic PRNG (mulberry32). */
const seeded = (seed: number): (() => number) => {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/** The observable state of a Round this frame, for comparing a paused run with a plain one. */
const snapshot = (round: Round) => ({
    grid: round.grid.map((row) => row.slice()),
    player: { ...round.player },
    flow: JSON.parse(JSON.stringify(round.flow)),
    next: round.next,
    status: round.status,
    loseReason: round.loseReason,
    maxHeight: round.maxHeight,
    score: round.score,
    height: round.height,
    riseElapsed: round.riseElapsed,
    crumble: { sealedFor: round.crumble.sealedFor, target: round.crumble.target, removed: round.crumble.removed },
});

/** Steps active frames the way Game.update does: only when pause.frame gives time. */
const activeFrame = (round: Round, pause: ReturnType<typeof createPause>, input: MoveInput = NONE): number => {
    const dt = pause.frame(FRAME_MS);
    if (!pause.isPaused) round.step(dt, input);
    return dt;
};

/** Runs until `done` holds, stepping only unpaused frames. */
const runUntil = (
    round: Round,
    pause: ReturnType<typeof createPause>,
    done: () => boolean,
    limit = 5000,
    input: MoveInput = NONE,
): void => {
    for (let i = 0; i < limit && !done(); i++) activeFrame(round, pause, input);
};

describe('createPause: time and triggers', () => {
    it('advances by the frame delta, capped at MAX_DT, while running', () => {
        const pause = createPause();
        expect(pause.frame(FRAME_MS)).toBeCloseTo(FRAME_S, 9);
        expect(pause.frame(1000)).toBe(P.MAX_DT);
        expect(pause.frame(1000)).toBe(0.05);
    });

    it('stops from the first frame after a trigger and stays stopped for any delta', () => {
        const pause = createPause();
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pause.pausedThisFrame).toBe(true);
        expect(pause.frame(5000)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pause.pausedThisFrame).toBe(false);
    });

    it('treats hidden and blur arriving together, or a trigger while paused, as one pause', () => {
        const pause = createPause();
        pause.trigger();
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.pausedThisFrame).toBe(true);
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.pausedThisFrame).toBe(false);
        expect(pause.isPaused).toBe(true);
    });

    it('does not resume just because frames go by', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        for (let i = 0; i < 100; i++) expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('advances by the capped delta in the frame it resumes', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptPointerDown()).toBe(false);
        expect(pause.frame(1000)).toBe(P.MAX_DT);
        expect(pause.isPaused).toBe(false);
    });
});

describe('createPause: resume input', () => {
    it.each([['Space', SPACE], ['Enter', ENTER]])('resumes on a fresh %s press, taking the key', (_name, code) => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptKeyDown(code, false)).toBe(false); // taken by the pause, never a game press
        expect(pause.frame(FRAME_MS)).toBeCloseTo(FRAME_S, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('resumes on a click or tap, taking it so it neither jumps nor drags', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptPointerDown()).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(FRAME_S, 9);
        expect(pause.isPaused).toBe(false);
    });

    it.each([['X', X], ['R', R], ['T', T], ['ArrowUp', UP], ['W', W]])('does not resume on %s', (_name, code) => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptKeyDown(code, false)).toBe(false); // taken, but not a resume key
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('does not resume on auto-repeat of a key held through the pause, only on pressing it again', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptKeyDown(SPACE, true)).toBe(false);
        expect(pause.acceptKeyDown(ENTER, true)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(FRAME_S, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('ignores input that arrived before the trigger or in its frame', () => {
        const pause = createPause();
        pause.trigger();
        expect(pause.acceptPointerDown()).toBe(false); // taken: the pause is about to start
        expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('stays paused when a new trigger lands in the same frame as a resume tap', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        pause.acceptPointerDown();
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('passes a fresh press and a tap through while running, and takes auto-repeat', () => {
        const pause = createPause();
        expect(pause.acceptKeyDown(SPACE, false)).toBe(true);
        expect(pause.acceptKeyDown(SPACE, true)).toBe(false);
        expect(pause.acceptPointerDown()).toBe(true);
        expect(pause.acceptKeyDown(ENTER, false)).toBe(true);
    });

    it('resumes once when several resume inputs arrive in one frame', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        pause.acceptPointerDown();
        pause.acceptKeyDown(SPACE, false);
        pause.acceptKeyDown(ENTER, false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.pausedThisFrame).toBe(false);
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.frame(FRAME_MS)).toBe(0);
    });
});

describe('the pause constants', () => {
    it('resumes on Space (32) and Enter (13) only', () => {
        expect(RESUME_KEY_CODES).toEqual([32, 13]);
    });

    it('shows the pause title and a play icon as the resume mark, with no Japanese', () => {
        expect(PAUSE_TITLE).toBe('PAUSED');
        expect(PAUSE_HINT).toBe('▶');
        expect(`${PAUSE_TITLE}${PAUSE_HINT}`).not.toMatch(/[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u);
    });
});

describe('time stands still while paused', () => {
    it('freezes the spawn wait and the climber at the start of the round', () => {
        const round = new Round(seeded(7));
        const pause = createPause();
        const before = snapshot(round);
        pause.trigger();
        for (let i = 0; i < 300; i++) {
            expect(activeFrame(round, pause, { left: true, right: false, jump: true })).toBe(0);
        }
        expect(snapshot(round)).toEqual(before);
        expect(round.flow).toEqual({ kind: 'wait', timer: P.SPAWN_DELAY });

        pause.acceptPointerDown(); // resume tap
        expect(activeFrame(round, pause)).toBeCloseTo(FRAME_S, 9);
        expect(round.flow).toEqual({ kind: 'wait', timer: P.SPAWN_DELAY - FRAME_S });
    });

    it('freezes the telegraph (its time, plan and spinning mino)', () => {
        const round = new Round(seeded(7));
        const pause = createPause();
        runUntil(round, pause, () => round.flow.kind === 'telegraph' && round.flow.t >= 0.3);
        const before = snapshot(round);
        const t = round.flow.kind === 'telegraph' ? round.flow.t : -1;
        expect(t).toBeGreaterThan(0.3);
        pause.trigger();
        for (let i = 0; i < 300; i++) activeFrame(round, pause);
        expect(snapshot(round)).toEqual(before);
        expect(round.flow.kind).toBe('telegraph');

        expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
        activeFrame(round, pause);
        expect(round.flow.kind).toBe('telegraph');
        if (round.flow.kind === 'telegraph') expect(round.flow.t).toBeCloseTo(t + FRAME_S, 9);
    });

    it('freezes the falling mino (its position and the field)', () => {
        const round = new Round(seeded(7));
        const pause = createPause();
        runUntil(round, pause, () => round.flow.kind === 'drop' && round.flow.piece.y >= 2);
        expect(round.flow.kind).toBe('drop');
        const before = snapshot(round);
        const y = round.flow.kind === 'drop' ? round.flow.piece.y : -1;
        pause.trigger();
        for (let i = 0; i < 300; i++) activeFrame(round, pause);
        expect(snapshot(round)).toEqual(before);
        expect(round.status).toBe('playing');

        pause.acceptPointerDown();
        activeFrame(round, pause);
        expect(round.flow.kind).toBe('drop');
        if (round.flow.kind === 'drop') expect(round.flow.piece.y).toBeGreaterThan(y);
    });

    it('freezes the risen-row timer and the field on stage 2 and later', () => {
        const round = new Round(seeded(11), { rising: true });
        const pause = createPause();
        for (let i = 0; i < 100; i++) activeFrame(round, pause);
        expect(round.riseElapsed).toBeGreaterThan(0);
        const before = snapshot(round);
        pause.trigger();
        for (let i = 0; i < 300; i++) activeFrame(round, pause);
        expect(snapshot(round)).toEqual(before);

        pause.acceptKeyDown(ENTER, false);
        activeFrame(round, pause);
        expect(round.riseElapsed).toBeGreaterThan(before.riseElapsed);
    });

    it('freezes the stuck-crumble timer (sealed-in warning)', () => {
        const round = new Round(seeded(7), { crumble: true });
        // Stand the climber in one cell (column 4) of the bottom row, sealed in on the left, right and above.
        const bottom = P.ROWS - 1;
        round.player = { ...round.player, x: 4.3, y: P.ROWS - P.PLAYER_H - 1e-6, vy: 0, onGround: true };
        round.grid[bottom][3] = 1;
        round.grid[bottom][5] = 1;
        round.grid[bottom - 1][4] = 1;
        const pause = createPause();
        runUntil(round, pause, () => round.crumble.sealedFor > 0 && round.crumble.sealedFor < P.STUCK_TIME, 500);
        const before = snapshot(round);
        expect(round.crumble.sealedFor).toBeGreaterThan(0);
        pause.trigger();
        for (let i = 0; i < 300; i++) activeFrame(round, pause);
        expect(snapshot(round)).toEqual(before);

        pause.acceptPointerDown();
        activeFrame(round, pause);
        expect(round.crumble.sealedFor).toBeGreaterThan(before.crumble.sealedFor);
    });
});

describe('a round with auto-pause goes the same way', () => {
    /** How a planned pause is resumed: tap, or a fresh Space / Enter press. */
    type Resume = 'tap' | 'space' | 'enter';

    interface Interruption {
        /** Active frame (counted only while running) on which the trigger arrives. */
        at: number;
        resume: Resume;
    }

    /** Runs `frames` active frames; at each interruption the pause holds for 40 paused frames, then resumes. */
    const play = (frames: number, interruptions: Interruption[], options: RoundOptions = {}) => {
        const round = new Round(seeded(7), options);
        const pause = createPause();
        let played = 0;
        let next = 0;
        let pending: Resume | null = null;
        let pausedFrames = 0;
        let pausedTotal = 0;
        for (let guard = 0; played < frames && guard < frames * 50; guard++) {
            if (pending === null && next < interruptions.length && played === interruptions[next].at) {
                pause.trigger();
                pending = interruptions[next].resume;
                pausedFrames = 0;
                next++;
            }
            const dt = pause.frame(FRAME_MS);
            if (pause.isPaused) {
                pausedTotal++;
                pausedFrames++;
                if (pausedFrames === 40) {
                    if (pending === 'tap') expect(pause.acceptPointerDown()).toBe(false);
                    else if (pending === 'space') expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
                    else expect(pause.acceptKeyDown(ENTER, false)).toBe(false);
                }
                expect(dt).toBe(0);
                continue; // nothing steps while paused
            }
            pending = null;
            // The frame that resumes advances like any other running frame.
            round.step(dt, NONE);
            played++;
        }
        return { round, pause, pausedTotal, next };
    };

    it('reaches the same state as without pauses for the same number of running frames', () => {
        const plain = new Round(seeded(7));
        for (let i = 0; i < 900; i++) plain.step(createPause().frame(FRAME_MS), NONE);

        const paused = play(900, [{ at: 20, resume: 'tap' }, { at: 300, resume: 'space' }, { at: 600, resume: 'enter' }]);
        expect(paused.pausedTotal).toBeGreaterThan(100);
        expect(snapshot(paused.round)).toEqual(snapshot(plain));
        expect(paused.round.status).toBe(plain.status);
    });

    it('takes every key while paused, so even a held input never advances the round', () => {
        const round = new Round(seeded(7));
        const pause = createPause();
        runUntil(round, pause, () => round.flow.kind === 'drop');
        pause.trigger();
        const before = snapshot(round);
        for (let i = 0; i < 300; i++) {
            expect(pause.acceptKeyDown(UP, false)).toBe(false); // taken by the pause (and not a resume key)
            expect(pause.frame(FRAME_MS)).toBe(0); // Round is not stepped while paused
        }
        expect(snapshot(round)).toEqual(before);
    });
});
