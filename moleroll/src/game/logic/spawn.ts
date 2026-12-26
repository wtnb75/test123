// Spawning (docs/spec.md "ルール" 出現判定・出現の選び方).
import { BACK_SPAWN_RATIO, CLOCK_RATE, HOLE_SPACING, SPAWN_INTERVAL_SEC, type StageParams } from '../params';
import { isHiddenSide, type Mat3 } from './math';
import type { Kind } from './pop';
import type { Hole } from './shape';

export interface SpawnPick {
    hole: Hole;
    kind: Kind;
    decoy: boolean;
}

/**
 * Picks the hole and kind of a new Pop, or null when no hole is free (then no random number is drawn).
 * Otherwise draws: (0) clock or not, only while no clock is out, (a) back side or visible side, (b) the hole
 * among that side's free holes (all free holes when that side has none), (c) cat or mole, and (d) only for a
 * cat, decoy or not. A clock skips (c) and (d): three draws for a clock, four for a mole and five for a cat
 * (one fewer each while a clock is out).
 */
export function pickSpawn(
    holes: readonly Hole[],
    occupied: ReadonlySet<number>,
    m: Mat3,
    rng: () => number,
    stage: Pick<StageParams, 'catRatio' | 'decoyRatio'>,
    clockOut: boolean,
): SpawnPick | null {
    const free = holes.filter((h) => !occupied.has(h.id));
    if (free.length === 0) return null;
    const clock = !clockOut && rng() < CLOCK_RATE;
    const wantBack = rng() < BACK_SPAWN_RATIO;
    const side = free.filter((h) => isHiddenSide(m, h) === wantBack);
    const pool = side.length > 0 ? side : free;
    const hole = pool[Math.floor(rng() * pool.length)];
    if (clock) return { hole, kind: 'clock', decoy: false };
    const kind: Kind = rng() < stage.catRatio ? 'cat' : 'mole';
    const decoy = kind === 'cat' && rng() < stage.decoyRatio;
    return { hole, kind, decoy };
}

/** Holes of the same face one hole spacing apart (no diagonals). */
function isAdjacent(a: Hole, b: Hole): boolean {
    if (a.faceIndex !== b.faceIndex || a.id === b.id) return false;
    const [dx, dy, dz] = [0, 1, 2].map((i) => a.center[i] - b.center[i]);
    return Math.abs(Math.hypot(dx, dy, dz) - HOLE_SPACING) < 1e-6;
}

/**
 * The pairs of free holes that make a connected triple with `anchor` (the anchor at an end or in the middle),
 * each pair in id order, the list sorted by those ids.
 */
function comboPartners(holes: readonly Hole[], anchor: Hole, occupied: ReadonlySet<number>): Hole[][] {
    const free = holes.filter((h) => !occupied.has(h.id));
    const pairs = new Map<string, Hole[]>();
    for (const a of free.filter((h) => isAdjacent(anchor, h))) {
        for (const b of free) {
            if (b.id === anchor.id || b.id === a.id) continue;
            if (!isAdjacent(anchor, b) && !isAdjacent(a, b)) continue;
            const pair = a.id < b.id ? [a, b] : [b, a];
            pairs.set(pair.map((h) => h.id).join(), pair);
        }
    }
    return [...pairs.values()].sort((p, q) => p[0].id - q[0].id || p[1].id - q[1].id);
}

/**
 * The combo lottery for a mole coming out in `anchor`: the two extra holes, or none. Draws nothing when no free
 * triple exists; otherwise one draw against `ratio`, and on success one more to choose the triple.
 */
export function pickCombo(
    holes: readonly Hole[],
    anchor: Hole,
    occupied: ReadonlySet<number>,
    ratio: number,
    rng: () => number,
): readonly Hole[] {
    const pairs = comboPartners(holes, anchor, occupied);
    if (pairs.length === 0 || rng() >= ratio) return [];
    return pairs[Math.floor(rng() * pairs.length)];
}

export interface SpawnTick {
    timer: number;
    /** True when a Pop should come out now. */
    spawn: boolean;
}

/**
 * Counts the spawn timer down by dt. At or below 0 with a free slot it spawns (one per update) and restarts
 * at SPAWN_INTERVAL_SEC; without a free slot it keeps waiting (the timer stays at or below 0).
 */
export function tickSpawnTimer(timer: number, dt: number, activeCount: number, maxActive: number): SpawnTick {
    const next = timer - dt;
    if (next <= 0 && activeCount < maxActive) return { timer: SPAWN_INTERVAL_SEC, spawn: true };
    return { timer: next, spawn: false };
}
