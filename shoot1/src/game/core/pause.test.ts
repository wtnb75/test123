import { describe, expect, it } from 'vitest';
import { bindPauseTriggers } from 'pause';
import { JoystickInput, MoveKeys } from './input';
import {
    createPause, gameKeyDown, MINE_KEY_CODES, pauseKeyDown, acceptPointerDown, RESUME_KEY_CODES,
    rotatePromptChanged
} from './pause';
import { GAME_HEIGHT, GAME_WIDTH, MAX_DT, PLAYER_RADIUS, PLAYER_SPEED } from './constants';
import {
    createFieldState, stepField, type FieldState
} from './field';
import {
    addMineAt, createMinefield, stepMinefield, type Minefield
} from './minefield';
import { addExplosionScore, createScoreState, totalScore, type ScoreState } from './score';

// Expected values are worked out by hand from docs/spec/pause.md.
const FRAME_MS = 16;
const SPACE = 32;
const ENTER = 13;
const Z = 90;
const X = 88;
const R = 82;
const LEFT = 37;
const RIGHT = 39;
const UP = 38;
const DOWN = 40;
const W = 87;
const A = 65;
const S = 83;
const D = 68;
const JOYSTICK_DEADZONE = 8;
const JOYSTICK_RADIUS = 56;

/** A pause that has already been triggered and applied (the Game is paused). */
function paused() {
    const pause = createPause();
    pause.trigger();
    pause.frame(FRAME_MS);
    return pause;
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
            }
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
                }
            }
        }
    };
    return {
        scene,
        emit(event: string) {
            for (const fn of [...(gameHandlers.get(event) ?? [])]) fn();
        },
        shutdown() {
            for (const fn of shutdownHandlers.splice(0)) fn();
        }
    };
}

describe('createPause (docs/spec/pause.md)', () => {
    it('gives 0 s while paused and caps a frame at MAX_DT (0.05 s)', () => {
        expect(MAX_DT).toBe(0.05);
        expect(paused().frame(1000)).toBe(0);
        expect(createPause().frame(1000)).toBe(MAX_DT);
        expect(createPause().frame(FRAME_MS)).toBeCloseTo(0.016, 9);
    });

    it('is set to resume on Space and Enter only', () => {
        expect(RESUME_KEY_CODES).toEqual([SPACE, ENTER]);
        expect(MINE_KEY_CODES).toEqual([SPACE, Z]);
    });

    it('pauses on hidden and blur, and stops listening when the scene shuts down', () => {
        for (const trigger of ['hidden', 'blur']) {
            const pause = createPause();
            const fake = fakeScene();
            bindPauseTriggers(fake.scene, pause);
            fake.emit(trigger);
            expect(pause.frame(FRAME_MS)).toBe(0);
            expect(pause.isPaused).toBe(true);
            // Shut down: the trigger listener goes with the scene.
            fake.shutdown();
        }

        const pause = createPause();
        const fake = fakeScene();
        bindPauseTriggers(fake.scene, pause);
        fake.shutdown();
        fake.emit('hidden');
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });

    it('pauses once when hidden and blur both arrive, and one resume returns to play', () => {
        const pause = createPause();
        pause.trigger();
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.acceptKeyDown(SPACE, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });

    it.each([
        ['Space', SPACE],
        ['Enter', ENTER]
    ])('resumes on a fresh press of %s', (_name, code) => {
        const pause = paused();
        expect(pause.acceptKeyDown(code, false)).toBe(false); // the pause takes it, no game action
        expect(pause.isPaused).toBe(true); // from the next frame
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it.each([
        ['ArrowLeft', LEFT],
        ['ArrowRight', RIGHT],
        ['ArrowUp', UP],
        ['ArrowDown', DOWN],
        ['W', W],
        ['A', A],
        ['S', S],
        ['D', D],
        ['Z', Z],
        ['X', X],
        ['R', R]
    ])('does not resume on %s', (_name, code) => {
        const pause = paused();
        expect(pause.acceptKeyDown(code, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('does not resume on an auto-repeat of Space or Enter', () => {
        const pause = paused();
        pause.acceptKeyDown(SPACE, true);
        pause.acceptKeyDown(ENTER, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('does not resume on a key held from before the pause; releasing and pressing again does', () => {
        const pause = createPause();
        expect(pause.acceptKeyDown(SPACE, false)).toBe(true); // held before the pause
        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        pause.acceptKeyDown(SPACE, true); // auto-repeat of the held key
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        pause.acceptKeyDown(SPACE, false); // pressed again after the pause began
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(pause.isPaused).toBe(false);
    });

    it('resumes on a tap while paused; a tap while playing is not taken', () => {
        const pause = paused();
        expect(pause.acceptPointerDown()).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
        expect(pause.acceptPointerDown()).toBe(true);
    });

    it('does not resume on a press made before the trigger or in its frame', () => {
        const before = createPause();
        before.acceptPointerDown();
        before.trigger();
        expect(before.frame(FRAME_MS)).toBe(0);
        expect(before.frame(FRAME_MS)).toBe(0);
        expect(before.isPaused).toBe(true);

        const sameFrame = createPause();
        sameFrame.trigger();
        expect(pauseKeyDown(sameFrame, SPACE, false)).toBe(false);
        expect(sameFrame.acceptPointerDown()).toBe(false);
        expect(sameFrame.frame(FRAME_MS)).toBe(0);
        expect(sameFrame.frame(FRAME_MS)).toBe(0);
        expect(sameFrame.isPaused).toBe(true);
    });

    it('does not resume when only the page becomes visible again', () => {
        const pause = paused();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('takes only one resume for several resume presses in the same frame', () => {
        const pause = paused();
        pause.acceptKeyDown(SPACE, false);
        pause.acceptKeyDown(ENTER, false);
        expect(pause.acceptPointerDown()).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
    });
});

/** The pure game loop of docs/spec/pause.md: pause -> time -> field -> mines -> score. */
interface Run {
    field: FieldState;
    minefield: Minefield;
    score: ScoreState;
    pause: ReturnType<typeof createPause>;
    keys: MoveKeys;
    stick: JoystickInput;
    elapsedMs: number;
    px: number;
    py: number;
    rand: () => number;
}

function createRun(seed = 7): Run {
    let state = seed;
    const rand = () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
    return {
        field: createFieldState(),
        minefield: createMinefield(),
        score: createScoreState(),
        pause: createPause(),
        keys: new MoveKeys(),
        stick: new JoystickInput(),
        elapsedMs: 0,
        px: GAME_WIDTH / 2,
        py: GAME_HEIGHT - 80,
        rand
    };
}

/** One Game update; while paused nothing advances and nothing is drawn or scored. */
function stepFrame(run: Run, deltaMs = FRAME_MS): number {
    const dt = run.pause.frame(deltaMs);
    if (run.pause.pausedThisFrame) {
        run.keys.clear();
        run.stick.clear();
    }
    if (run.pause.isPaused) return dt;
    run.elapsedMs += dt * 1000;
    const elapsedSec = run.elapsedMs / 1000;
    const vel = run.stick.active
        ? run.stick.velocity(JOYSTICK_DEADZONE, JOYSTICK_RADIUS, PLAYER_SPEED)
        : run.keys.velocity(PLAYER_SPEED);
    run.px = Math.max(PLAYER_RADIUS, Math.min(GAME_WIDTH - PLAYER_RADIUS, run.px + vel.x * dt));
    run.py = Math.max(PLAYER_RADIUS, Math.min(GAME_HEIGHT - PLAYER_RADIUS, run.py + vel.y * dt));
    stepField(run.field, {
        dt, elapsedSec, playerX: run.px, playerY: run.py, rand: run.rand
    }, () => false);
    const mineStep = stepMinefield(run.minefield, run.field, {
        dt, playerX: run.px, playerY: run.py
    }, {
        playerTouchActive: () => false,
        onTouchBurst: () => false
    });
    for (const ex of mineStep.explosions) addExplosionScore(run.score, ex);
    return dt;
}

const snapshot = (run: Run) => JSON.stringify({
    elapsedMs: run.elapsedMs,
    score: totalScore(run.score, run.elapsedMs),
    formationTimer: run.field.formationTimer,
    soloSpawnedCount: run.field.soloSpawnedCount,
    enemies: run.field.enemies.map((e) => [e.kind, e.x, e.y, e.vx, e.vy, e.fireTimer, e.bulletType]),
    bullets: run.field.bullets.map((b) => [b.x, b.y, b.vx, b.vy, b.type]),
    mines: run.minefield.mines.map((m) => [m.x, m.y, m.age])
});

describe('time while paused', () => {
    it('stops elapsed time, enemies, bullets, spawns, mines and survival score', () => {
        const run = createRun();
        addMineAt(run.minefield, 80, 300);
        for (let i = 0; i < 20; i += 1) stepFrame(run);
        const mine = run.minefield.mines[0];
        mine.age = 9.9; // one resumed frame later it would time out
        const before = snapshot(run);
        expect(run.field.enemies.length).toBeGreaterThan(0);

        run.pause.trigger();
        for (let i = 0; i < 600; i += 1) expect(stepFrame(run)).toBe(0);

        expect(snapshot(run)).toBe(before);
        expect(totalScore(run.score, run.elapsedMs)).toBe(JSON.parse(before).score);
        expect(run.minefield.mines).toHaveLength(1);
        expect(run.minefield.mines[0].age).toBe(9.9);

        run.pause.acceptPointerDown();
        expect(stepFrame(run)).toBeCloseTo(0.016, 9);
        expect(run.elapsedMs).toBeCloseTo(20 * 16 + 16, 6);
        expect(run.minefield.mines[0].age).toBeCloseTo(9.916, 9);
        for (let i = 0; i < 10; i += 1) stepFrame(run);
        expect(run.minefield.mines).toHaveLength(0); // the timeout still comes, just later
    });

    it('keeps the 60 s tough-enemy check frozen while paused and runs it once 60 s of play is reached', () => {
        const run = createRun(7);
        run.elapsedMs = 59990; // 0.01 s before the first tough-enemy check
        run.pause.trigger();
        for (let i = 0; i < 600; i += 1) expect(stepFrame(run)).toBe(0);
        expect(run.elapsedMs).toBe(59990);
        expect(run.field.toughAttempts).toBe(0);
        expect(run.field.enemies.some((e) => e.kind === 'tough')).toBe(false);

        run.pause.acceptPointerDown();
        expect(stepFrame(run)).toBeCloseTo(0.016, 9); // 60.006 s of play
        expect(run.field.toughAttempts).toBe(1);
        expect(run.field.enemies.filter((e) => e.kind === 'tough')).toHaveLength(1);
    });

    it('plays the same run as without a pause, only later (same random numbers, same input)', () => {
        const frames = 400;
        const plain = createRun(7);
        addMineAt(plain.minefield, 80, 300);
        for (let i = 0; i < frames; i += 1) stepFrame(plain);

        const pausedRun = createRun(7);
        addMineAt(pausedRun.minefield, 80, 300);
        let played = 0;
        let idle = 0;
        for (let i = 0; played < frames; i += 1) {
            if (i === 100 || i === 300) pausedRun.pause.trigger();
            if (i === 250 || i === 320) expect(pausedRun.pause.acceptPointerDown()).toBe(false);
            const before = pausedRun.elapsedMs;
            const dt = stepFrame(pausedRun);
            if (dt === 0) {
                idle += 1;
                continue;
            }
            expect(pausedRun.elapsedMs).toBeGreaterThan(before);
            played += 1;
        }
        expect(idle).toBe(150 + 20);
        expect(plain.field.enemies.length).toBeGreaterThan(0);
        expect(snapshot(pausedRun)).toBe(snapshot(plain));
    });
});

describe('input while paused (docs/spec/pause.md)', () => {
    it('does not place a mine or move on the Space that resumes', () => {
        const run = createRun();
        const startX = run.px;
        run.keys.keyDown('right', false); // a direction held before the pause
        run.pause.trigger();
        expect(stepFrame(run)).toBe(0);
        expect(pauseKeyDown(run.pause, SPACE, false)).toBe(false); // taken to resume
        expect(stepFrame(run)).toBeCloseTo(0.016, 9);
        expect(run.pause.isPaused).toBe(false);
        expect(run.minefield.mines).toHaveLength(0);
        expect(run.px).toBe(startX);
    });

    it('does not place a mine or move on the Enter that resumes', () => {
        const run = createRun();
        const startX = run.px;
        run.keys.keyDown('left', false);
        run.pause.trigger();
        expect(stepFrame(run)).toBe(0);
        expect(pauseKeyDown(run.pause, ENTER, false)).toBe(false);
        expect(stepFrame(run)).toBeCloseTo(0.016, 9);
        expect(run.pause.isPaused).toBe(false);
        expect(run.minefield.mines).toHaveLength(0);
        expect(run.px).toBe(startX);
    });

    it('does not place a mine or move on the tap that resumes', () => {
        const run = createRun();
        const startX = run.px;
        run.keys.keyDown('right', false);
        run.stick.down(1, 100, 100);
        run.stick.move(1, 180, 100);
        run.pause.trigger();
        stepFrame(run);
        if (run.pause.acceptPointerDown()) run.stick.down(2, 100, 100); // the scene only starts a drag when not taken
        expect(run.stick.active).toBe(false);
        expect(stepFrame(run)).toBeCloseTo(0.016, 9);
        expect(run.minefield.mines).toHaveLength(0);
        expect(run.px).toBe(startX);
        expect(run.keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(run.stick.velocity(JOYSTICK_DEADZONE, JOYSTICK_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
    });

    it('places no mine on Space or Z while paused, and Z does not resume', () => {
        const run = createRun();
        run.pause.trigger();
        stepFrame(run);
        expect(pauseKeyDown(run.pause, Z, false)).toBe(false);
        expect(pauseKeyDown(run.pause, Z, true)).toBe(false);
        expect(pauseKeyDown(run.pause, SPACE, true)).toBe(false);
        expect(stepFrame(run)).toBe(0);
        expect(run.pause.isPaused).toBe(true);
        expect(run.minefield.mines).toHaveLength(0);
    });

    it('still places a mine on a fresh Z or Space while playing', () => {
        const pause = createPause();
        expect(pauseKeyDown(pause, Z, false)).toBe(true);
        expect(pauseKeyDown(pause, SPACE, false)).toBe(true);
        expect(pauseKeyDown(pause, Z, true)).toBe(false); // auto-repeat does not place a mine
        expect(pauseKeyDown(pause, ENTER, false)).toBe(false);
    });

    it('drops the joystick and arrow input in flight at the pause, and repeats do not bring it back', () => {
        const pause = createPause();
        const keys = new MoveKeys();
        const stick = new JoystickInput();
        keys.keyDown('right', false);
        stick.down(1, 100, 100);
        stick.move(1, 180, 100);
        expect(keys.velocity(PLAYER_SPEED).x).toBe(PLAYER_SPEED);
        expect(stick.velocity(JOYSTICK_DEADZONE, JOYSTICK_RADIUS, PLAYER_SPEED).x).toBe(PLAYER_SPEED);

        pause.trigger();
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.pausedThisFrame).toBe(true);
        keys.clear(); // what the Game does when pausedThisFrame
        stick.clear();
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(stick.velocity(JOYSTICK_DEADZONE, JOYSTICK_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });

        // Resume with a tap while the old finger is still down.
        expect(pause.acceptPointerDown()).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(stick.move(1, 160, 100)).toBe(false); // the old finger no longer steers
        keys.keyDown('right', true); // auto-repeat of the key held before the pause
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        expect(stick.velocity(JOYSTICK_DEADZONE, JOYSTICK_RADIUS, PLAYER_SPEED)).toEqual({ x: 0, y: 0 });

        // A fresh press and a finger put down again do move.
        keys.keyDown('right', false);
        expect(keys.velocity(PLAYER_SPEED).x).toBe(PLAYER_SPEED);
        expect(stick.down(2, 50, 50)).toBe(true);
        expect(stick.move(2, 130, 50)).toBe(true);
        expect(stick.velocity(JOYSTICK_DEADZONE, JOYSTICK_RADIUS, PLAYER_SPEED).x).toBe(PLAYER_SPEED);
    });

    it('ignores a movement key first pressed while paused until it is pressed again after resuming', () => {
        const pause = paused();
        const keys = new MoveKeys();
        const inputKey = (dir: 'left' | 'right' | 'up' | 'down', keyCode: number, repeat: boolean) => {
            if (pause.acceptKeyDown(keyCode, repeat)) keys.keyDown(dir, repeat);
        };
        inputKey('left', LEFT, false); // pressed while paused: the pause takes it, and it is no resume key
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        pause.acceptPointerDown();
        expect(pause.frame(FRAME_MS)).toBeGreaterThan(0);
        expect(keys.velocity(PLAYER_SPEED)).toEqual({ x: 0, y: 0 });
        inputKey('left', LEFT, false); // pressed again after resuming
        expect(keys.velocity(PLAYER_SPEED).x).toBe(-PLAYER_SPEED);
    });
});

describe('rotate notice (docs/spec/pause.md 停止のきっかけ)', () => {
    it('pauses the run when the notice appears', () => {
        const pause = createPause();
        rotatePromptChanged(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pause.frame(FRAME_MS)).toBe(0);
    });

    it.each([
        ['Space', SPACE],
        ['Enter', ENTER]
    ])('stays paused after rotating back and resumes on a fresh press of %s', (_name, code) => {
        const pause = createPause();
        rotatePromptChanged(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        rotatePromptChanged(pause, false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pauseKeyDown(pause, code, false)).toBe(false); // taken to resume, no mine
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('stays paused after rotating back and resumes on a tap', () => {
        const pause = createPause();
        rotatePromptChanged(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        rotatePromptChanged(pause, false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(acceptPointerDown(pause, false)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('takes every key and tap while the notice is shown, without resuming', () => {
        const pause = createPause();
        rotatePromptChanged(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pauseKeyDown(pause, SPACE, false, true)).toBe(false);
        expect(pauseKeyDown(pause, ENTER, false, true)).toBe(false);
        expect(pauseKeyDown(pause, Z, false, true)).toBe(false);
        expect(gameKeyDown(pause, LEFT, false, true)).toBe(false);
        expect(acceptPointerDown(pause, true)).toBe(false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
    });

    it('resumes on a tap only after the notice goes away', () => {
        const pause = createPause();
        rotatePromptChanged(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(acceptPointerDown(pause, true)).toBe(false); // the notice takes the tap
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(acceptPointerDown(pause, false)).toBe(false); // the resume tap
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('does not let a key pressed under the notice resume it', () => {
        const pause = createPause();
        rotatePromptChanged(pause, true);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pauseKeyDown(pause, SPACE, false, true)).toBe(false); // ignored, not held for resume
        rotatePromptChanged(pause, false);
        expect(pause.frame(FRAME_MS)).toBe(0);
        expect(pause.isPaused).toBe(true);
        expect(pauseKeyDown(pause, SPACE, false, false)).toBe(false); // a fresh press now resumes
        expect(pause.frame(FRAME_MS)).toBeCloseTo(0.016, 9);
        expect(pause.isPaused).toBe(false);
    });

    it('leaves the game keys alone while playing and no notice is shown', () => {
        const pause = createPause();
        expect(gameKeyDown(pause, LEFT, false)).toBe(true);
        expect(gameKeyDown(pause, LEFT, true)).toBe(false); // auto-repeat is not a fresh press
        expect(pauseKeyDown(pause, SPACE, false)).toBe(true);
        expect(pauseKeyDown(pause, Z, false)).toBe(true);
        expect(pauseKeyDown(pause, ENTER, false)).toBe(false);
        expect(acceptPointerDown(pause, false)).toBe(true); // a play tap is not taken
        expect(pause.isPaused).toBe(false);
    });
});
