import { BestStore } from 'best-store';

/** One best-record store per page (key `minoclimb.best`), shared by Title and Game (docs/spec.md "best record"). */
export const bestStore = new BestStore('minoclimb');
