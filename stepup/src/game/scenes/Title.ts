import { Scale, Scene, type GameObjects } from 'phaser';
import { TitleDemoRunner } from 'title-demo';
import { stageFromQuery } from 'dev-stage';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import { BUTTON_H, ENDLESS_MODE, FONT_HELP, FONT_SUB, FONT_TITLE, MODE_BUTTON_W, STAGES, TITLE_VEIL_ALPHA } from '../params';
import { titleBestLine } from '../logic/best';
import { DEMO_RUN_GAME, DEMO_RUN_OPTIONS } from '../logic/demoRun';
import { HELP_LINES, titleLayout } from '../logic/layout';
import { TITLE_START_STAGE } from '../logic/stages';
import {
    bestStore,
    endlessBestStore,
    addButton,
    addLabel,
    type ButtonHandle,
    applyScreenSize,
    COLOR,
    RotateGuard,
    screenSizeChanged,
} from './ui';
import { showGameListLink } from 'game-list-link';

export class Title extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private runner: TitleDemoRunner<null, 0, null> | null = null;
    private curtain!: GameObjects.Rectangle;

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const { width, height } = applyScreenSize(this);
        const cx = width / 2;
        // The Demo Scene (the real game played by a bot) sits below this one. The veil keeps the title
        // legible and the curtain hides the rebuilds; both go before the texts so the texts draw over them.
        this.add.rectangle(cx, height / 2, width, height, 0x000000, TITLE_VEIL_ALPHA);
        this.curtain = this.add.rectangle(cx, height / 2, width, height, 0x000000, 1).setAlpha(0);
        const layout = titleLayout(height);
        addLabel(this, cx, layout.nameY, '空中足場のぼり', FONT_TITLE);
        addLabel(this, cx, layout.subY, 'STEPUP', FONT_SUB, COLOR.sub);
        addLabel(this, cx, layout.stageY, 'ステージ 1', FONT_SUB, COLOR.accent);
        HELP_LINES.forEach((line, i) => addLabel(this, cx, layout.helpY(i), line, FONT_HELP, COLOR.sub));
        const bestText = titleBestLine(bestStore, endlessBestStore);
        if (bestText) addLabel(this, cx, layout.bestY, bestText, FONT_SUB);
        // The notice first: it reports to the button below when it appears or goes away.
        const buttons: ButtonHandle[] = [];
        this.guard = new RotateGuard(this, () => buttons.forEach((b) => b.reset()));
        this.exit = new SceneExit(this);
        const accepting = () => !this.guard.active;
        buttons.push(
            addButton(this, layout.startX, layout.buttonY, 'START', () => this.start(false), accepting, 'primary', MODE_BUTTON_W),
        );
        buttons.push(
            addButton(this, layout.endlessX, layout.buttonY, '∞', () => this.start(true), accepting, 'primary', MODE_BUTTON_W),
        );
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') this.start(false);
        });
        // Rotating the device on Title re-decides the logical size (the Scene is rebuilt at the new size).
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => {
            this.scale.off(Scale.Events.RESIZE, this.onResize, this);
            // Whatever way the Title ends, the demo behind it does not outlive it.
            this.scene.stop('Demo');
        });

        this.runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        this.scene.launch('Demo');
        // The Demo is registered after this Scene; keep the Title (veil, texts, START) in front of it.
        this.scene.bringToTop();

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Title', enumerable: true },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }), enumerable: true },
                guard: { get: () => this.guard.active, enumerable: true },
                demoVisible: { get: () => true, enumerable: true },
                demoPhase: { get: () => this.runner?.director.phase, enumerable: true },
                demoRounds: { get: () => this.runner?.director.rounds, enumerable: true },
                clock: { get: () => this.runner?.clock, enumerable: true },
                curtain: { get: () => this.curtain.alpha, enumerable: true },
                endlessButton: {
                    get: () => ({ x: layout.endlessX, y: layout.buttonY, w: MODE_BUTTON_W, h: BUTTON_H }),
                    enumerable: true,
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    update(_time: number, deltaMs: number) {
        const runner = this.runner;
        if (runner === null || runner.leaving) return;
        if (this.guard.active) return; // the rotate notice holds the demo clock and the curtain
        const event = runner.update(deltaMs);
        if (event !== null && event.kind === 'fade-in') {
            // The screen is black: a new demo run starts under the lifting curtain.
            this.scene.stop('Demo');
            this.scene.launch('Demo');
        }
        this.curtain.setAlpha(1 - runner.opacity());
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Title');
    }

    private start(endless: boolean) {
        if (this.guard.active) return;
        if (this.runner === null || !this.runner.requestStart()) return;
        if (endless) {
            this.exit.to('Game', { mode: ENDLESS_MODE });
            return;
        }
        if (import.meta.env.DEV) {
            // QA only: `?stage=3` starts that stage, clamped to the last one (stripped from the production bundle).
            const stage = stageFromQuery(window.location.search, STAGES.length);
            if (stage !== null) {
                this.exit.to('Game', { stage });
                return;
            }
        }
        this.exit.to('Game', { stage: TITLE_START_STAGE });
    }
}
