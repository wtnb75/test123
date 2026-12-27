// The Title's fixed demo (docs/spec/title-demo.md): a cube turning slowly while moles pop out and get hit.
// Pure and deterministic: the same elapsed time always gives the same frame, and the show repeats every cycle.
import type { DemoGame, DemoOptions } from 'title-demo';
import {
    DEMO_CYCLE_SEC,
    DEMO_FADE_MS,
    DEMO_SPIN_RAD_PER_SEC,
    DEMO_TILT_X,
    DEMO_TURN_Y,
    DEMO_WAIT_MS,
    HIT_RING_SEC,
    LIFE_SEC,
    POP_IN_SEC,
} from '../params';
import { popScreen } from './hit';
import { mul, rotX, rotY, type Mat3, type Point } from './math';
import type { Pop } from './pop';
import { buildCube } from './shape';

const CUBE = buildCube();
const CYCLE_MS = DEMO_CYCLE_SEC * 1000;

/** One scheduled mole: its hole, when it comes out, and when it is hit (null: it retracts by itself). */
export interface DemoShow {
    readonly startSec: number;
    readonly hitSec: number | null;
    readonly hole: number;
}

/** The fixed show of docs/spec/title-demo.md "デモの手順". Every hole faces the camera through its life. */
export const DEMO_SHOW: readonly DemoShow[] = [
    { startSec: 0.3, hitSec: 1.1, hole: 40 },
    { startSec: 2.0, hitSec: 3.3, hole: 13 },
    { startSec: 3.8, hitSec: 5.1, hole: 49 },
    { startSec: 5.6, hitSec: 6.9, hole: 4 },
    { startSec: 7.5, hitSec: null, hole: 3 },
    { startSec: 10.0, hitSec: 10.8, hole: 40 },
    { startSec: 11.1, hitSec: 11.7, hole: 43 },
];

/** A hit ring on screen, `progress` 0..1 through HIT_RING_SEC. */
export interface DemoRing {
    readonly x: number;
    readonly y: number;
    readonly progress: number;
}

export interface DemoFrame {
    readonly rot: Mat3;
    readonly pops: Pop[];
    readonly rings: DemoRing[];
    readonly elapsed: number;
}

/** The cube's pose at `seconds` into the run (one full turn per cycle). */
export function demoRotationAt(seconds: number): Mat3 {
    return mul(rotX(DEMO_TILT_X), rotY(DEMO_TURN_Y + DEMO_SPIN_RAD_PER_SEC * seconds));
}

/** What the Title shows at `elapsedMs` into the run; repeats with DEMO_CYCLE_SEC (negative wraps around). */
export function demoAt(elapsedMs: number, origin: Point): DemoFrame {
    const tMs = ((elapsedMs % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
    const t = tMs / 1000;
    const rot = demoRotationAt(t);
    const pops: Pop[] = [];
    const rings: DemoRing[] = [];
    for (const show of DEMO_SHOW) {
        const hole = CUBE.holes[show.hole];
        const end = show.hitSec ?? show.startSec + LIFE_SEC;
        if (t >= show.startSec && t < end) {
            pops.push({ hole, kind: 'mole', decoy: false, age: t - show.startSec });
        }
        if (show.hitSec !== null) {
            const age = t - show.hitSec;
            if (age >= 0 && age < HIT_RING_SEC) {
                const atHit: Pop = { hole, kind: 'mole', decoy: false, age: POP_IN_SEC };
                const pos = popScreen(atHit, demoRotationAt(show.hitSec), origin);
                rings.push({ x: pos.x, y: pos.y, progress: age / HIT_RING_SEC });
            }
        }
    }
    return { rot, pops, rings, elapsed: t };
}

/** The shared TitleDemoRunner game: waits, one no-op action, then fades the show for a new run. */
export const TITLE_DEMO_GAME: DemoGame<number, number, undefined> = {
    start: () => 0,
    plan: () => [0],
    play: () => ({ moved: true, roundDone: true, detail: undefined }),
};

export const TITLE_DEMO_OPTIONS: DemoOptions = {
    rounds: 1,
    timing: { stepMs: DEMO_WAIT_MS, waitMs: DEMO_WAIT_MS, fadeMs: DEMO_FADE_MS },
};
