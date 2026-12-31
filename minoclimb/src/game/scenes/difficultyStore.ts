import { DifficultyStore } from '../logic/difficulty';

/** One difficulty store per page (key `minoclimb.difficulty`), shared by Title and Game (docs/spec.md "difficulty"). */
export const difficultyStore = new DifficultyStore('minoclimb');
