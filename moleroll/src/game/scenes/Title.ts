import { Scale, Scene } from 'phaser';
import { stageFromQuery } from 'dev-stage';
import { showGameListLink } from 'game-list-link';
import { TitleDemoRunner } from 'title-demo';
import { onKeyPress } from 'input';
import { SceneExit } from 'scene';
import { DEMO_CYCLE_SEC } from '../params';
import { demoAt, TITLE_DEMO_GAME, TITLE_DEMO_OPTIONS } from '../logic/demo';
import type { Point } from '../logic/math';
import { STAGE_COUNT } from '../logic/stage';
import { TitleDemoView } from './TitleDemoView';
import {
    addButton,
    addLabel,
    applyScreenSize,
    bestRecords,
    fadeInScene,
    screenCenter,
    screenSizeChanged,
} from './ui';

/** Title layout, relative to the screen centre O (docs/spec.md "レイアウト方針"). */
const NAME_DY = -170;
const TAGLINE_DY = -105;
const HOW_TO_DY = [-45, -15, 15];
/** The self-best rows (two lines for up to 10 stages), centred on these offsets from O. */
const BEST_DY = 52;
const BEST_LINE_GAP = 30;
const BEST_FONT_PX = 26;
const START_DY = 140;
const HOW_TO = ['ドラッグで立体を回す', '裏のモグラは矢印の向きへ', 'モグラをタップ。ネコはダメ'];

export class Title extends Scene {
    private exit!: SceneExit;
    /** Rebuilt for a new logical size after a rotation: no fade, so rotating doesn't flash the screen black. */
    private relayout = false;
    private origin!: Point;
    private runner!: TitleDemoRunner<number, number, undefined>;
    private demo!: TitleDemoView;
    /** The runner's clock when the current demo run began (0 on create, then at each fade-in). */
    private demoStart = 0;

    constructor() {
        super('Title');
    }

    init(data: { relayout?: boolean }) {
        this.relayout = data?.relayout === true;
    }

    create() {
        showGameListLink(this);
        applyScreenSize(this);
        if (!this.relayout) fadeInScene(this);
        const o = screenCenter(this);
        this.origin = o;
        // Build the demo first so it sits behind every text and button (docs/spec/title-demo.md "配置").
        this.runner = new TitleDemoRunner(TITLE_DEMO_GAME, TITLE_DEMO_OPTIONS);
        this.demoStart = 0;
        this.demo = new TitleDemoView(this, o);
        this.drawDemo();
        addLabel(this, o.x, o.y + NAME_DY, 'モグラロール', 56);
        addLabel(this, o.x, o.y + TAGLINE_DY, '矢印の先は、モグラとは限らない！', 24);
        HOW_TO.forEach((line, i) => addLabel(this, o.x, o.y + HOW_TO_DY[i], line, 22, '#d6dcea'));
        bestRecords
            .titleText()
            .split('\n')
            .forEach((line, i) => addLabel(this, o.x, o.y + BEST_DY + i * BEST_LINE_GAP, line, BEST_FONT_PX, '#ffe066'));
        addButton(this, o.x, o.y + START_DY, 'START', () => this.start());
        onKeyPress(this, ['ENTER', 'SPACE'], () => this.start());

        this.exit = new SceneExit(this);
        // Rotating the device on Title re-decides the logical size (rebuilding the screen at the new size).
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));
        if (import.meta.env.DEV) {
            // QA only, written inline so none of it reaches the production bundle.
            Object.defineProperty(window, '__qa', {
                configurable: true,
                get: () => ({
                    scene: 'Title',
                    demoVisible: true,
                    demoPhase: this.runner.director.phase,
                    demoRounds: this.runner.director.rounds,
                    demoElapsed: this.demoElapsedMs(),
                }),
            });
        }
    }

    update(_time: number, deltaMs: number) {
        const event = this.runner.update(deltaMs);
        if (this.runner.leaving) return;
        if (event?.kind === 'fade-in') this.demoStart = this.runner.clock;
        this.drawDemo();
    }

    private drawDemo() {
        this.demo.draw(demoAt(this.demoElapsedMs(), this.origin));
        this.demo.setOpacity(this.runner.opacity());
    }

    /** Milliseconds into the current demo run, stopped at one cycle while the rebuild fades out. */
    private demoElapsedMs(): number {
        return Math.max(0, Math.min(this.runner.clock - this.demoStart, DEMO_CYCLE_SEC * 1000));
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Title', { relayout: true });
    }

    private start() {
        // The first start request wins; from then on the demo's clock stops.
        if (!this.runner.requestStart()) return;
        if (import.meta.env.DEV) {
            // QA only: `?stage=3` starts that stage, clamped to the last one (stripped from the production bundle).
            const stage = stageFromQuery(window.location.search, STAGE_COUNT);
            if (stage !== null) {
                this.exit.to('Game', { stage });
                return;
            }
        }
        this.exit.to('Game');
    }
}
