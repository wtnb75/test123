import { Math as PMath, Scene, type GameObjects } from 'phaser';
import { TitleDemoRunner } from 'title-demo';
import { PARAMS } from '../params';
import { DEMO_RUN_GAME, DEMO_RUN_OPTIONS } from '../logic/demoRun';
import type { Layout } from '../logic/layout';
import { ruleMarks } from '../logic/marks';
import { animalShape } from '../logic/popShape';
import { newRun } from '../logic/stage';
import { computeTitleLayout } from '../logic/titleLayout';
import type { DemoData } from './DemoGame';
import { addButton, addLabel, applyLayout, fadeInScene } from './ui';
import { showGameListLink } from 'game-list-link';
import { stageFromQuery } from 'dev-stage';

const DEPTH_VEIL = 0;
const DEPTH_CURTAIN = 1;
const DEPTH_UI = 2;
const STROKE = '#000000';
const STROKE_WIDTH = 4;
/** Horizontal offset of each rule mark group from the centre, and of its icon / text from the group centre. */
const RULE_GAP_X = 160;
const RULE_ICON_X = -64;
const RULE_TEXT_X = 40;
const RULE_ICON_SCALE = 0.85;

interface IconPalette {
    dark: number;
    mid: number;
    light: number;
    outline: number;
    nose: number;
    eye: number;
    innerEar: number;
}

const ICONS: Record<'mole' | 'cat', IconPalette> = {
    mole: { dark: 0x5c3716, mid: 0x8b5a2b, light: 0xb8834f, outline: 0x1a0f05, nose: 0xf0a58f, eye: 0x111111, innerEar: 0xf4a6b6 },
    cat: { dark: 0x8a4a08, mid: 0xffb74d, light: 0xffe0b2, outline: 0x4a2a08, nose: 0, eye: 0x111111, innerEar: 0xf4a6b6 },
};

/** Draws a small mole or cat head icon centred at (x, y): the same shapes as the Pop, scaled down. */
const drawAnimalIcon = (scene: Scene, kind: 'mole' | 'cat', x: number, y: number, scale: number): void => {
    const g = scene.add.graphics().setPosition(x, y).setScale(scale).setDepth(DEPTH_UI);
    const shape = animalShape(kind);
    const p = ICONS[kind];
    const vectors = (points: readonly { x: number; y: number }[]) => points as unknown as PMath.Vector2[];
    if (shape.ears) {
        for (const ear of shape.ears) {
            const [a, b, c] = ear.points;
            g.fillStyle(p.mid, 1);
            g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
            g.lineStyle(PARAMS.popOutlinePx, p.outline, 1);
            g.strokeTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
            const [ia, ib, ic] = ear.inner;
            g.fillStyle(p.innerEar, 1);
            g.fillTriangle(ia.x, ia.y, ib.x, ib.y, ic.x, ic.y);
        }
    }
    g.fillStyle(p.dark, 1);
    g.fillPoints(vectors(shape.hull), true);
    g.fillStyle(p.mid, 1);
    g.fillPoints(vectors(shape.inner), true);
    g.fillStyle(p.light, 1);
    g.fillCircle(shape.highlight.x, shape.highlight.y, shape.highlight.r);
    g.lineStyle(PARAMS.popOutlinePx, p.outline, 1);
    g.strokePoints(vectors(shape.hull), true);
    g.fillStyle(p.eye, 1);
    for (const eye of shape.eyes) g.fillCircle(eye.x, eye.y, eye.r);
    if (shape.nose) {
        g.fillStyle(p.nose, 1);
        g.fillCircle(shape.nose.x, shape.nose.y, shape.nose.r);
    }
};

/**
 * The first screen: the game name, the rule marks (mole ✓ +10, cat ✗ -20) and START over the real game played
 * by a bot (the Demo scene, which sits below this one). The shared clock rebuilds the demo now and then behind
 * a black curtain. The controls are shown by the demo and by the guide at the start of play (no sentences).
 */
export class Title extends Scene {
    private runner: TitleDemoRunner<null, 0, null> | null = null;
    private curtain!: GameObjects.Rectangle;
    private layout!: Layout;

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        this.layout = applyLayout(this);
        const t = computeTitleLayout(this.layout);
        const cx = this.layout.viewW / 2;
        const { viewW, viewH } = this.layout;
        fadeInScene(this);

        // The demo is the backdrop: a veil for legibility, a curtain for the rebuilds, then the texts.
        this.add.rectangle(cx, viewH / 2, viewW, viewH, 0x000000, PARAMS.titleVeilAlpha).setDepth(DEPTH_VEIL);
        this.curtain = this.add.rectangle(cx, viewH / 2, viewW, viewH, 0x000000, 1).setAlpha(0).setDepth(DEPTH_CURTAIN);
        const outline = (label: GameObjects.Text) => label.setStroke(STROKE, STROKE_WIDTH).setDepth(DEPTH_UI);
        outline(addLabel(this, cx, t.nameY, 'モグラ巡り', 96));
        ruleMarks().forEach((mark, i) => {
            const gx = cx + (i === 0 ? -RULE_GAP_X : RULE_GAP_X);
            drawAnimalIcon(this, mark.kind, gx + RULE_ICON_X, t.rulesY + 6, RULE_ICON_SCALE);
            outline(addLabel(this, gx + RULE_TEXT_X, t.rulesY, `${mark.mark} ${mark.label}`, t.ruleSize, mark.color));
        });
        addButton(this, cx, t.buttonY, '▶ START', () => this.begin(), DEPTH_UI);

        this.input.keyboard?.on('keydown-ENTER', this.onKey, this);
        this.input.keyboard?.on('keydown-SPACE', this.onKey, this);
        this.events.once('shutdown', () => {
            this.input.keyboard?.off('keydown-ENTER', this.onKey, this);
            this.input.keyboard?.off('keydown-SPACE', this.onKey, this);
            // Whatever way the Title ends, the demo behind it does not outlive it.
            this.scene.stop('Demo');
        });

        this.runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        const data: DemoData = { layout: this.layout };
        this.scene.launch('Demo', data);
        this.scene.bringToTop();
    }

    update(_time: number, delta: number) {
        const runner = this.runner;
        if (runner === null || runner.leaving) return;

        const event = runner.update(delta);
        if (event !== null && event.kind === 'fade-in') {
            // The screen is black: a new board starts under the lifting curtain.
            const data: DemoData = { layout: this.layout };
            this.scene.stop('Demo');
            this.scene.launch('Demo', data);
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
            };
        }
    }

    private onKey(event: KeyboardEvent) {
        if (!event.repeat) this.begin();
    }

    private begin() {
        if (this.runner === null || !this.runner.requestStart()) return;
        this.scene.stop('Demo');
        // Dev only: `?stage=N` picks the first stage (shared/dev-stage).
        const stage = import.meta.env.DEV ? stageFromQuery(window.location.search, PARAMS.stageBoards.length) : null;
        this.scene.start('Game', stage === null ? newRun() : { ...newRun(), stage });
    }
}
