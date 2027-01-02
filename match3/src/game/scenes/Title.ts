import { Scale, Scene, type GameObjects } from 'phaser';
import { stageFromQuery } from 'dev-stage';
import { TitleDemoRunner } from 'title-demo';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import { FONT_HELP, FONT_RESULT, FONT_TITLE, FONT_TITLE_SUB, MOVES, TITLE_MODE_H, TITLE_MODE_W } from '../params';
import { dailyDateKey, dailyRule, formatDailyBest, modeOf, pageDailyBest, type Mode } from '../logic/daily';
import { createDemoGame, DEMO_OPTIONS, demoPartners, type DemoDetail, type DemoState, type Move } from '../logic/demo';
import { titleLayout, type DemoWindow } from '../logic/layout';
import { STAGES } from '../logic/stages';
import { formatBest } from '../logic/score';
import {
    addButton,
    addLabel,
    addModeButton,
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
    /** Where the demo window sits at this height (replaced when the Scene is rebuilt). */
    private demoWin: DemoWindow | null = null;
    /** The selected mode (docs/spec/daily-board.md); kept when Title is rebuilt for a resize. */
    private mode: Mode = 'stage';
    private modeButtons: ButtonHandle[] = [];
    private bestText!: GameObjects.Text;

    constructor() {
        super('Title');
    }

    /** The stone textures are drawn once (no files to load), shared with the Game. */
    preload() {
        makeGemTextures(this);
    }

    create(data: { mode?: unknown } = {}) {
        showGameListLink(this);
        this.mode = modeOf(data);
        const { width, height } = applyScreenSize(this);
        const layout = titleLayout(height);
        const cx = width / 2;
        addLabel(this, cx, layout.nameY, '3マッチパズル', FONT_TITLE).setDepth(TITLE_TEXT_DEPTH);
        addLabel(this, cx, layout.subY, 'MATCH 3', FONT_TITLE_SUB, COLOR.sub).setDepth(TITLE_TEXT_DEPTH);
        HELP_LINES.forEach((line, i) => addLabel(this, cx, layout.helpY[i], line, FONT_HELP, COLOR.sub));
        this.bestText = addLabel(this, cx, layout.bestY, '', FONT_RESULT, COLOR.accent);
        this.refreshBest();
        this.demoWin = layout.demo;
        // The previous Scene's demo objects went with its shutdown; start clean (only setMode must destroy).
        this.view = null;
        this.runner = null;
        this.buildDemo();
        // The notice first: it reports to the buttons below when it appears or goes away.
        const buttons: ButtonHandle[] = [];
        this.guard = new RotateGuard(this, (active) => {
            buttons.forEach((b) => b.reset());
            setClockPaused(this, active); // the demo's replay waits behind the notice
        });
        this.exit = new SceneExit(this);
        const accepting = () => !this.guard.active;
        const modeButton = (x: number, label: string, mode: Mode) =>
            addModeButton(
                this,
                x,
                layout.modeY,
                label,
                () => this.mode === mode,
                () => this.setMode(mode),
                TITLE_MODE_W,
                TITLE_MODE_H,
                accepting,
            );
        buttons.push(modeButton(layout.modeLeftX, 'STAGE', 'stage'), modeButton(layout.modeRightX, 'DAILY', 'daily'));
        this.modeButtons = buttons.slice();
        buttons.push(addButton(this, cx, layout.buttonY, 'START', () => this.start(), undefined, accepting));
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
                mode: { get: () => this.mode, enumerable: true },
                demoRule: { get: () => (this.mode === 'daily' ? dailyRule(dailyDateKey(new Date())) : 'basic'), enumerable: true },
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

    private buildDemo() {
        this.view?.destroy();
        this.view = null;
        this.runner = null;
        const win = this.demoWin;
        if (!win) return;
        const view = new DemoView(this, win);
        this.view = view;
        // The demo has its own random numbers, apart from the Game's. DAILY shows that day's swap rule.
        const partners = demoPartners(this.mode, dailyDateKey(new Date()));
        this.runner = new TitleDemoRunner(createDemoGame(Math.random, () => view.busy, partners), DEMO_OPTIONS);
        view.redraw(this.runner.state.round);
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Title', { mode: this.mode });
    }

    /** Switches the mode row, the best line and the demo's swap rule without starting a play. */
    private setMode(mode: Mode) {
        if (this.mode === mode) return;
        this.mode = mode;
        this.modeButtons.forEach((b) => b.refresh());
        this.refreshBest();
        this.buildDemo();
    }

    /** The best line shows the selected mode's best: the all-time best, or today's daily best. */
    private refreshBest() {
        const text =
            this.mode === 'daily'
                ? formatDailyBest(pageDailyBest(dailyDateKey(new Date())).load())
                : formatBest(bestStore.load());
        this.bestText.setText(text);
    }

    private start() {
        if (this.guard.active) return;
        // The first start request wins; from then on the demo's clock and its replay stop.
        if (this.runner && !this.runner.requestStart()) return;
        this.view?.cancel();
        if (this.mode === 'daily') {
            this.exit.to('Game', { mode: 'daily' });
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
        this.exit.to('Game');
    }
}
