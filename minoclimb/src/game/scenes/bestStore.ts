import { BestStore } from 'best-store';
import { difficultyBestMode, type Difficulty } from '../logic/difficulty';

/** One best-record store per page (key `minoclimb.best`), shared by Title and Game (docs/spec.md "best record"). */
export const bestStore = new BestStore('minoclimb');

const stores: Record<Difficulty, BestStore> = {
    normal: bestStore,
    slow: new BestStore('minoclimb', { mode: difficultyBestMode('slow') }),
};

/** The record store of a difficulty (docs/spec.md "difficulty"): normal `minoclimb.best`, slow `minoclimb.best.slow`. */
export const bestStoreFor = (difficulty: Difficulty): BestStore => stores[difficulty];
