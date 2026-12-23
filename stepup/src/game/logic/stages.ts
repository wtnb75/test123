// Stage progression (docs/spec/stages.md). Nothing is saved: the number only travels between Scenes.
import { type StageDef, STAGES } from '../params';
import type { Outcome } from './sim';

export const FIRST_STAGE = STAGES[0];

/** The stage Title's START begins. */
export const TITLE_START_STAGE = FIRST_STAGE.number;

/** The stage of a number; stage 1 when it is missing or unknown. */
export const stageDef = (n?: number): StageDef => STAGES.find((s) => s.number === n) ?? FIRST_STAGE;

export const isLastStage = (stage: StageDef): boolean => stage.number === STAGES.length;

/** Result's primary button (also Space / Enter): its label and the stage it starts. */
export function resultPlan(stage: number, outcome: Outcome) {
    const def = stageDef(stage);
    const goOn = outcome === 'clear' && !isLastStage(def);
    return {
        label: goOn ? '次のステージへ' : 'もう一度',
        nextStage: goOn ? def.number + 1 : def.number,
    };
}
