import { describe, expect, it } from 'vitest';
import type { Pt } from './board';
import { LANDSCAPE } from './layout';
import {
    MAX_DT, RESUME_KEY_CODES, bindPauseTweens, createPause, resumeTweens, type PausableTweens, type PauseTweenScene,
} from './pause';
import { popState, type Pop } from './pop';
import { remainingMs } from './run';
import { combineScrollIn, keyDelta } from './scroll';

// The pure auto-pause behaviour (docs/spec/pause.md). The state itself is the shared `PauseState`;
// Game's handler wiring is tested separately in scenes/Game.pause.test.ts.
const SPACE = 32;
const ENTER = 13;
const FRAME_MS = 16;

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

        expect(pause.acceptPointerDown()).toBe(false); // the tap resumes, not a strike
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

        expect(pause.acceptKeyDown(SPACE, false)).toBe(false); // Space resumes, it does not strike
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
        pause.acceptPointerDown();
        expect(pause.frame(1000)).toBe(MAX_DT);
    });
});

describe('pause and keys / scroll in flight', () => {
    it('takes a fresh Space as resume instead of a whack; a repeat never whacks', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptKeyDown(SPACE, false)).toBe(false); // taken to resume, no whack
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
        expect(pause.acceptKeyDown(SPACE, true)).toBe(false); // a held key's auto-repeat
        expect(pause.acceptKeyDown(SPACE, false)).toBe(true); // a fresh press whacks as before
    });

    it('resumes on Enter as well', () => {
        const pause = createPause();
        pause.trigger();
        pause.frame(FRAME_MS);
        expect(pause.acceptKeyDown(ENTER, false)).toBe(false);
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
        expect(pause.acceptKeyDown(code, false)).toBe(false);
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

        expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
        scrollStep(FRAME_MS, false);
        expect(at).toEqual({ x: 500, y: 500 });

        scrollStep(FRAME_MS, true); // after the resume the arrow scrolls as usual
        expect(at.x).toBeCloseTo(500 + (700 * FRAME_MS) / 1000, 9); // scrollSpeed 700 px/s
        expect(at.y).toBe(500);
    });
});

class Listeners {
    private readonly fns = new Map<string, Set<() => void>>();

    on(event: string, fn: () => void): void {
        const set = this.fns.get(event) ?? new Set<() => void>();
        this.fns.set(event, set.add(fn));
    }

    once(event: string, fn: () => void): void {
        const wrapper = () => {
            this.off(event, wrapper);
            fn();
        };
        this.on(event, wrapper);
    }

    off(event: string, fn: () => void): void {
        this.fns.get(event)?.delete(fn);
    }

    emit(event: string): void {
        for (const fn of [...(this.fns.get(event) ?? [])]) fn();
    }

    count(event: string): number {
        return this.fns.get(event)?.size ?? 0;
    }
}

const fakeScene = () => {
    const gameEvents = new Listeners();
    const events = new Listeners();
    return { scene: { events, game: { events: gameEvents } }, gameEvents, events };
};

const fakeTweens = (): PausableTweens => {
    const tweens: PausableTweens = {
        paused: false,
        startTime: 1000,
        prevTime: 2000,
        pauseAll() {
            tweens.paused = true;
            return tweens;
        },
        resumeAll() {
            tweens.paused = false;
            return tweens;
        },
    };
    return tweens;
};

describe('pause of the effect tweens', () => {
    it('pauses the tweens the moment hidden or blur arrives', () => {
        const { scene, gameEvents } = fakeScene();
        const tweens = fakeTweens();
        bindPauseTweens(scene as unknown as PauseTweenScene, tweens);

        gameEvents.emit('hidden');
        expect(tweens.paused).toBe(true);
        tweens.paused = false;
        gameEvents.emit('blur');
        expect(tweens.paused).toBe(true);
    });

    it('removes its listeners when the scene shuts down', () => {
        const { scene, gameEvents, events } = fakeScene();
        const tweens = fakeTweens();
        bindPauseTweens(scene as unknown as PauseTweenScene, tweens);
        events.emit('shutdown');
        gameEvents.emit('hidden');
        gameEvents.emit('blur');
        expect(tweens.paused).toBe(false);
        expect(gameEvents.count('hidden') + gameEvents.count('blur')).toBe(0);
    });

    it('resumes the tweens without counting the paused wall time', () => {
        const tweens = fakeTweens(); // Phaser's timeline is at 2000 - 1000 = 1000 ms
        resumeTweens(tweens, 62_000); // paused for 60 s, well past Phaser's 500 ms max lag
        expect(tweens.paused).toBe(false);
        expect(tweens.prevTime).toBe(62_000);
        expect(tweens.startTime).toBe(61_000);
        expect(tweens.prevTime - tweens.startTime).toBe(1000); // the timeline did not jump
    });

    it('ignores a clock that is not ahead of the last tween step', () => {
        const tweens = fakeTweens();
        tweens.paused = true;
        resumeTweens(tweens, 1500);
        expect(tweens.paused).toBe(false);
        expect(tweens.prevTime).toBe(2000);
        expect(tweens.startTime).toBe(1000);
    });
});
