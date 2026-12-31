import { ProgressStore } from 'progress';
import { difficultyProgressMode, type Difficulty } from '../logic/difficulty';

const stores: Record<Difficulty, ProgressStore> = {
    normal: new ProgressStore('minoclimb'),
    slow: new ProgressStore('minoclimb', { mode: difficultyProgressMode('slow') }),
};

/** The reached-stage store of a difficulty (docs/spec.md "reached stage progress"): normal `minoclimb.progress`, slow `minoclimb.progress.slow`. */
export const progressStoreFor = (difficulty: Difficulty): ProgressStore => stores[difficulty];
