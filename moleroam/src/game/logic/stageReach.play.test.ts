import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { startScroll } from './board';
import { decideDemo, newDemoMove, type DemoSight } from './demoBot';
import { blockedHoles, initHoles, stepHoles } from './holes';
import { LANDSCAPE, WIDE, portraitLayout, stageLayout, type Layout } from './layout';
import { judgeStrike, popState, splitDuePops, type Pop } from './pop';
import { combineScrollIn } from './scroll';
import { firstSpawnAt, rollDecoys, stepSpawn, type SpawnRates } from './spawn';
import { isTargetReached, newRun, stageBoard, stageRules, type Run } from './stage';
import { resolveStrike } from './streak';

// How often the demo bot (reaction `demoReactionMs` = 250 ms) reaches the stage targets
// (docs/spec/stages.md "目標スコアの根拠"), stepping the same pure logic as the Game Scene.

const DT = 1000 / 60;
const SEEDS = 60;

/** A small seeded generator (mulberry32), so a run is reproducible. */
function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** One 60 s stage from a new board; stops at `target`. Returns the score and streak it ended with. */
function playStage(baseLayout: Layout, seed: number, run: Run, rates: SpawnRates, target: number): Run {
    const layout = stageLayout(baseLayout, run.stage);
    const rand = seeded(seed + run.stage * 10000);
    const holeRand = seeded(seed + run.stage * 10000 + 5000);
    const holes = initHoles(holeRand, layout, stageBoard(run.stage).openHoleCount);
    let pops: Pop[] = [];
    /** Delayed (sequence) pops: they hold their hole and slot from the spawn check, but are not visible yet. */
    let pending: Pop[] = [];
    let nextSpawn = firstSpawnAt();
    let { score, streak } = run;
    let view = startScroll(layout);
    const sight: DemoSight = { now: 0, view: { x: 0, y: 0, w: layout.viewW, h: layout.viewH }, layout, pops: [] };
    const move = newDemoMove();
    const step = (PARAMS.scrollSpeed * PARAMS.demoScrollRatio * DT) / 1000;
    let bonusMs = 0;
    for (let now = 0; now < PARAMS.gameSeconds * 1000 + bonusMs && score < target; now += DT) {
        sight.now = now;
        sight.pops = pops;
        sight.view.x = view.x;
        sight.view.y = view.y;
        decideDemo(sight, move);
        if (move.strike) {
            const hit = judgeStrike({ x: view.x + move.strikeX, y: view.y + move.strikeY }, pops, now, layout);
            const result = resolveStrike(score, streak, hit ? hit.kind : 'miss');
            score = result.score;
            streak = result.streak;
            if (hit?.kind === 'clock') bonusMs += PARAMS.itemTimeBonusMs;
            if (hit) pops = pops.filter((p) => p !== hit);
        }
        view = combineScrollIn(layout, view, [{ x: move.moveX * step, y: move.moveY * step }]);
        const next = now + DT;
        pops = pops.filter((p) => popState(p, next) !== 'gone');
        const due = splitDuePops(pending, next);
        pending = due.waiting;
        for (const p of due.due) pops.push(p);
        const used = [...pops, ...pending].map((p) => p.hole);
        stepHoles(holes, next, used, holeRand);
        const { plan, scheduledAt } = stepSpawn(next, nextSpawn, used, rand, layout, blockedHoles(holes, next), rates);
        for (const p of rollDecoys(plan, rand)) {
            const delay = p.delayMs ?? 0;
            const pop = { hole: p.hole, kind: p.kind, decoy: p.decoy, spawnedAt: next + delay };
            if (delay > 0) pending.push(pop);
            else pops.push(pop);
        }
        nextSpawn = scheduledAt;
    }
    return { stage: run.stage, score, streak };
}

/** Plays both stages for every seed: how many runs clear stage 1, and how many of those also clear stage 2. */
function reach(layout: Layout) {
    let cleared1 = 0;
    let cleared2 = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
        const one = playStage(layout, seed, newRun(), stageRules(1), stageRules(1).targetScore);
        if (!isTargetReached(one.score, 1)) continue;
        cleared1++;
        const two = playStage(layout, seed, { ...one, stage: 2 }, stageRules(2), stageRules(2).targetScore);
        if (isTargetReached(two.score, 2)) cleared2++;
    }
    return { cleared1, cleared2 };
}

const LAYOUTS: { name: string; layout: Layout }[] = [
    { name: 'landscape 1024 x 768', layout: LANDSCAPE },
    { name: 'wide 1664 x 768', layout: WIDE },
    { name: 'portrait 768 x 1126', layout: portraitLayout(1126) },
    { name: 'portrait 768 x 1662', layout: portraitLayout(1662) },
];

describe.each(LAYOUTS)('the 250 ms bot over 60 seeds on $name', ({ layout }) => {
    const { cleared1, cleared2 } = reach(layout);

    it('clears stage 1 in most runs', () => {
        expect(cleared1 / SEEDS).toBeGreaterThanOrEqual(0.9);
    });

    it('clears stage 2 in some runs, far fewer than stage 1', () => {
        expect(cleared2 / SEEDS).toBeGreaterThanOrEqual(0.1);
        expect(cleared2 / SEEDS).toBeLessThanOrEqual(0.8);
    });
});
