import * as Phaser from 'phaser';
import { Scene } from 'phaser';
import { DemoDirector, StartGate } from 'title-demo';
import type { DemoAction } from '../core/demoBot';
import { browserStore } from '../core/highScore';
import { padToggleVisual } from '../core/padToggle';
import { readPadHidden, writePadHidden } from '../core/padSetting';
import {
    REFERENCE_CELL,
    demoLayout,
    isStartKey,
    padToggleIconLayout,
    titleLayout,
    titleSettingsLayout
} from '../core/title';
import {
    TITLE_DEMO_OPTIONS,
    createTitleDemoGame,
    type TitleDemoDetail,
    type TitleDemoState
} from '../core/titleDemo';
import { BoardView } from './boardView';
import { showGameListLink } from 'game-list-link';
import { stageFromQuery } from 'dev-stage';
import { STAGE_MAX } from '../core/startStage';

const BACKGROUND_COLOR = 0x0a1f2f;
const GAME_NAME = 'Minefield Rogue';
const BUTTON_FILL = 0x1e3a5f;
const BUTTON_STROKE = 0x60a5fa;
const BUTTON_LABEL_SIZE = 24;

type Demo = DemoDirector<TitleDemoState, DemoAction, TitleDemoDetail>;

/**
 * The title screen (docs/spec/title.md, docs/spec/title-demo.md): the game name, a demo of a bot playing the
 * first stages, a Start button, and the 「パッド」button that hides the virtual pad and FLAG in `Game`. Start (a
 * release over the button, Enter or Space) starts `Game`; the first request wins. The only storage it touches is the
 * pad setting; it never looks at the start stage or the high score.
 */
export class Title extends Scene
{
    private gate = new StartGate();
    private nameText!: Phaser.GameObjects.Text;
    private buttonBg!: Phaser.GameObjects.Rectangle;
    private buttonLabel!: Phaser.GameObjects.Text;
    private padBg!: Phaser.GameObjects.Rectangle;
    private padIcon!: Phaser.GameObjects.Graphics;
    /** Whether `Game` hides the virtual pad and FLAG (the saved setting; the button switches it). */
    private padHidden = false;
    /** The pointer whose press started on the 「パッド」button (a release switches the setting only for it). */
    private padPressId: number | null = null;
    private view!: BoardView;
    private demo?: Demo;
    /** Elapsed time of this Scene (ms), counted from `update`'s delta. */
    private clock = 0;
    /** What is drawn now (stage, origin, cell): a resize that changes none of it keeps the drawing. */
    private drawnKey = '';

    constructor ()
    {
        super('Title');
    }

    create ()
    {
        showGameListLink(this);
        // Phaser reuses Scene instances: everything is (re)built here, not in field initialisers.
        this.gate = new StartGate();
        this.demo = undefined;
        this.drawnKey = '';
        this.clock = 0;
        this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);
        this.view = new BoardView(this, { originX: 0, originY: 0, cell: REFERENCE_CELL });

        this.nameText = this.add.text(0, 0, GAME_NAME, {
            fontFamily: 'monospace',
            fontStyle: 'bold',
            color: '#ffffff'
        }).setOrigin(0.5);
        // Phaser's own hit test: Rectangle.setSize keeps the hit area in step with the drawn button.
        this.buttonBg = this.add.rectangle(0, 0, 1, 1, BUTTON_FILL, 0.95)
            .setStrokeStyle(2, BUTTON_STROKE)
            .setInteractive({ useHandCursor: true });
        this.buttonLabel = this.add.text(0, 0, 'Start', {
            fontFamily: 'monospace',
            fontSize: BUTTON_LABEL_SIZE,
            fontStyle: 'bold',
            color: '#93c5fd'
        }).setOrigin(0.5);

        this.padHidden = readPadHidden(browserStore());
        this.padPressId = null;
        this.padBg = this.add.rectangle(0, 0, 1, 1, BUTTON_FILL, 0.95)
            .setStrokeStyle(2, BUTTON_STROKE)
            .setInteractive({ useHandCursor: true });
        this.padIcon = this.add.graphics().setScrollFactor(0);

        this.buttonBg.on('pointerup', this.onButtonUp, this);
        this.padBg.on('pointerdown', this.onPadDown, this);
        this.padBg.on('pointerup', this.onPadUp, this);
        // A press that ends off the button does not count for a later release over it.
        this.padBg.on('pointerupoutside', () => {
            this.padPressId = null;
        });
        this.input.keyboard?.on('keydown', this.onKeyDown, this);
        // Space must not scroll the page; the capture belongs to the KeyboardManager, so it is released on shutdown.
        this.input.keyboard?.addCapture('SPACE');
        this.scale.on('resize', this.place, this);
        this.events.once('shutdown', () => {
            this.input.keyboard?.off('keydown', this.onKeyDown, this);
            this.input.keyboard?.removeCapture('SPACE');
            this.scale.off('resize', this.place, this);
            this.view.destroy();
            this.demo = undefined;
        });

        this.place();
    }

    update (_time: number, delta: number)
    {
        const demo = this.demo;
        if (import.meta.env.DEV) {
            // QA only: a read-only view of the scene (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Title',
                demoStage: demo?.state.stage.stageNo ?? null,
                demoPhase: demo?.phase ?? null,
                demoRounds: demo?.rounds ?? null,
                padHidden: this.padHidden,
                padIcon: padToggleVisual(this.padHidden)
            };
        }
        if (!demo || this.gate.leaving) {
            return;
        }

        this.clock += delta;
        const event = demo.tick(this.clock);
        if (event) {
            const stage = demo.state.stage;
            if (event.kind === 'action') {
                this.view.renderChanged(stage, event.detail.changed);
                this.view.updatePlayer(stage);
            } else if (event.kind === 'advance' || event.kind === 'fade-in') {
                // A different stage (maybe another size) is in place: lay it out and draw it again.
                this.drawDemo();
            }
        }
        this.view.setAlpha(demo.opacity(this.clock));
    }

    private place (): void
    {
        const { width, height } = this.scale.gameSize;
        const l = titleLayout(width, height);
        this.nameText.setFontSize(l.fontSize).setPosition(l.centerX, l.nameY);
        this.buttonBg.setSize(l.buttonWidth, l.buttonHeight).setPosition(l.centerX, l.buttonY);
        this.buttonLabel.setPosition(l.centerX, l.buttonY);
        const p = titleSettingsLayout(width);
        this.padBg.setSize(p.width, p.height).setPosition(p.centerX, p.centerY);
        this.drawPadToggleIcon();

        if (!demoLayout(width, height).visible) {
            // Too small to read: the demo stops and is dropped; a new run starts when it fits again.
            this.demo = undefined;
            this.drawnKey = '';
            this.view.destroy();
            return;
        }
        if (!this.demo) {
            this.demo = new DemoDirector(createTitleDemoGame(), TITLE_DEMO_OPTIONS, this.clock);
        }
        this.drawDemo(false);
        this.view.setAlpha(this.demo.opacity(this.clock));
    }

    /** Draws the demo's current stage, centred in the area between the name and the button. */
    private drawDemo (force = true): void
    {
        const demo = this.demo;
        if (!demo) {
            return;
        }
        const { width, height } = this.scale.gameSize;
        const d = demoLayout(width, height);
        const stage = demo.state.stage;
        const layout = {
            originX: Math.round(d.centerX - (stage.width * d.cell) / 2),
            originY: Math.round(d.centerY - (stage.height * d.cell) / 2),
            cell: d.cell
        };
        // The same stage at the same place and size is already on screen (a resize that moved nothing): keep it.
        const key = `${stage.stageNo}:${stage.width}:${layout.originX}:${layout.originY}:${layout.cell}`;
        if (force === false && key === this.drawnKey) {
            return;
        }
        this.drawnKey = key;
        this.view.setLayout(layout);
        this.view.render(stage);
    }

    private onButtonUp (pointer: Phaser.Input.Pointer): void
    {
        // A touch the system cancelled (a notification, a gesture) is not a release over the button.
        if (!pointer.wasCanceled) {
            this.begin();
        }
    }

    private onPadDown (pointer: Phaser.Input.Pointer): void
    {
        this.padPressId = pointer.id;
    }

    /** A release over the 「パッド」button, of the press that started on it, switches the setting (not a start). */
    private onPadUp (pointer: Phaser.Input.Pointer): void
    {
        const own = this.padPressId === pointer.id;
        this.padPressId = null;
        if (!own || pointer.wasCanceled) {
            return;
        }
        this.padHidden = !this.padHidden;
        writePadHidden(browserStore(), this.padHidden);
        this.drawPadToggleIcon();
    }

    /**
     * Draws the pad toggle's figures (docs/spec/title.md "パッドの表示切り替え"): a d-pad at the left and an eye
     * at the right, dimmed and slashed while the virtual pad and FLAG are hidden. No text.
     */
    private drawPadToggleIcon (): void
    {
        const g = this.padIcon;
        if (!g) {
            return;
        }
        const l = padToggleIconLayout(this.scale.gameSize.width);
        const v = padToggleVisual(this.padHidden);
        const color = 0x93c5fd;
        g.clear();
        // The d-pad: a ring with a plus inside.
        g.lineStyle(2, color, v.figureAlpha);
        g.strokeCircle(l.pad.x, l.pad.y, l.pad.radius);
        g.fillStyle(color, v.figureAlpha);
        g.fillRect(l.pad.x - 1.5, l.pad.y - 6, 3, 12);
        g.fillRect(l.pad.x - 6, l.pad.y - 1.5, 12, 3);
        // The eye: an outline with its pupil when shown, only an outline when hidden.
        g.lineStyle(2, color, v.figureAlpha);
        g.strokeEllipse(l.eye.x, l.eye.y, l.eye.rx * 2, l.eye.ry * 2);
        if (v.eye === 'open') {
            g.fillStyle(color, v.figureAlpha);
            g.fillCircle(l.eye.x, l.eye.y, 3);
        }
        // The slashes tell "hidden" even without colour.
        if (v.padSlash) {
            g.lineStyle(2.5, 0xfca5a5, 1);
            g.lineBetween(l.pad.x - 9, l.pad.y + 9, l.pad.x + 9, l.pad.y - 9);
        }
        if (v.eye === 'slashed') {
            g.lineStyle(2.5, 0xfca5a5, 1);
            g.lineBetween(l.eye.x - 10, l.eye.y + 8, l.eye.x + 10, l.eye.y - 8);
        }
    }

    private onKeyDown (event: KeyboardEvent): void
    {
        if (isStartKey(event.code, event.repeat)) {
            this.begin();
        }
    }

    private begin (): void
    {
        if (!this.gate.start()) {
            return;
        }
        // Dev only: `?stage=N` picks the first floor (shared/dev-stage). Data is always passed, because
        // Phaser keeps a Scene's previous start data when given none.
        const stage = import.meta.env.DEV ? stageFromQuery(window.location.search, STAGE_MAX) : null;
        this.scene.start('Game', stage === null ? {} : { stage });
    }
}
