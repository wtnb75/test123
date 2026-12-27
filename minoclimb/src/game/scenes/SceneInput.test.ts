// The input layer with auto-pause (docs/spec/pause.md "入力の後始末"): keys and pointers go through the
// shared PauseState before they reach the game. Phaser is replaced by recording stubs.
import { describe, expect, it, vi } from 'vitest';
import { InputArbiter, type RawInput, type ReadResult } from '../logic/input';
import { createPause } from '../logic/pause';
import { P } from '../params';
import { SceneInput } from './SceneInput';

vi.mock('phaser', () => ({ Core: { Events: { BLUR: 'blur', HIDDEN: 'hidden' } } }));

const FRAME = 1 / 60;
const FRAME_MS = 16;

interface FakeKeyEvent {
    code: string;
    keyCode: number;
    repeat: boolean;
}

interface FakePointer {
    id: number;
    x: number;
    y: number;
    downX: number;
    downY: number;
    isDown: boolean;
    primaryDown: boolean;
    wasCanceled: boolean;
}

type KeyHandler = (event: FakeKeyEvent) => void;
type PointerHandler = (pointer: FakePointer) => void;
type EventHandler = () => void;

class Emitter {
    private readonly map = new Map<string, Set<EventHandler>>();

    on(event: string, fn: EventHandler): void {
        const set = this.map.get(event) ?? new Set<EventHandler>();
        this.map.set(event, set.add(fn));
    }

    off(event: string, fn: EventHandler): void {
        this.map.get(event)?.delete(fn);
    }

    emit(event: string): void {
        for (const fn of [...(this.map.get(event) ?? [])]) fn();
    }

    count(event: string): number {
        return this.map.get(event)?.size ?? 0;
    }
}

const arbiter = (): InputArbiter => new InputArbiter({
    deadzone: P.STICK_DEADZONE,
    ringRadius: P.STICK_RING_RADIUS,
    jumpFlick: P.STICK_JUMP_FLICK,
    jumpRelease: P.STICK_JUMP_RELEASE,
    tapMaxTime: P.TAP_MAX_TIME,
    tapSlop: P.TAP_SLOP,
    tapJumpHold: P.TAP_JUMP_HOLD,
});

/** A SceneInput on a fake Scene, with the keyboard, pointer and game event emitters it listens to. */
const setup = () => {
    const pause = createPause();
    const keyHandlers = new Map<string, KeyHandler>();
    const keyboard = {
        addCapture: vi.fn(),
        on: (event: string, fn: KeyHandler) => keyHandlers.set(event, fn),
        off: (event: string) => keyHandlers.delete(event),
    };
    const pointers: FakePointer[] = [];
    const pointerHandlers = new Map<string, PointerHandler>();
    const input = {
        keyboard,
        manager: { pointers },
        on: (event: string, fn: PointerHandler) => pointerHandlers.set(event, fn),
        off: (event: string) => pointerHandlers.delete(event),
    };
    const gameEvents = new Emitter();
    const shutdowns = new Map<string, () => void>();
    const events = { once: (event: string, fn: () => void) => { shutdowns.set(event, fn); } };
    const scene = { input, events, game: { events: gameEvents } };
    const controls = new SceneInput(scene as never, pause);
    const arb = arbiter();

    const keydown = (code: string, keyCode: number, repeat = false): void => {
        keyHandlers.get('keydown')!({ code, keyCode, repeat });
    };
    const keyup = (code: string): void => keyHandlers.get('keyup')!({ code, keyCode: 0, repeat: false });
    const finger = (id: number, x: number, y: number): FakePointer => ({
        id, x, y, downX: x, downY: y, isDown: true, primaryDown: true, wasCanceled: false,
    });
    const touch = (p: FakePointer): void => {
        if (!pointers.includes(p)) pointers.push(p);
        pointerHandlers.get('pointerdown')!(p);
    };
    const lift = (p: FakePointer): void => {
        p.isDown = false;
        p.primaryDown = false;
        pointerHandlers.get('pointerup')!(p);
    };
    const read = (raw: RawInput = controls.read()): ReadResult => arb.read(raw, FRAME);
    /** Starts the pause the way Game does: trigger arrives, then a frame applies it. */
    const startPause = (): void => {
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    };
    return {
        pause, controls, arb, keydown, keyup, finger, touch, lift, read, startPause,
        blur: () => gameEvents.emit('blur'), gameEvents, keyboard,
    };
};

describe('SceneInput with auto-pause: while running', () => {
    it('passes a fresh Space press and a tap through as before', () => {
        const t = setup();
        t.keydown('Space', 32);
        const raw = t.controls.read();
        expect(raw.keys.has('Space')).toBe(true);
        expect(raw.pressedKeys.has('Space')).toBe(true);
        expect(t.read(raw).move).toEqual({ left: false, right: false, jump: true });

        const p = t.finger(1, 180, 300);
        t.touch(p);
        const down = t.controls.read();
        expect(down.pointerPressed).toBe(true);
        expect(down.pressPoints).toHaveLength(1);
        t.lift(p);
        const tap = t.read();
        expect(tap.move.jump).toBe(true); // the tap's jump pulse
    });

    it('ignores auto-repeat as before', () => {
        const t = setup();
        t.keydown('Space', 32, true);
        const raw = t.controls.read();
        expect(raw.keys.size).toBe(0);
        expect(raw.pressedKeys.size).toBe(0);
        expect(t.read(raw).move).toEqual({ left: false, right: false, jump: false });
    });

    it('keeps the held-key clearing on blur', () => {
        const t = setup();
        t.keydown('Space', 32);
        expect(t.controls.read().keys.has('Space')).toBe(true);
        t.blur();
        expect(t.controls.read().keys.has('Space')).toBe(false);
        expect(t.gameEvents.count('blur')).toBe(1);
    });
});

describe('SceneInput with auto-pause: resuming with the keyboard', () => {
    it.each([['Space', 'Space', 32], ['Enter', 'Enter', 13]] as const)(
        'resumes on a fresh %s press and does not let that press reach the game',
        (_name, code, keyCode) => {
            const t = setup();
            t.startPause();
            t.keydown(code, keyCode);
            expect(t.pause.frame(FRAME_MS)).toBeGreaterThan(0); // resumed
            const raw = t.controls.read();
            expect(raw.keys.size).toBe(0);
            expect(raw.pressedKeys.size).toBe(0);
            expect(t.read(raw).move).toEqual({ left: false, right: false, jump: false });

            // Releasing and pressing Space again while running is a normal jump.
            if (code === 'Space') {
                t.keyup(code);
                t.keydown(code, keyCode);
                expect(t.read().move.jump).toBe(true);
            }
        },
    );

    it('does not resume on arrows or other game keys, and keeps them out of the game', () => {
        const t = setup();
        t.startPause();
        t.keydown('ArrowLeft', 37);
        t.keydown('ArrowUp', 38);
        t.keydown('KeyR', 82);
        t.keydown('KeyX', 88);
        expect(t.pause.frame(FRAME_MS)).toBe(0);
        expect(t.pause.isPaused).toBe(true);
        const raw = t.controls.read();
        expect(raw.keys.size).toBe(0);
        expect(raw.pressedKeys.size).toBe(0);
        expect(t.read(raw).move).toEqual({ left: false, right: false, jump: false });
    });

    it('does not resume on auto-repeat of a Space held through the pause; a fresh press does', () => {
        const t = setup();
        t.keydown('Space', 32); // held while running
        t.startPause();
        t.blur(); // the trigger's blur clears the held key
        t.keydown('Space', 32, true); // auto-repeat arriving while paused
        expect(t.pause.frame(FRAME_MS)).toBe(0);
        expect(t.pause.isPaused).toBe(true);
        t.keyup('Space');
        t.keydown('Space', 32); // pressed again after the pause began
        expect(t.pause.frame(FRAME_MS)).toBeGreaterThan(0);
        const raw = t.controls.read();
        expect(raw.keys.size).toBe(0);
        expect(t.read(raw).move.jump).toBe(false);
    });

    it('takes a press in the frame of the trigger without letting it resume', () => {
        const t = setup();
        t.pause.trigger();
        t.keydown('Space', 32); // pause takes it, but the pause has not started yet: no resume
        expect(t.pause.frame(FRAME_MS)).toBe(0);
        expect(t.pause.isPaused).toBe(true);
        expect(t.controls.read().keys.size).toBe(0);
        expect(t.pause.frame(FRAME_MS)).toBe(0);
    });
});

describe('SceneInput with auto-pause: resuming with a tap or click', () => {
    it('resumes on a tap and leaves no press, point or quick tap for the game', () => {
        const t = setup();
        t.startPause();
        const p = t.finger(1, 180, 300);
        t.touch(p); // taken by the pause: not latched
        t.lift(p); // and its release is not a quick tap
        expect(t.pause.frame(FRAME_MS)).toBeGreaterThan(0); // resumed
        const raw = t.controls.read();
        expect(raw.pointerPressed).toBe(false);
        expect(raw.pressPoints).toHaveLength(0);
        expect(raw.quickTaps).toHaveLength(0);
        expect(t.read(raw)).toEqual({ move: { left: false, right: false, jump: false }, stick: null });
    });

    it('ignores a finger held through the resume frame and the sideways drag after it, until lifted', () => {
        const t = setup();
        t.startPause();
        const p = t.finger(1, 180, 300);
        t.touch(p); // the resume tap, held past the frame
        expect(t.pause.frame(FRAME_MS)).toBeGreaterThan(0);
        // Game.update, on the frame it resumes: held keys and fingers are ignored until released.
        t.arb.blockHeld(t.controls.read());
        let res = t.read();
        expect(res).toEqual({ move: { left: false, right: false, jump: false }, stick: null });
        p.x = 260; // dragging sideways as the stick would move
        res = t.read();
        expect(res).toEqual({ move: { left: false, right: false, jump: false }, stick: null });

        // After lifting, a new touch is an ordinary stick finger again.
        t.lift(p);
        t.read();
        const q = t.finger(2, 100, 400);
        t.touch(q);
        expect(t.read().stick).not.toBeNull();
        q.x = 130;
        expect(t.read().move.right).toBe(true);
    });

    it('does not resume on a tap made in the frame of the trigger', () => {
        const t = setup();
        t.pause.trigger();
        const p = t.finger(1, 180, 300);
        t.touch(p); // taken (not latched), but not a resume: the pause starts after it
        t.lift(p);
        expect(t.pause.frame(FRAME_MS)).toBe(0);
        expect(t.pause.isPaused).toBe(true);
        expect(t.controls.read().pressPoints).toHaveLength(0);
        expect(t.pause.frame(FRAME_MS)).toBe(0);
    });

    it('lets a later tap resume after one taken at the trigger', () => {
        const t = setup();
        t.pause.trigger();
        const first = t.finger(1, 180, 300);
        t.touch(first);
        t.lift(first);
        expect(t.pause.frame(FRAME_MS)).toBe(0);
        const second = t.finger(2, 180, 300);
        t.touch(second); // now paused: a real resume
        expect(t.pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(t.pause.isPaused).toBe(false);
        expect(t.read().move).toEqual({ left: false, right: false, jump: false });
    });
});
