import { Scene, type GameObjects } from 'phaser';
import { TitleDemoRunner } from 'title-demo';
import { onKeyPress } from 'input';
import { SceneExit } from 'scene';
import {
    BEST_FONT_SIZE,
    BUTTON_W,
    H,
    RESUME_BUTTON_GAP,
    RESUME_BUTTON_H,
    RESUME_BUTTON_W,
    SECONDARY_BUTTON_COLOR,
    START_PULSE_PERIOD,
    START_PULSE_SCALE,
    TITLE_FONT_SIZE,
    TITLE_VEIL_ALPHA,
    W,
    STAGE_COUNT,
} from '../params';
import { formatBest } from '../logic/best';
import { progressStore, titleStart, type TitleStart } from '../logic/progress';
import { DEMO_RUN_GAME, DEMO_RUN_OPTIONS } from '../logic/demoRun';
import type { DemoData } from './DemoGame';
import { addButton, addLabel, bestStore, fadeInScene, RotateGuard } from './ui';
import { showGameListLink } from 'game-list-link';
import { stageFromQuery } from 'dev-stage';

// Region layout of the Title (logical px): name on top, best below it, START in the lower third.
// The operations are shown by the demo's virtual fingers behind the veil (no instruction text).
const NAME_Y = 140;
const BEST_Y = 210;
const START_Y = 470;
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
    /** The start choices from the saved reached stage (START, or the resume and STAGE 1 buttons). */
    private start: TitleStart = titleStart(null);

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const cx = W / 2;
        fadeInScene(this);
        // The Title reads the saved reached stage only; it never writes it (docs/spec.md "進行の保存").
        this.start = titleStart(progressStore.load());

        // The demo sits behind this Scene; the veil and the curtain go over it, the texts over both.
        this.add.rectangle(cx, H / 2, W, H, 0x000000, TITLE_VEIL_ALPHA).setDepth(DEPTH_VEIL);
        this.curtain = this.add.rectangle(cx, H / 2, W, H, 0x000000, 1).setAlpha(0).setDepth(DEPTH_CURTAIN);
        const outlined = (label: GameObjects.Text) => label.setStroke(STROKE_COLOR, STROKE_WIDTH).setDepth(DEPTH_UI);
        outlined(addLabel(this, cx, NAME_Y, 'フリップブレイク', TITLE_FONT_SIZE));
        outlined(addLabel(this, cx, BEST_Y, formatBest(bestStore.load()), BEST_FONT_SIZE, '#ffe680'));
        this.buildStartButtons();
        onKeyPress(this, ['ENTER', 'SPACE'], () => this.startGame(this.start.primary.stage));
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
                startStage: this.start.primary.stage,
                secondaryStage: this.start.secondary?.stage ?? null,
            };
        }
    }

    private launchDemo() {
        const data: DemoData = { run: this.runIndex };
        this.scene.launch('Demo', data);
    }

    /** START, or (saved reach 2 or more) the resume `▶ STAGE n` and `STAGE 1` buttons (docs/spec.md "Title"). */
    private buildStartButtons() {
        const cx = W / 2;
        const { primary, secondary } = this.start;
        if (secondary === null) {
            const startButton = addButton(this, cx, START_Y, primary.label, () => this.startGame(primary.stage), BUTTON_W, DEPTH_UI);
            this.pulseStartButton(startButton);
            return;
        }
        const dx = (RESUME_BUTTON_W + RESUME_BUTTON_GAP) / 2;
        const resume = addButton(
            this, cx - dx, START_Y, primary.label, () => this.startGame(primary.stage),
            RESUME_BUTTON_W, DEPTH_UI, undefined, RESUME_BUTTON_H,
        );
        addButton(
            this, cx + dx, START_Y, secondary.label, () => this.startGame(secondary.stage),
            RESUME_BUTTON_W, DEPTH_UI, undefined, RESUME_BUTTON_H, SECONDARY_BUTTON_COLOR,
        );
        this.pulseStartButton(resume);
    }

    /** The main start button breathes (scale 1 <-> START_PULSE_SCALE, one round trip per START_PULSE_PERIOD). */
    private pulseStartButton(button: GameObjects.Rectangle) {
        this.tweens.add({
            targets: [button, button.getData('label') as GameObjects.Text],
            scale: START_PULSE_SCALE,
            duration: (START_PULSE_PERIOD / 2) * 1000,
            ease: 'Sine.easeInOut',
            yoyo: true,
            repeat: -1,
        });
    }

    private startGame(stage: number) {
        if (this.guard.active) return;
        if (this.runner === null || !this.runner.requestStart()) return;
        this.scene.stop('Demo');
        // Dev only: `?stage=N` picks the first stage (shared/dev-stage).
        const devStage = import.meta.env.DEV ? stageFromQuery(window.location.search, STAGE_COUNT) : null;
        this.exit.to('Game', { stage: devStage ?? stage });
    }
}
