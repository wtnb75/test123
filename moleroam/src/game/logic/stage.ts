// The two stages (docs/spec/stages.md): which rules apply, when a stage is cleared and what comes next.
import { PARAMS } from '../params';

/** What differs from stage to stage. */
export type StageRules = (typeof PARAMS.stages)[number];

/** A stage's board grid (landscape / portrait) and how many positions have a hole (docs/spec/stages.md). */
export type StageBoard = (typeof PARAMS.stageBoards)[number];

/** The board settings of `stage`, counted from 1. */
export const stageBoard = (stage: number): StageBoard => PARAMS.stageBoards[stage - 1];

/** What a run carries from one stage to the next. Stages are numbered from 1. */
export interface Run {
    stage: number;
    score: number;
    streak: number;
}

/** What the Result screen shows. */
export interface ResultData {
    stage: number;
    score: number;
    allClear: boolean;
}

export const stageRules = (stage: number): StageRules => PARAMS.stages[stage - 1];

export const newRun = (): Run => ({ stage: 1, score: 0, streak: 0 });

/** The run a Game Scene was started with; anything it was not given is that of a new run. */
export const runFrom = (data?: unknown): Run => ({ ...newRun(), ...(data as Partial<Run> | undefined) });

/** A stage's play state at its start: its own clock from zero, the score and streak of the run. */
export const startPlay = (run: Run) => ({ ...run, elapsedMs: 0, bonusMs: 0 });

/** A stage is cleared the moment the total score reaches its target. */
export const isTargetReached = (score: number, stage: number): boolean => score >= stageRules(stage).targetScore;

export type AfterClear = { kind: 'next'; run: Run } | { kind: 'all-clear'; result: ResultData };

export const afterClear = (run: Run): AfterClear =>
    run.stage < PARAMS.stages.length
        ? { kind: 'next', run: { stage: run.stage + 1, score: run.score, streak: run.streak } }
        : { kind: 'all-clear', result: { stage: run.stage, score: run.score, allClear: true } };

/** The clock ran out before the target. */
export const timeUpResult = (run: Run): ResultData => ({ stage: run.stage, score: run.score, allClear: false });
