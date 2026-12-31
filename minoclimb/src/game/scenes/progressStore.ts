import { ProgressStore } from 'progress';

/** One reached-stage store per page (key `minoclimb.progress`), shared by Title and Game (docs/spec.md "reached stage progress"). */
export const progressStore = new ProgressStore('minoclimb');
