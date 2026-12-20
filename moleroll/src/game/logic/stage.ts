// Stages (docs/spec/stages.md): the parameter table lookup and where Result leads.
import { STAGES, type StageParams } from '../params';
import type { Outcome } from './run';

export const STAGE_COUNT = STAGES.length;

/** A stage number from outside (Scene data): an integer in 1..STAGE_COUNT, else 1. */
export function normalizeStage(stage: unknown): number {
    if (typeof stage !== 'number' || !Number.isInteger(stage)) return 1;
    return stage >= 1 && stage <= STAGE_COUNT ? stage : 1;
}

/** The parameters of a stage (1-based; an invalid number gives stage 1). */
export function stageParams(stage: number): StageParams {
    return STAGES[normalizeStage(stage) - 1];
}

export type ResultKind = 'next' | 'retry' | 'complete';

/** Which Result this is: stage cleared (more to come), failed (same stage again), or the last stage cleared. */
export function resultKind(stage: number, outcome: Outcome): ResultKind {
    if (outcome === 'fail') return 'retry';
    return normalizeStage(stage) >= STAGE_COUNT ? 'complete' : 'next';
}

/** The stage the primary button (and Enter / Space) starts: the next one, the same one, or stage 1 again. */
export function primaryStage(stage: number, outcome: Outcome): number {
    const s = normalizeStage(stage);
    switch (resultKind(s, outcome)) {
        case 'next':
            return s + 1;
        case 'retry':
            return s;
        case 'complete':
            return 1;
    }
}

/** Text of the primary button of a Result. */
export const PRIMARY_LABEL: Record<ResultKind, string> = {
    next: '次のステージ',
    retry: 'もう一度',
    complete: '最初から',
};
