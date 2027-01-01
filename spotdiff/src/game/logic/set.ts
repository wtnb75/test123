import { PARAMS } from '../params';
import { generateStage } from './generate';
import type { Stage } from './generate';
import { mulberry32, seedFor } from './random';
import type { GameMode, RunSummary } from './run';

export interface SetStart {
    date: number;
    setNo: number;
    mode: GameMode;
}

/** Starting a game from the Title: set 1 of the given (already fixed) date. */
export const firstSet = (date: number, mode: GameMode = 'still'): SetStart => ({ date, setNo: 1, mode });

/** The set to play after a Result: the next number when cleared, the same set (same pictures) when it failed. */
export const setAfter = (summary: Pick<RunSummary, 'date' | 'setNo' | 'won'> & { mode?: GameMode }): SetStart => ({
    date: summary.date,
    mode: summary.mode ?? 'still',
    setNo: summary.won ? summary.setNo + 1 : summary.setNo,
});

/** Stage generator of one set: the pictures depend only on (date, set number, stage). */
export const makeStageFor = (date: number, setNo: number, mode: GameMode = 'still') => {
    // Rotation (docs/spec/rotate.md) starts with `rotateFromDate`, the background difference with `bgDiffFromDate`,
    // the ring shape with `ringFromDate`, stripes with `stripeFromDate`, the saturation difference with
    // `satFromDate` and its lightness shift with `satLightFromDate`; earlier date sets keep their exact old pictures.
    const rotate = mode === 'still' && date >= PARAMS.rotateFromDate;
    const background = mode === 'still' && date >= PARAMS.bgDiffFromDate;
    const ring = mode === 'still' && date >= PARAMS.ringFromDate;
    const stripe = mode === 'still' && date >= PARAMS.stripeFromDate;
    const sat = mode === 'still' && date >= PARAMS.satFromDate;
    const satLight = mode === 'still' && date >= PARAMS.satLightFromDate;
    return (stage: number): Stage =>
        generateStage(stage, mulberry32(seedFor(date, setNo, stage)), mode === 'motion', rotate, background, ring, stripe, sat, satLight);
};
