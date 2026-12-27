import { Scene } from 'phaser';
import { resultInputOpen } from '../logic/guard';
import { displaySeconds } from '../logic/run';
import { normalizeStage, primaryStage, PRIMARY_LABEL, resultKind, stageParams } from '../logic/stage';
import type { ResultData } from './Game';
import {
    addButton,
    addLabel,
    applyScreenSize,
    bestRecords,
    fadeInScene,
    onKeyPress,
    SceneExit,
    screenCenter,
} from './ui';

/** Result layout, relative to the screen centre O (docs/spec.md "レイアウト方針"). */
const HEADING_DY = -150;
const DETAIL_DY = -80;
const BEST_DY = -35;
const BEST_FONT_PX = 26;
const BEST_COLOR = '#ffe066';
const NEW_BEST_COLOR = '#ffb74d';
const RETRY_DY = 30;
const TITLE_DY = 130;

export class Result extends Scene {
    private play: ResultData = { stage: 1, outcome: 'fail', progress: 0, timeLeft: 0 };
    private exit!: SceneExit;
    private openedAtMs = 0;

    constructor() {
        super('Result');
    }

    init(data: ResultData) {
        this.play = { ...data, stage: normalizeStage(data?.stage) };
    }

    create() {
        applyScreenSize(this);
        fadeInScene(this);
        // The game loop's clock, not this.time.now: a Scene's clock only advances while it runs, so in create()
        // it still holds the time of the Scene's previous frame (or of boot), which would open the guard at once.
        this.openedAtMs = this.game.loop.time;
        const o = screenCenter(this);
        const { stage, outcome } = this.play;
        const kind = resultKind(stage, outcome);
        const clear = outcome === 'clear';
        const heading = kind === 'complete' ? '全クリア！' : clear ? 'クリア！' : 'タイムアップ';
        addLabel(this, o.x, o.y + HEADING_DY, heading, 48, clear ? '#ffe066' : '#ff9f9f');
        const detail = clear
            ? `STAGE ${stage}  のこり ${displaySeconds(this.play.timeLeft)}秒`
            : `STAGE ${stage}  モグラ ${this.play.progress}/${stageParams(stage).norma}`;
        addLabel(this, o.x, o.y + DETAIL_DY, detail, 30);
        const best = bestRecords.finish(stage, outcome, this.play.timeLeft);
        addLabel(this, o.x, o.y + BEST_DY, best.text, BEST_FONT_PX, best.isNew ? NEW_BEST_COLOR : BEST_COLOR);

        // The primary button (and Enter / Space): next stage, the same stage again, or stage 1 again.
        const open = () => resultInputOpen((this.game.loop.time - this.openedAtMs) / 1000);
        const primary = () => this.exit.to('Game', { stage: primaryStage(stage, outcome) });
        addButton(this, o.x, o.y + RETRY_DY, PRIMARY_LABEL[kind], primary, open);
        addButton(this, o.x, o.y + TITLE_DY, 'タイトルへ', () => this.exit.to('Title'), open);
        onKeyPress(this, ['ENTER', 'SPACE'], () => {
            if (open()) primary();
        });
        onKeyPress(this, ['ESC'], () => {
            if (open()) this.exit.to('Title');
        });
        this.exit = new SceneExit(this);
        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle.
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => ({
                    scene: 'Result',
                    stage: this.play.stage,
                    outcome: this.play.outcome,
                    progress: this.play.progress,
                }),
            });
        }
    }
}
