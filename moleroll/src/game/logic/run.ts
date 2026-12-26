// One play: the state of a run and its update order (docs/spec.md "Game の進行フェーズ").
import {
    CAT_PENALTY,
    CLOCK_BONUS_SEC,
    COMBO_SIZE,
    ENDING_SEC,
    FIRST_SPAWN_SEC,
    KEY_ROTATE_RAD_PER_SEC,
    LIFE_SEC,
    LOW_TIME_SECONDS,
    type StageParams,
} from '../params';
import { findHit, popScreen } from './hit';
import { spun, type Mat3, type Point } from './math';
import type { Kind, Pop } from './pop';
import type { Shape } from './shape';
import { pickCombo, pickSpawn, tickSpawnTimer } from './spawn';
import { normalizeStage, stageInitialRotation, stageParams } from './stage';

export type Phase = 'playing' | 'ending';
export type Outcome = 'clear' | 'fail';

export interface Run {
    /** Stage number (1-based) and its parameters. */
    stage: number;
    params: StageParams;
    rot: Mat3;
    pops: Pop[];
    /** Moles hit, minus cat penalties (never below 0). */
    progress: number;
    timeLeft: number;
    spawnTimer: number;
    phase: Phase;
    outcome: Outcome | null;
    endingLeft: number;
    /** Seconds played so far (advances in `playing` updates only); drives the arrow pulse. */
    elapsed: number;
}

export function createRun(stage = 1): Run {
    const s = normalizeStage(stage);
    const params = stageParams(s);
    return {
        stage: s,
        params,
        rot: stageInitialRotation(s),
        pops: [],
        progress: 0,
        timeLeft: params.timeLimitSec,
        spawnTimer: FIRST_SPAWN_SEC,
        phase: 'playing',
        outcome: null,
        endingLeft: ENDING_SEC,
        elapsed: 0,
    };
}

/** The new progress after hitting a Pop of `kind` (a clock leaves it unchanged). */
export function applyHit(progress: number, kind: Kind): number {
    if (kind === 'mole') return progress + 1;
    if (kind === 'cat') return Math.max(0, progress - CAT_PENALTY);
    return progress;
}

/** Clear wins over time-up (a hit that reaches the norma in the update where time runs out counts). */
export function evaluate(progress: number, timeLeft: number, norma: number): Outcome | null {
    if (progress >= norma) return 'clear';
    if (timeLeft <= 0) return 'fail';
    return null;
}

/** Seconds shown for the time left: rounded up, never below 0. */
export function displaySeconds(timeLeft: number): number {
    return Math.max(0, Math.ceil(timeLeft));
}

/** The time display is emphasised once the displayed seconds are at or below the limit. */
export function isLowTime(displayedSeconds: number): boolean {
    return displayedSeconds <= LOW_TIME_SECONDS;
}

/** Whether the low-time pulse plays on this change: each drop while the emphasis applies (a clock bonus raises the seconds). */
export function shouldPulseLowTime(previousSeconds: number, seconds: number): boolean {
    return previousSeconds >= 0 && seconds < previousSeconds && isLowTime(seconds);
}

/** Rotates by a drag or key increment; ignored outside `playing`. */
export function spin(run: Run, ay: number, ax: number): void {
    if (run.phase !== 'playing') return;
    run.rot = spun(run.rot, ay, ax);
}

export interface TapResult {
    kind: Kind;
    /** Where the Pop was on screen when hit (for the floating text). */
    at: Point;
}

/** A tap/click/Space at (x, y): hits at most one Pop. Returns what was hit, or null (a miss, or not playing). */
export function tap(run: Run, x: number, y: number, o: Point): TapResult | null {
    if (run.phase !== 'playing') return null;
    const i = findHit(run.pops, run.rot, x, y, o);
    if (i < 0) return null;
    const pop = run.pops[i];
    const at = popScreen(pop, run.rot, o);
    run.pops.splice(i, 1);
    run.progress = applyHit(run.progress, pop.kind);
    if (pop.kind === 'clock') run.timeLeft += CLOCK_BONUS_SEC;
    return { kind: pop.kind, at };
}

export interface KeyDir {
    /** -1 left, +1 right. */
    x: number;
    /** -1 up, +1 down. */
    y: number;
}

/** What one update did: nothing special, entered `ending` (see run.outcome), or finished `ending`. */
export type StepEvent = 'none' | 'ended' | 'finished';

/**
 * One update of dt seconds, after the inputs that arrived since the last one were applied:
 * (2) key rotation, (3) time and Pop ages, (4) outcome, (5) spawn. In `ending` only the countdown runs.
 */
export function step(run: Run, dt: number, keys: KeyDir, shape: Shape, rng: () => number): StepEvent {
    if (run.phase === 'ending') {
        run.endingLeft -= dt;
        return run.endingLeft <= 0 ? 'finished' : 'none';
    }
    run.elapsed += dt;
    const k = KEY_ROTATE_RAD_PER_SEC * dt;
    if (keys.x !== 0 || keys.y !== 0) run.rot = spun(run.rot, keys.x * k, keys.y * k);

    run.timeLeft -= dt;
    for (const p of run.pops) p.age += dt;
    for (let i = run.pops.length - 1; i >= 0; i--) {
        if (run.pops[i].age >= LIFE_SEC) run.pops.splice(i, 1);
    }

    run.outcome = evaluate(run.progress, run.timeLeft, run.params.norma);
    if (run.outcome) {
        run.phase = 'ending';
        run.pops = [];
        return 'ended';
    }

    const tick = tickSpawnTimer(run.spawnTimer, dt, run.pops.length, run.params.maxActive);
    run.spawnTimer = tick.timer;
    if (tick.spawn) spawn(run, shape, rng);
    return 'none';
}

/** One spawn: a single Pop, or a combo of moles when the pick is a mole and all of them fit under maxActive. */
function spawn(run: Run, shape: Shape, rng: () => number): void {
    const occupied = new Set(run.pops.map((p) => p.hole.id));
    const clockOut = run.pops.some((p) => p.kind === 'clock');
    const pick = pickSpawn(shape.holes, occupied, run.rot, rng, run.params, clockOut);
    if (!pick) return;
    const fits = run.params.maxActive - run.pops.length >= COMBO_SIZE;
    const extra =
        pick.kind === 'mole' && fits ? pickCombo(shape.holes, pick.hole, occupied, run.params.comboRatio, rng) : [];
    run.pops.push({ hole: pick.hole, kind: pick.kind, decoy: pick.decoy, age: 0 });
    for (const hole of extra) run.pops.push({ hole, kind: 'mole', decoy: false, age: 0 });
}
