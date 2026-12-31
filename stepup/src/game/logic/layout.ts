import {
    BEST_TITLE_GAP,
    BUTTON_H,
    type GameMode,
    GOAL_METERS,
    LIVES,
    MODE_BUTTON_GAP,
    MODE_BUTTON_W,
    RESULT_BEST_Y,
    RESULT_BUTTON1_FROM_BOTTOM,
    RESULT_BUTTON2_FROM_BOTTOM,
    RESULT_HEIGHT_Y,
    RESULT_REASON_Y,
    RESULT_STAGE_Y,
    RESULT_TITLE_Y,
    SCREEN_WIDTH,
    type StageDef,
    TITLE_BUTTON_FROM_BOTTOM,
    TITLE_HELP_STEP,
    TITLE_HELP_Y,
    TITLE_NAME_Y,
    TITLE_STAGE_Y,
    TITLE_SUB_Y,
} from '../params';
import type { HitCause, Outcome } from './sim';
import { FIRST_STAGE, isLastStage } from './stages';

const HIT_REASON: Record<HitCause, string> = {
    bullet: '弾に当たった',
    enemy: '敵に当たった',
    spike: 'トゲに当たった',
};

/** Center y of each element of Title for a screen height H (docs/spec.md "Title", endless.md). */
export function titleLayout(height: number) {
    const margin = (SCREEN_WIDTH - (2 * MODE_BUTTON_W + MODE_BUTTON_GAP)) / 2;
    return {
        nameY: TITLE_NAME_Y,
        subY: TITLE_SUB_Y,
        stageY: TITLE_STAGE_Y,
        helpY: (line: number) => TITLE_HELP_Y + TITLE_HELP_STEP * line,
        buttonY: height - TITLE_BUTTON_FROM_BOTTOM,
        startX: margin + MODE_BUTTON_W / 2,
        endlessX: SCREEN_WIDTH - margin - MODE_BUTTON_W / 2,
        bestY: height - TITLE_BUTTON_FROM_BOTTOM - BUTTON_H / 2 - BEST_TITLE_GAP,
    };
}

/** Center y of each element of Result for a screen height H (docs/spec.md "Result"). */
export function resultLayout(height: number) {
    return {
        stageY: RESULT_STAGE_Y,
        titleY: RESULT_TITLE_Y,
        reasonY: RESULT_REASON_Y,
        heightY: RESULT_HEIGHT_Y,
        bestY: RESULT_BEST_Y,
        retryY: height - RESULT_BUTTON1_FROM_BOTTOM,
        titleButtonY: height - RESULT_BUTTON2_FROM_BOTTOM,
    };
}

export const HELP_LINES = [
    '左右にスワイプして動く',
    'タップでジャンプ',
    '空中でタップすると足場ができる',
    `弾をよけて、${GOAL_METERS} m 上のゴールをめざそう`,
    'PC: ← → で移動、Space でジャンプ・足場',
] as const;

export const HINT_LINES = ['左右にスワイプで移動', 'タップ: ジャンプ ／ 空中で足場'] as const;

/** `137 / 200 m` (`ステージ2 137 / 220 m` later): the climbed height against the goal. Endless has no goal. */
export const hudText = (shownMeters: number, stage: StageDef = FIRST_STAGE, mode: GameMode = 'stage'): string => {
    if (mode === 'endless') return `∞ ${shownMeters} m`;
    const prefix = stage.number === FIRST_STAGE.number ? '' : `ステージ${stage.number} `;
    return `${prefix}${shownMeters} / ${stage.goalMeters} m`;
};

/** The life display: LIVES hearts, the first `lives` of them kept and the rest lost (always LIVES in all). */
export function livesDisplay(lives: number): { kept: string; lost: string } {
    const kept = Math.max(0, Math.min(LIVES, lives));
    return { kept: '♥'.repeat(kept), lost: '♥'.repeat(LIVES - kept) };
}

/** The top line of Result: the stage number, or ∞ for the endless mode. */
export const resultStageText = (stage: StageDef, mode: GameMode = 'stage'): string =>
    mode === 'endless' ? '∞' : `ステージ ${stage.number}`;

/** The texts of Result for an outcome, the shown height and the stage just played. */
export function resultTexts(
    outcome: Outcome,
    shownMeters: number,
    stage: StageDef = FIRST_STAGE,
    hitCause: HitCause = 'bullet',
    mode: GameMode = 'stage',
) {
    const height = mode === 'endless' ? `高さ ${shownMeters} m` : `高さ ${shownMeters} / ${stage.goalMeters} m`;
    if (outcome !== 'clear') {
        return {
            title: 'ゲームオーバー',
            reason: outcome === 'hit' ? HIT_REASON[hitCause] : '下に取り残された',
            height,
        };
    }
    if (isLastStage(stage)) return { title: '全クリア！', reason: `${stage.number} つのステージをクリア！`, height };
    return { title: 'クリア！', reason: 'ゴールにとうたつ！', height };
}
