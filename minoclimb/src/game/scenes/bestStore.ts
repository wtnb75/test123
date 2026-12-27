import { BestStore } from 'best-store';

/** One best-record store per page (key `minoclimb.best`), shared by Title and Game (docs/spec.md "記録（ベスト）"). */
export const bestStore = new BestStore('minoclimb');
