// A simple bot that plays whole stages with the real run logic, to compare how hard the stages are
// (docs/spec/stages.md "ステージ 2〜8 の値の決め方", docs/spec/octahedron.md, docs/spec/dodecahedron.md).
// The measured clear rates are in the spec and the PR (run clearRate for each stage and skill).
import { describe, expect, it } from 'vitest';
import { HIT_MIN_POP_RATIO, POP_HEIGHT, type StageParams } from '../params';
import { isHiddenSide } from './math';
import { hasArrow } from './arrow';
import { popHeight, type Pop } from './pop';
import { applyHit, createRun, step, type KeyDir } from './run';
import { stageShape, STAGE_COUNT } from './stage';
import { seeded } from './testing';

/** How fast a player is: seconds to tap a Pop in view, and seconds to turn the cube to a hidden one. */
interface Skill {
    name: string;
    tapSec: number;
    turnSec: number;
}

export const SKILLS: Skill[] = [
    { name: 'slow', tapSec: 0.9, turnSec: 1.6 },
    { name: 'average', tapSec: 0.7, turnSec: 1.2 },
    { name: 'quick', tapSec: 0.5, turnSec: 0.9 },
    { name: 'expert', tapSec: 0.35, turnSec: 0.6 },
];

const DT = 1 / 60;
const NO_KEYS: KeyDir = { x: 0, y: 0 };

interface Job {
    pop: Pop;
    hidden: boolean;
    /** Time (s) when the cube has been turned and the Pop is seen (hidden Pops only). */
    seenAt: number;
    doneAt: number;
}

/** Plays one run of a stage; returns whether it was cleared. The cube stays at its first pose; the bot's turning is a delay. */
export function playStage(stage: number, skill: Skill, seed: number, override?: StageParams): boolean {
    const rng = seeded(seed);
    const run = createRun(stage);
    if (override) {
        run.params = override;
        run.timeLeft = override.timeLimitSec;
    }
    let now = 0;
    let job: Job | null = null;
    while (run.phase === 'playing' && now < 200) {
        if (job && now >= job.seenAt && job.hidden && job.pop.kind === 'cat') job = null; // saw a decoy: give up
        if (job && now >= job.doneAt) {
            const i = run.pops.indexOf(job.pop);
            const out = popHeight(job.pop.age) >= POP_HEIGHT * HIT_MIN_POP_RATIO;
            if (i >= 0 && out) {
                run.pops.splice(i, 1);
                run.progress = applyHit(run.progress, job.pop.kind);
            }
            job = null;
        }
        if (!job) job = pickJob(run.pops, run.rot, skill, now);
        step(run, DT, NO_KEYS, stageShape(stage), rng);
        now += DT;
    }
    return run.outcome === 'clear';
}

function pickJob(pops: Pop[], rot: ReturnType<typeof createRun>['rot'], skill: Skill, now: number): Job | null {
    let best: Job | null = null;
    let bestLeft = Infinity;
    for (const pop of pops) {
        const hidden = isHiddenSide(rot, pop.hole);
        // The bot ignores clocks. A visible cat is seen as a cat; a hidden cat without an arrow is never looked for.
        if (pop.kind === 'clock') continue;
        if (pop.kind === 'cat' && (!hidden || !hasArrow(pop, rot))) continue;
        if (hidden && !hasArrow(pop, rot)) continue;
        const cost = hidden ? skill.turnSec + skill.tapSec : skill.tapSec;
        const left = 2.2 - pop.age;
        if (left < cost + 0.05 || left >= bestLeft) continue;
        bestLeft = left;
        best = {
            pop,
            hidden,
            seenAt: now + (hidden ? skill.turnSec : 0),
            doneAt: now + cost,
        };
    }
    return best;
}

export function clearRate(stage: number, skill: Skill, runs: number, override?: StageParams): number {
    let cleared = 0;
    for (let seed = 1; seed <= runs; seed++) if (playStage(stage, skill, seed * 7919, override)) cleared++;
    return cleared / runs;
}

describe('stage bot', () => {
    const RUNS = 300;

    it('a faster player clears more often, and each stage is cleared less often than the one before for every skill', () => {
        // rates[skill] = [stage 1, ..., stage 8]; skills run slow, average, quick, expert.
        const stages = Array.from({ length: STAGE_COUNT }, (_, i) => i + 1);
        const rates = SKILLS.map((s) => stages.map((stage) => clearRate(stage, s, RUNS)));
        for (const row of rates) {
            for (let i = 1; i < row.length; i++) expect(row[i]).toBeLessThanOrEqual(row[i - 1]);
        }
        expect(rates[3][0]).toBeGreaterThanOrEqual(rates[0][0]);
        // Stage 1 is reachable for an average player; stages 2 to 8 leave most average players out.
        expect(rates[1][0]).toBeGreaterThan(0.9);
        for (let i = 1; i < STAGE_COUNT; i++) expect(rates[1][i]).toBeLessThanOrEqual(0.5);
        // Stages 2 to 5 are cleared by most quick players; stage 6 is just below half for them, stage 7 clears
        // for 3 in 10 or more, and stage 8 for 2 in 10 or more with the expert player still above half
        // (docs/spec/octahedron.md "到達率", docs/spec/dodecahedron.md "到達率").
        for (let i = 1; i <= 4; i++) expect(rates[2][i]).toBeGreaterThan(0.5);
        expect(rates[2][5]).toBeGreaterThan(0.4);
        expect(rates[3][5]).toBeGreaterThan(0.6);
        expect(rates[2][6]).toBeGreaterThan(0.3);
        expect(rates[3][6]).toBeGreaterThan(0.6);
        expect(rates[2][7]).toBeGreaterThan(0.2);
        expect(rates[3][7]).toBeGreaterThan(0.5);
    });
});
