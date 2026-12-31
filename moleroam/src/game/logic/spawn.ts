import { PARAMS } from '../params';
import { LANDSCAPE, type Layout } from './layout';

/**
 * A mole, a cat to avoid, a clock or a bomb (docs/spec/items.md: a clock adds time when hit, a bomb clears
 * the in-view pops) or a golden mole (docs/spec/golden-mole.md: stays up briefly and scores a fixed bonus).
 */
export type Kind = 'mole' | 'cat' | 'clock' | 'bomb' | 'golden';

export interface SpawnPlan {
    hole: number;
    kind: Kind;
    /** Start delay in ms before this pop begins telegraphing (sequence combo); absent means 0 (immediate). */
    delayMs?: number;
}

export interface RampPhase {
    /** Time between spawn checks while this phase runs. */
    intervalMs: number;
    /** Most pops (telegraph and up) that may exist at once. */
    maxActive: number;
}

/** The phase at game time `elapsedMs`: early, mid from `rampMidAtMs`, late from `rampLateAtMs` (docs/spec.md "ramp"). */
export const rampPhase = (elapsedMs: number): RampPhase => {
    if (elapsedMs >= PARAMS.rampLateAtMs) {
        return { intervalMs: PARAMS.spawnIntervalLateMs, maxActive: PARAMS.maxActiveLate };
    }
    if (elapsedMs >= PARAMS.rampMidAtMs) {
        return { intervalMs: PARAMS.spawnIntervalMidMs, maxActive: PARAMS.maxActiveMid };
    }
    return { intervalMs: PARAMS.spawnIntervalMs, maxActive: PARAMS.maxActive };
};

/** The two shares a stage changes (docs/spec/stages.md). */
export interface SpawnRates {
    friendRate: number;
    comboRate: number;
}

const BASE_RATES: SpawnRates = { friendRate: PARAMS.friendRate, comboRate: PARAMS.comboRate };

/** Time of the first spawn check, measured from the start of play. */
export const firstSpawnAt = (): number => PARAMS.firstSpawnDelayMs;

/** A spawn check is due once the game time reaches the scheduled time (at most one check per update). */
export const isSpawnDue = (elapsedMs: number, scheduledAt: number): boolean => elapsedMs >= scheduledAt;

/**
 * One update's worth of spawning: when a check is due, plan the spawn and schedule the next check from
 * now (never from the old schedule, and never more than one check per update, however big the time jump).
 */
export const stepSpawn = (
    elapsedMs: number,
    scheduledAt: number,
    usedHoles: readonly number[],
    rand: () => number,
    layout: Layout = LANDSCAPE,
    blocked: readonly number[] = [],
    rates: SpawnRates = BASE_RATES,
): { plan: SpawnPlan[]; scheduledAt: number } =>
    isSpawnDue(elapsedMs, scheduledAt)
        ? {
              plan: planSpawn(usedHoles, rand, layout, rampPhase(elapsedMs).maxActive, blocked, rates),
              scheduledAt: nextSpawnAt(elapsedMs),
          }
        : { plan: [], scheduledAt };

/** The next check is one interval after the check that just ran (the interval of that check's phase), whether or not it spawned. */
export const nextSpawnAt = (checkedAt: number): number => checkedAt + rampPhase(checkedAt).intervalMs;

/** Index into a list of `length` items from a random value in [0, 1) (1 is tolerated). */
const pick = (length: number, rand: () => number): number => Math.min(length - 1, Math.floor(rand() * length));

/** The holes around `hole` (8-neighbourhood), never outside the board of `layout` (landscape when omitted). */
export const neighborHoles = (hole: number, layout: Layout = LANDSCAPE): number[] => {
    const col = hole % layout.cols;
    const row = Math.floor(hole / layout.cols);
    const result: number[] = [];
    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            const c = col + dc;
            const r = row + dr;
            const inside = c >= 0 && c < layout.cols && r >= 0 && r < layout.rows;
            if (inside && (dr !== 0 || dc !== 0)) result.push(r * layout.cols + c);
        }
    }
    return result;
};

const freeHoles = (used: readonly number[], layout: Layout): number[] => {
    const taken = new Set(used);
    const free: number[] = [];
    for (let i = 0; i < layout.cols * layout.rows; i++) if (!taken.has(i)) free.push(i);
    return free;
};

/**
 * The kind of one spawned pop: a cat with the given `friendRate`; otherwise one more draw decides a clock with
 * `itemRate` (docs/spec/items.md); otherwise one more decides a bomb with `bombRate` (docs/spec/items.md);
 * otherwise one more decides a golden mole with `goldenRate` (docs/spec/golden-mole.md), else a mole. Each later
 * draw happens only for a pop the earlier ones did not take, right after it: cat draw, clock draw, bomb draw,
 * golden draw, then the next pop.
 */
const toKind = (rand: () => number, friendRate: number): Kind => {
    if (rand() < friendRate) return 'cat';
    if (rand() < PARAMS.itemRate) return 'clock';
    if (rand() < PARAMS.bombRate) return 'bomb';
    return rand() < PARAMS.goldenRate ? 'golden' : 'mole';
};

/**
 * Whether a freshly spawned pop is a decoy (a cat that also gets a direction arrow). Drawn once at spawn,
 * after the whole spawn plan is made, from the same random source: only cats draw (a mole never does),
 * and a cat is a decoy when the value is below `decoyRate`.
 */
export const rollDecoy = (kind: Kind, rand: () => number): boolean => kind === 'cat' && rand() < PARAMS.decoyRate;

export interface DecoyPlan extends SpawnPlan {
    decoy: boolean;
}

/**
 * The decoy rolls for a finished spawn plan: one draw per cat, in plan order, none for moles. Taking the
 * plan keeps the rule "roll after the whole plan, from the same random source" in the signature.
 */
export const rollDecoys = (plan: readonly SpawnPlan[], rand: () => number): DecoyPlan[] =>
    plan.map((p) => ({ ...p, decoy: rollDecoy(p.kind, rand) }));

/** Anchor hole plus free neighbours, at most `comboSize` holes in all. */
const comboHoles = (free: readonly number[], rand: () => number, layout: Layout): number[] => {
    const anchor = free[pick(free.length, rand)];
    const near = neighborHoles(anchor, layout).filter((h) => free.includes(h));
    const holes = [anchor];
    while (holes.length < PARAMS.comboSize && near.length > 0) {
        holes.push(near.splice(pick(near.length, rand), 1)[0]);
    }
    return holes;
};

/** The five combo shapes (docs/spec/combo-patterns.md). */
export type ComboPattern = 'cluster' | 'line' | 'surround' | 'distant' | 'sequence';

/**
 * The pattern for a random value in [0, 1): `r` times the weight total picks cluster, line, surround, distant,
 * then sequence. Sequence is left out of the total when no straight run is free (`hasSequence` false), so the
 * type is never picked when it cannot be laid out.
 */
export const pickComboPattern = (r: number, hasSequence = true): ComboPattern => {
    const cluster = PARAMS.comboWeightCluster;
    const line = cluster + PARAMS.comboWeightLine;
    const surround = line + PARAMS.comboWeightSurround;
    const distant = surround + PARAMS.comboWeightDistant;
    const total = hasSequence ? distant + PARAMS.comboWeightSequence : distant;
    const x = r * total;
    if (x < cluster) return 'cluster';
    if (x < line) return 'line';
    if (x < surround) return 'surround';
    if (x < distant) return 'distant';
    return hasSequence ? 'sequence' : 'distant';
};

/** Line directions as (column, row) steps: right, down, down-right, down-left. */
const LINE_STEPS: readonly (readonly [number, number])[] = [
    [1, 0],
    [0, 1],
    [1, 1],
    [-1, 1],
];
const LINE_LENGTH = 3;

/**
 * Every straight run of three holes that lies inside the board and is entirely free, ordered by start hole
 * and then by direction (right, down, down-right, down-left); each run runs from its start to its end.
 */
export const lineCandidates = (free: readonly number[], layout: Layout = LANDSCAPE): number[][] => {
    const freeSet = new Set(free);
    const runs: number[][] = [];
    for (let start = 0; start < layout.cols * layout.rows; start++) {
        const col = start % layout.cols;
        const row = Math.floor(start / layout.cols);
        for (const [dc, dr] of LINE_STEPS) {
            const run: number[] = [];
            for (let i = 0; i < LINE_LENGTH; i++) {
                const c = col + dc * i;
                const r = row + dr * i;
                if (c < 0 || c >= layout.cols || r < 0 || r >= layout.rows) break;
                run.push(r * layout.cols + c);
            }
            if (run.length === LINE_LENGTH && run.every((h) => freeSet.has(h))) runs.push(run);
        }
    }
    return runs;
};

/** Three moles on one run: one draw picks the run (start to end), no kind draws. */
const linePlan = (runs: readonly number[][], rand: () => number): SpawnPlan[] =>
    runs[pick(runs.length, rand)].map((hole) => ({ hole, kind: 'mole' as const }));

/** Three moles on one run, started `comboSequenceDelayMs` apart in run order; one draw picks the run, no kind draws. */
const sequencePlan = (runs: readonly number[][], rand: () => number): SpawnPlan[] =>
    runs[pick(runs.length, rand)].map((hole, i) => ({
        hole,
        kind: 'mole' as const,
        delayMs: i * PARAMS.comboSequenceDelayMs,
    }));

/** Distance between two holes in grid cells (column and row differences), independent of the board size. */
const cellDistance = (a: number, b: number, layout: Layout): number => {
    const dc = (a % layout.cols) - (b % layout.cols);
    const dr = Math.floor(a / layout.cols) - Math.floor(b / layout.cols);
    return Math.hypot(dc, dr);
};

/**
 * Every pair [a, b] (a < b) of free holes at least `comboDistantMinCells` apart on the grid, ordered by `a`
 * and then by `b`.
 */
export const distantCandidates = (free: readonly number[], layout: Layout = LANDSCAPE): number[][] => {
    const holes = [...free].sort((a, b) => a - b);
    const pairs: number[][] = [];
    for (let i = 0; i < holes.length; i++) {
        for (let j = i + 1; j < holes.length; j++) {
            if (cellDistance(holes[i], holes[j], layout) >= PARAMS.comboDistantMinCells) pairs.push([holes[i], holes[j]]);
        }
    }
    return pairs;
};

/** Two moles at two free holes far enough apart: one draw picks the pair, no kind draws. Null when no pair exists. */
const distantPlan = (free: readonly number[], rand: () => number, layout: Layout): SpawnPlan[] | null => {
    const pairs = distantCandidates(free, layout);
    if (pairs.length === 0) return null;
    return pairs[pick(pairs.length, rand)].map((hole) => ({ hole, kind: 'mole' as const }));
};

/** A mole at a free anchor with cats on free neighbours (comboSize - 1 of them at most); no kind draws. */
const surroundPlan = (free: readonly number[], rand: () => number, layout: Layout): SpawnPlan[] => {
    const holes = comboHoles(free, rand, layout);
    return holes.map((hole, i) => ({ hole, kind: i === 0 ? ('mole' as const) : ('cat' as const) }));
};

/** The kind-rolled plan of the cluster combo (the original combo). */
const clusterPlan = (free: readonly number[], rand: () => number, layout: Layout, friendRate: number): SpawnPlan[] =>
    comboHoles(free, rand, layout).map((hole) => ({ hole, kind: toKind(rand, friendRate) }));

/**
 * A combo spawn: the pattern draw, then that pattern's draws. Sequence is only in the draw when a free run
 * exists; a line or distant with no candidate becomes a cluster.
 */
const comboPlan = (free: readonly number[], rand: () => number, layout: Layout, friendRate: number): SpawnPlan[] => {
    const runs = lineCandidates(free, layout);
    const pattern = pickComboPattern(rand(), runs.length > 0);
    if (pattern === 'line') return runs.length > 0 ? linePlan(runs, rand) : clusterPlan(free, rand, layout, friendRate);
    if (pattern === 'sequence') return sequencePlan(runs, rand);
    if (pattern === 'surround') return surroundPlan(free, rand, layout);
    if (pattern === 'distant') return distantPlan(free, rand, layout) ?? clusterPlan(free, rand, layout, friendRate);
    return clusterPlan(free, rand, layout, friendRate);
};

/**
 * What to spawn at one spawn check, given the holes in use (telegraph and up pops; they count toward the room) and
 * the `blocked` holes (closed or still opening, docs/spec/moving-holes.md; they only leave the choice).
 * Random draws in order: combo roll (only when there is room for a combo), then for a combo the pattern draw and
 * that pattern's draws (docs/spec/combo-patterns.md). Cluster and normal spawns draw the anchor/hole, neighbour
 * holes, then per spawned pop its kind roll, a clock roll for a non-cat, a bomb roll for a non-cat non-clock and a
 * golden roll for a non-cat non-clock non-bomb after it (see toKind).
 */
export const planSpawn = (
    usedHoles: readonly number[],
    rand: () => number,
    layout: Layout = LANDSCAPE,
    maxActive: number = PARAMS.maxActive,
    blocked: readonly number[] = [],
    rates: SpawnRates = BASE_RATES,
): SpawnPlan[] => {
    const room = maxActive - usedHoles.length;
    const free = freeHoles(blocked.length > 0 ? [...usedHoles, ...blocked] : usedHoles, layout);
    if (room <= 0 || free.length === 0) return [];
    const combo = room >= PARAMS.comboSize && rand() < rates.comboRate;
    if (combo) return comboPlan(free, rand, layout, rates.friendRate);
    return [{ hole: free[pick(free.length, rand)], kind: toKind(rand, rates.friendRate) }];
};
