import { onKeyDown, resultInputReady } from 'input';
import { Scene } from 'phaser';
import { SceneExit } from 'scene';
import { ENDLESS_MODE, FONT_RESULT, FONT_RESULT_TITLE, type GameMode } from '../params';
import { recordEndlessRun, recordRun } from '../logic/best';
import { resultLayout, resultStageText, resultTexts } from '../logic/layout';
import type { HitCause, Outcome } from '../logic/sim';
import { resultPlan, stageDef } from '../logic/stages';
import { addButton, addLabel, BG_CSS, bestStore, type ButtonHandle, COLOR, endlessBestStore, RotateGuard } from './ui';

export interface ResultData {
    outcome: Outcome;
    /** Truncated height (capped at the goal height, unless endless). */
    meters: number;
    /** Number of the stage just played. */
    stage: number;
    /** Normal stages or endless (docs/spec/endless.md). */
    mode?: GameMode;
    /** What caused a `hit` (Result's reason line); bullet when missing. */
    cause?: HitCause;
}

export class Result extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private startedAt = 0;

    constructor() {
        super('Result');
    }

    create(data: Partial<ResultData>) {
        const outcome = data.outcome ?? 'hit';
        const cause = data.cause ?? 'bullet';
        const mode: GameMode = data.mode === ENDLESS_MODE ? ENDLESS_MODE : 'stage';
        const endless = mode === ENDLESS_MODE;
        const { width, height } = this.scale.gameSize;
        this.cameras.main.setBackgroundColor(BG_CSS);
        // The game loop's clock: in create() `this.time.now` still holds the Scene's previous frame.
        this.startedAt = this.game.loop.time;
        const cx = width / 2;
        const layout = resultLayout(height);
        const stage = stageDef(data.stage);
        const texts = resultTexts(outcome, data.meters ?? 0, stage, cause, mode);
        const plan = resultPlan(stage.number, outcome, mode);
        addLabel(this, cx, layout.stageY, resultStageText(stage, mode), FONT_RESULT, COLOR.sub);
        addLabel(this, cx, layout.titleY, texts.title, FONT_RESULT_TITLE, outcome === 'clear' ? COLOR.goalText : COLOR.accent);
        addLabel(this, cx, layout.reasonY, texts.reason, FONT_RESULT);
        addLabel(this, cx, layout.heightY, texts.height, FONT_RESULT);
        // Recorded once, when Result starts (not on resize / notice changes: those do not rebuild this Scene).
        const bestRow = endless
            ? recordEndlessRun(endlessBestStore, data.meters ?? 0)
            : recordRun(bestStore, outcome, data.meters ?? 0, stage.number);
        if (bestRow) addLabel(this, cx, layout.bestY, bestRow.text, FONT_RESULT, bestRow.isNew ? COLOR.newBest : COLOR.sub);

        const buttons: ButtonHandle[] = [];
        this.guard = new RotateGuard(this, () => buttons.forEach((b) => b.reset()));
        this.exit = new SceneExit(this);
        const accepting = () => !this.guard.active && resultInputReady(this.game.loop.time - this.startedAt);
        const primary = () =>
            this.exit.to('Game', endless ? { mode: ENDLESS_MODE } : { stage: plan.nextStage });
        buttons.push(addButton(this, cx, layout.retryY, plan.label, primary, accepting));
        buttons.push(
            addButton(this, cx, layout.titleButtonY, 'タイトルへ', () => this.exit.to('Title'), accepting, 'secondary'),
        );
        onKeyDown(this, (key) => {
            if ((key === ' ' || key === 'Enter') && accepting()) primary();
        });

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Result' },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                guard: { get: () => this.guard.active },
                outcome: { get: () => outcome },
                stage: { get: () => stage.number },
                mode: { get: () => mode },
                cause: { get: () => cause },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }
}
