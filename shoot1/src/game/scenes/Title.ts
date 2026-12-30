import { showGameListLink } from 'game-list-link';
import { GameObjects, Scene } from 'phaser';
import { TitleDemoRunner, type DemoGame, type DemoOptions } from 'title-demo';
import {
    DEMO_FADE, DEMO_RUN_SECONDS, TITLE_BOMB, TITLE_BOMB_LABEL_Y, TITLE_HINT_FONT_PX, TITLE_KEY_SIZE,
    TITLE_KEYCAPS, TITLE_MINE_FONT_PX, TITLE_MINE_LABELS, TITLE_MINE_MARKS, TITLE_NAME_FONT_PX, TITLE_NAME_Y, TITLE_PANEL_ALPHA,
    TITLE_PANEL_BOUNDS, TITLE_PANEL_RADIUS, TITLE_SPACE_KEY, TITLE_START_FONT_PX, TITLE_START_H,
    TITLE_START_PULSE_PERIOD_SEC, TITLE_START_PULSE_SCALE, TITLE_START_W, TITLE_START_Y, TITLE_STICK,
    TITLE_VEIL_ALPHA, titleControlsFor
} from '../core/titleLayout';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/constants';
import { RotateGuard } from './rotateGuard';

const FONT = 'monospace';
const UI_DEPTH = 2;
const CENTER_X = GAME_WIDTH / 2;
const CENTER_Y = GAME_HEIGHT / 2;
const START_COLOR = 0x3b82f6;
const KEYCAP_FILL = 0x222233;
const KEYCAP_STROKE = 0x8899bb;
const STICK_FILL = 0x2a2a44;
const STICK_STROKE = 0x9aa0ff;
const BOMB_FILL = 0xcc4400;
const MINE_COLOR = 0xffdd00;

const DEMO_GAME: DemoGame<null, number, null> = {
    start: () => null,
    plan: () => [0],
    play: () => ({ moved: true, roundDone: true, detail: null })
};

const DEMO_OPTIONS: DemoOptions = {
    rounds: 1,
    timing: { stepMs: 0, waitMs: (DEMO_RUN_SECONDS * 1000) / 2, fadeMs: DEMO_FADE * 1000 }
};

/**
 * The first screen: the name, START, the control icons for this device and the game-list link
 * over the real game played by a bot (the Demo scene, which sits below this one).
 */
export class Title extends Scene {
    private runner: TitleDemoRunner<null, number, null> | null = null;
    private curtain!: GameObjects.Rectangle;
    private guard!: RotateGuard;
    private readonly onStartKey = (): void => {
        this.startGame();
    };

    constructor() {
        super('Title');
    }

    create(): void {
        showGameListLink(this);

        this.add.rectangle(CENTER_X, CENTER_Y, GAME_WIDTH, GAME_HEIGHT, 0x000000, TITLE_VEIL_ALPHA)
            .setDepth(0);
        // Opaque fill made transparent afterwards: a rectangle made with alpha 0 never shows its tint.
        this.curtain = this.add.rectangle(CENTER_X, CENTER_Y, GAME_WIDTH, GAME_HEIGHT, 0x000000, 1)
            .setAlpha(0).setDepth(1);

        this.buildTexts();
        this.buildControlIcons();

        // The Demo scene is registered after this one; keep this scene above it.
        this.scene.launch('Demo');
        this.scene.bringToTop();

        // The production game-list link is a fixed HTML overlay above the canvas: hide it while the
        // rotate notice is up so it neither shows over the notice nor stays clickable.
        const listLink = typeof document === 'undefined' ? null : document.getElementById('game-list-link');
        const setListLinkVisible = (visible: boolean) => {
            listLink?.setAttribute('data-visible', visible ? 'true' : 'false');
        };
        this.guard = new RotateGuard(this, (active) => setListLinkVisible(!active));

        const keyboard = this.input.keyboard;
        keyboard?.addCapture('SPACE');
        keyboard?.on('keydown-ENTER', this.onStartKey);
        keyboard?.on('keydown-SPACE', this.onStartKey);
        this.events.once('shutdown', () => {
            this.scene.stop('Demo');
            keyboard?.off('keydown-ENTER', this.onStartKey);
            keyboard?.off('keydown-SPACE', this.onStartKey);
            keyboard?.removeCapture('SPACE');
        });

        this.runner = new TitleDemoRunner(DEMO_GAME, DEMO_OPTIONS);

        if (import.meta.env.DEV) {
            // QA only: a read-only view of the Title and its demo (never part of the production bundle).
            const qa = {};
            Object.defineProperties(qa, {
                scene: { enumerable: true, get: () => 'Title' },
                demoVisible: { enumerable: true, get: () => true },
                demoPhase: { enumerable: true, get: () => this.runner?.director.phase },
                demoRounds: { enumerable: true, get: () => this.runner?.director.rounds },
                clock: { enumerable: true, get: () => this.runner?.clock },
                curtain: { enumerable: true, get: () => this.curtain.alpha }
            });
            (window as unknown as { __qa?: unknown }).__qa = qa;
            this.events.once('shutdown', () => {
                delete (window as unknown as Record<string, unknown>).__qa;
            });
        }
    }

    update(_time: number, delta: number): void {
        const runner = this.runner;
        if (runner === null || runner.leaving) return;

        const event = runner.update(delta);
        if (event !== null && event.kind === 'fade-in') {
            // The screen is black: a new run starts under the lifting curtain.
            this.scene.stop('Demo');
            this.scene.launch('Demo');
            this.scene.bringToTop();
        }
        this.curtain.setAlpha(1 - runner.opacity());
    }

    private buildTexts(): void {
        this.add.text(CENTER_X, TITLE_NAME_Y, 'shoot1', {
            fontFamily: FONT, fontSize: TITLE_NAME_FONT_PX, fontStyle: 'bold', color: '#ffffff',
            stroke: '#000000', strokeThickness: 6
        }).setOrigin(0.5).setDepth(UI_DEPTH);

        const start = this.add.rectangle(CENTER_X, TITLE_START_Y, TITLE_START_W, TITLE_START_H, START_COLOR)
            .setDepth(UI_DEPTH)
            .setInteractive({ useHandCursor: true })
            .on('pointerdown', () => this.startGame());
        start.setStrokeStyle(2, 0xffffff, 0.6);
        const startLabel = this.add.text(CENTER_X, TITLE_START_Y, 'START', {
            fontFamily: FONT, fontSize: TITLE_START_FONT_PX, fontStyle: 'bold', color: '#ffffff',
            stroke: '#000000', strokeThickness: 4
        }).setOrigin(0.5).setDepth(UI_DEPTH + 1);
        // A subtle pulse points at the first thing to press; it never blocks input.
        this.tweens.add({
            targets: [start, startLabel],
            scale: TITLE_START_PULSE_SCALE,
            duration: (TITLE_START_PULSE_PERIOD_SEC * 1000) / 2,
            ease: 'Sine.easeInOut',
            yoyo: true,
            repeat: -1
        });
    }

    private addLabel(
        x: number, y: number, text: string, color = '#ffffff', fontSize = TITLE_HINT_FONT_PX
    ): GameObjects.Text {
        return this.add.text(x, y, text, {
            fontFamily: FONT, fontSize, color,
            stroke: '#000000', strokeThickness: 3
        }).setOrigin(0.5).setDepth(UI_DEPTH);
    }

    private addKeycap(g: GameObjects.Graphics, x: number, y: number, width: number, height: number): void {
        g.fillStyle(KEYCAP_FILL, 0.95);
        g.fillRoundedRect(x - width / 2, y - height / 2, width, height, 5);
        g.lineStyle(2, KEYCAP_STROKE, 1);
        g.strokeRoundedRect(x - width / 2, y - height / 2, width, height, 5);
    }

    /** A small yellow mine pictogram: filled circle, dark outline and short rays. */
    private addMineMark(g: GameObjects.Graphics, x: number, y: number, radius: number): void {
        g.lineStyle(2, MINE_COLOR, 1);
        for (let i = 0; i < 8; i += 1) {
            const a = (i * Math.PI) / 4;
            g.lineBetween(
                x + Math.cos(a) * (radius + 1), y + Math.sin(a) * (radius + 1),
                x + Math.cos(a) * (radius + 3.5), y + Math.sin(a) * (radius + 3.5)
            );
        }
        g.fillStyle(MINE_COLOR, 1);
        g.fillCircle(x, y, radius);
        g.lineStyle(1.5, 0x000000, 1);
        g.strokeCircle(x, y, radius);
    }

    private buildControlIcons(): void {
        const active = titleControlsFor(this.sys.game.device.input.touch);
        const panel = TITLE_PANEL_BOUNDS[active];
        const panelGfx = this.add.graphics().setDepth(UI_DEPTH - 0.5);
        panelGfx.fillStyle(0x000000, TITLE_PANEL_ALPHA);
        panelGfx.fillRoundedRect(
            panel.left, panel.top, panel.right - panel.left, panel.bottom - panel.top, TITLE_PANEL_RADIUS
        );

        const g = this.add.graphics().setDepth(UI_DEPTH);
        const marks = this.add.graphics().setDepth(UI_DEPTH + 0.5);
        if (active === 'keyboard') {
            for (const key of TITLE_KEYCAPS) {
                this.addKeycap(g, key.x, key.y, TITLE_KEY_SIZE, TITLE_KEY_SIZE);
                this.addLabel(key.x, key.y, key.label);
            }
            this.addKeycap(g, TITLE_SPACE_KEY.x, TITLE_SPACE_KEY.y, TITLE_SPACE_KEY.width, TITLE_SPACE_KEY.height);
            this.addLabel(TITLE_SPACE_KEY.labelX, TITLE_SPACE_KEY.y, 'SPACE');
            const mark = TITLE_MINE_MARKS.keyboard;
            this.addMineMark(marks, mark.x, mark.y, mark.radius);
        } else {
            this.add.circle(TITLE_STICK.x, TITLE_STICK.y, TITLE_STICK.radius, STICK_FILL, 0.95)
                .setStrokeStyle(3, STICK_STROKE, 1).setDepth(UI_DEPTH);
            this.add.circle(TITLE_STICK.x, TITLE_STICK.y, 8, STICK_STROKE, 0.95).setDepth(UI_DEPTH);
            this.add.circle(TITLE_BOMB.x, TITLE_BOMB.y, TITLE_BOMB.radius, BOMB_FILL, 0.95)
                .setStrokeStyle(2, 0xffffff, 0.5).setDepth(UI_DEPTH);
            this.addLabel(TITLE_BOMB.x, TITLE_BOMB_LABEL_Y, 'BOMB');
            const mark = TITLE_MINE_MARKS.touch;
            this.addMineMark(marks, mark.x, mark.y, mark.radius);
        }
        const label = TITLE_MINE_LABELS[active];
        this.addLabel(label.x, label.y, 'MINE', '#ffdd00', TITLE_MINE_FONT_PX);
    }

    private startGame(): void {
        if (this.guard.active) return;
        if (this.runner === null || !this.runner.requestStart()) return;
        this.scene.stop('Demo');
        this.scene.start('Game');
    }
}
