// Stages (docs/spec/stages.md): the parameter table lookup, the shape and pose of a stage, and where Result leads.
import {
    DODECA_INITIAL_TILT_X,
    DODECA_INITIAL_TURN_Y,
    OCTA_INITIAL_TILT_X,
    OCTA_INITIAL_TURN_Y,
    STAGES,
    TETRA_INITIAL_TILT_X,
    TETRA_INITIAL_TURN_Y,
    type StageParams,
} from '../params';
import { initialRotation, mul, rotX, rotY, type Mat3 } from './math';
import { buildCube, buildDodecahedron, buildOctahedron, buildTetrahedron, type Shape } from './shape';
import type { Outcome } from './run';

export const STAGE_COUNT = STAGES.length;
const CUBE = buildCube();
const TETRAHEDRON = buildTetrahedron();
const OCTAHEDRON = buildOctahedron();
const DODECAHEDRON = buildDodecahedron();

/** A stage number from outside (Scene data): an integer in 1..STAGE_COUNT, else 1. */
export function normalizeStage(stage: unknown): number {
    if (typeof stage !== 'number' || !Number.isInteger(stage)) return 1;
    return stage >= 1 && stage <= STAGE_COUNT ? stage : 1;
}

/** The parameters of a stage (1-based; an invalid number gives stage 1). */
export function stageParams(stage: number): StageParams {
    return STAGES[normalizeStage(stage) - 1];
}

/** The solid a stage is played on: cube for 1-2, tetrahedron for 3-4, octahedron for 5-6, dodecahedron for 7-8. */
export function stageShape(stage: number): Shape {
    const s = normalizeStage(stage);
    if (s <= 2) return CUBE;
    if (s <= 4) return TETRAHEDRON;
    return s <= 6 ? OCTAHEDRON : DODECAHEDRON;
}

/** The pose a stage starts in (docs/spec/tetrahedron.md, docs/spec/octahedron.md, docs/spec/dodecahedron.md "初期姿勢"). */
export function stageInitialRotation(stage: number): Mat3 {
    const s = normalizeStage(stage);
    if (s <= 2) return initialRotation();
    if (s <= 4) return mul(rotX(TETRA_INITIAL_TILT_X), rotY(TETRA_INITIAL_TURN_Y));
    if (s <= 6) return mul(rotX(OCTA_INITIAL_TILT_X), rotY(OCTA_INITIAL_TURN_Y));
    return mul(rotX(DODECA_INITIAL_TILT_X), rotY(DODECA_INITIAL_TURN_Y));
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
