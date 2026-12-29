import { Scale, Scene } from 'phaser';
import { stageFromQuery } from 'dev-stage';
import { TitleDemoRunner } from 'title-demo';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import { FONT_HELP, FONT_RESULT, FONT_TITLE, FONT_TITLE_SUB, MOVES } from '../params';
import { createDemoGame, DEMO_OPTIONS, type DemoDetail, type DemoState, type Move } from '../logic/demo';
import { titleLayout } from '../logic/layout';
import { STAGES } from '../logic/stages';
import { formatBest } from '../logic/score';
import {
    addButton,
    addLabel,
    type ButtonHandle,
    applyScreenSize,
    bestStore,
    COLOR,
    RotateGuard,
    screenSizeChanged,
    setClockPaused,
} from './ui';
import { DemoView, TITLE_TEXT_DEPTH } from './demoView';
import { makeGemTextures } from './gemTextures';
import { showGameListLink } from 'game-list-link';

const HELP_LINES = [
    'となり合う石を入れかえて',
    '同じ色を 3 つ以上そろえて消そう',
    `手数 ${MOVES}。連鎖と 4 個以上でボーナス`,
];

export class Title extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    /** The demo (docs/spec/title-demo.md); null when the window does not fit. */
    private view: DemoView | null = null;
    private runner: TitleDemoRunner<DemoState, Move, DemoDetail> | null = null;

    constructor() {
        super('Title');
    }

    /** The stone textures are drawn once (no files to load), shared with the Game. */
    preload() {
        makeGemTextures(this);
    }

    create() {
        showGameListLink(this);
        const { width, height } = applyScreenSize(this);
        const layout = titleLayout(height);
        const cx = width / 2;
        addLabel(this, cx, layout.nameY, '3マッチパズル', FONT_TITLE).setDepth(TITLE_TEXT_DEPTH);
        addLabel(this, cx, layout.subY, 'MATCH 3', FONT_TITLE_SUB, COLOR.sub).setDepth(TITLE_TEXT_DEPTH);
        HELP_LINES.forEach((line, i) => addLabel(this, cx, layout.helpY[i], line, FONT_HELP, COLOR.sub));
        addLabel(this, cx, layout.bestY, formatBest(bestStore.load()), FONT_RESULT, COLOR.accent);
        this.buildDemo(layout.demo);
        // The notice first: it reports to the button below when it appears or goes away.
        const buttons: ButtonHandle[] = [];
        this.guard = new RotateGuard(this, (active) => {
            buttons.forEach((b) => b.reset());
            setClockPaused(this, active); // the demo's replay waits behind the notice
        });
        this.exit = new SceneExit(this);
        buttons.push(
            addButton(this, cx, layout.buttonY, 'START', () => this.start(), undefined, () => !this.guard.active),
        );
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') this.start();
        });
        // Rotating the device on Title re-decides the logical size (the Scene is rebuilt at the new size).
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Title', enumerable: true },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }), enumerable: true },
                guard: { get: () => this.guard.active, enumerable: true },
                demoVisible: { get: () => this.view !== null, enumerable: true },
                demoPhase: { get: () => this.runner?.director.phase ?? null, enumerable: true },
                demoRounds: { get: () => this.runner?.director.rounds ?? 0, enumerable: true },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    update(_time: number, delta: number) {
        const { runner, view } = this;
        if (!runner || !view || this.guard.active) return;
        const event = runner.update(delta);
        if (event?.kind === 'action') void view.play(event.detail, runner.state.round);
        else if (event?.kind === 'fade-out' || event?.kind === 'fade-in') view.redraw(runner.state.round);
        view.setOpacity(runner.opacity());
    }

    private buildDemo(win: ReturnType<typeof titleLayout>['demo']) {
        this.view = null;
        this.runner = null;
        if (!win) return;
        const view = new DemoView(this, win);
        this.view = view;
        // The demo has its own random numbers, apart from the Game's.
        this.runner = new TitleDemoRunner(createDemoGame(Math.random, () => view.busy), DEMO_OPTIONS);
        view.redraw(this.runner.state.round);
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Title');
    }

    private start() {
        if (this.guard.active) return;
        // The first start request wins; from then on the demo's clock and its replay stop.
        if (this.runner && !this.runner.requestStart()) return;
        this.view?.cancel();
        if (import.meta.env.DEV) {
            // QA only: `?stage=3` starts that stage, clamped to the last one (stripped from the production bundle).
            const stage = stageFromQuery(window.location.search, STAGES.length);
            if (stage !== null) {
                this.exit.to('Game', { stage });
                return;
            }
        }
        this.exit.to('Game');
    }
}
