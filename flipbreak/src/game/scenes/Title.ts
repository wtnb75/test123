import { Scene, type GameObjects } from 'phaser';
import { TitleDemoRunner } from 'title-demo';
import { onKeyPress } from 'input';
import { SceneExit } from 'scene';
import {
    BEST_FONT_SIZE,
    BUTTON_H,
    BUTTON_W,
    HELP_FONT_SIZE,
    H,
    START_PULSE_PERIOD,
    START_PULSE_SCALE,
    TITLE_FONT_SIZE,
    TITLE_VEIL_ALPHA,
    W,
    STAGE_COUNT,
} from '../params';
import { formatBest } from '../logic/best';
import { DEMO_RUN_GAME, DEMO_RUN_OPTIONS } from '../logic/demoRun';
import type { DemoData } from './DemoGame';
import { addButton, addLabel, bestStore, fadeInScene, RotateGuard } from './ui';
import { showGameListLink } from 'game-list-link';
import { stageFromQuery } from 'dev-stage';

// Region layout of the Title (logical px): name on top, best below it, START in the lower third, help under it.
const NAME_Y = 140;
const BEST_Y = 210;
const START_Y = 470;
const HELP_Y = START_Y + BUTTON_H / 2 + 36;
const HELP_LINE_H = 28;
// The demo is the backdrop: a veil for legibility, a curtain for the rebuilds, then the texts.
const DEPTH_VEIL = 0;
const DEPTH_CURTAIN = 1;
const DEPTH_UI = 2;
const STROKE_COLOR = '#000000';
const STROKE_WIDTH = 4;

/**
 * The first screen: name, best, START and how to play over the real game played by a bot (the Demo scene,
 * which sits below this one). The shared clock rebuilds the demo now and then behind a black curtain.
 */
export class Title extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private runner: TitleDemoRunner<null, 0, null> | null = null;
    private curtain!: GameObjects.Rectangle;
    /** The run the Demo scene plays now (0, 1, 2, ...); it picks the bot's aim from it. */
    private runIndex = 0;

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const cx = W / 2;
        fadeInScene(this);

        // The demo sits behind this Scene; the veil and the curtain go over it, the texts over both.
        this.add.rectangle(cx, H / 2, W, H, 0x000000, TITLE_VEIL_ALPHA).setDepth(DEPTH_VEIL);
        this.curtain = this.add.rectangle(cx, H / 2, W, H, 0x000000, 1).setAlpha(0).setDepth(DEPTH_CURTAIN);
        const outlined = (label: GameObjects.Text) => label.setStroke(STROKE_COLOR, STROKE_WIDTH).setDepth(DEPTH_UI);
        outlined(addLabel(this, cx, NAME_Y, 'フリップブレイク', TITLE_FONT_SIZE));
        outlined(addLabel(this, cx, BEST_Y, formatBest(bestStore.load()), BEST_FONT_SIZE, '#ffe680'));
        const startButton = addButton(this, cx, START_Y, 'START', () => this.start(), BUTTON_W, DEPTH_UI);
        // The START button breathes (scale 1 <-> START_PULSE_SCALE, one round trip per START_PULSE_PERIOD).
        this.tweens.add({
            targets: [startButton, startButton.getData('label') as GameObjects.Text],
            scale: START_PULSE_SCALE,
            duration: (START_PULSE_PERIOD / 2) * 1000,
            ease: 'Sine.easeInOut',
            yoyo: true,
            repeat: -1,
        });
        outlined(addLabel(this, cx, HELP_Y, '← → / 画面の左右: フリッパー', HELP_FONT_SIZE, '#aab4cc'));
        outlined(addLabel(this, cx, HELP_Y + HELP_LINE_H, '↓ Space / 押し続けて溜め、離して発射', HELP_FONT_SIZE, '#aab4cc'));
        onKeyPress(this, ['ENTER', 'SPACE'], () => this.start());
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        this.events.once('shutdown', () => {
            // Whatever way the Title ends, the demo behind it does not outlive it.
            this.scene.stop('Demo');
        });

        this.runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        this.runIndex = 0;
        this.launchDemo();
        // The Demo is registered after this Scene; keep the Title (veil, texts, START) in front of it.
        this.scene.bringToTop();
    }

    update(_time: number, delta: number) {
        const runner = this.runner;
        if (runner === null || runner.leaving) return;
        const event = runner.update(delta);
        if (event !== null && event.kind === 'fade-in') {
            // The screen is black: a fresh run starts under the lifting curtain.
            this.runIndex += 1;
            this.scene.stop('Demo');
            this.launchDemo();
        }
        this.curtain.setAlpha(1 - runner.opacity());
        if (import.meta.env.DEV) {
            // QA only: a read-only view of the Title and its demo (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Title',
                demoVisible: true,
                demoPhase: runner.director.phase,
                demoRounds: runner.director.rounds,
                clock: runner.clock,
                curtain: this.curtain.alpha,
                demoRun: this.runIndex,
            };
        }
    }

    private launchDemo() {
        const data: DemoData = { run: this.runIndex };
        this.scene.launch('Demo', data);
    }

    private start() {
        if (this.guard.active) return;
        if (this.runner === null || !this.runner.requestStart()) return;
        this.scene.stop('Demo');
        // Dev only: `?stage=N` picks the first stage (shared/dev-stage).
        const stage = import.meta.env.DEV ? stageFromQuery(window.location.search, STAGE_COUNT) : null;
        this.exit.to('Game', stage === null ? {} : { stage });
    }
}
