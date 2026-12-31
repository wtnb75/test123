// Stage progression (docs/spec/stages.md). Nothing is saved: the number only travels between Scenes.
import { type GameMode, type StageDef, STAGES } from '../params';
import type { Outcome } from './sim';

export const FIRST_STAGE = STAGES[0];

/** The stage detail ∞ reuses (docs/spec/endless.md): the last stage's values and fixed data. */
export const ENDLESS_STAGE: StageDef = STAGES[STAGES.length - 1];

/** The stage Title's START begins. */
export const TITLE_START_STAGE = FIRST_STAGE.number;

/** The stage of a number; stage 1 when it is missing or unknown. */
export const stageDef = (n?: number): StageDef => STAGES.find((s) => s.number === n) ?? FIRST_STAGE;

/** The stage data a mode plays: endless always uses ENDLESS_STAGE. */
export const stageForMode = (mode: GameMode, stageNumber?: number): StageDef =>
    mode === 'endless' ? ENDLESS_STAGE : stageDef(stageNumber);

export const isLastStage = (stage: StageDef): boolean => stage.number === STAGES.length;

/** Result's primary button (also Space / Enter): its label and the stage it starts. Endless replays itself. */
export function resultPlan(stage: number, outcome: Outcome, mode: GameMode = 'stage') {
    if (mode === 'endless') return { label: 'もう一度', nextStage: ENDLESS_STAGE.number };
    const def = stageDef(stage);
    const goOn = outcome === 'clear' && !isLastStage(def);
    return {
        label: goOn ? '次のステージへ' : 'もう一度',
        nextStage: goOn ? def.number + 1 : def.number,
    };
}
