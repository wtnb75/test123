import * as Phaser from 'phaser';
import { Scene } from 'phaser';
import { DemoDirector, StartGate } from 'title-demo';
import { GLYPH_OUTLINE_COLOR, scaledDimension, scaledFont } from '../core/cellAppearance';
import { CORRIDOR_GLYPH } from '../core/corridor';
import { browserStore } from '../core/highScore';
import { padToggleVisual } from '../core/padToggle';
import { readPadHidden, writePadHidden } from '../core/padSetting';
import {
    demoFloorFrame,
    demoLayout,
    isStartKey,
    padToggleIconLayout,
    titleLayout,
    titleSettingsLayout,
    type DemoFloorContent,
    type DemoFloorFrame,
    type DemoLayout,
    type DemoRect
} from '../core/title';
import {
    TITLE_DEMO_OPTIONS,
    createTitleDemoGame,
    type TitleDemoAction,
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
/** Depths: the demo sits under the background-coloured covers that clip it, and the UI sits above them. */
const CORRIDOR_MARK_DEPTH = 4;
const DEMO_COVER_DEPTH = 8;
const TITLE_UI_DEPTH = 10;

type Demo = DemoDirector<TitleDemoState, TitleDemoAction, TitleDemoDetail>;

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
    /** One board per visited room of the floor shown now (rooms stay drawn once entered, as in `Game`). */
    private views: Array<BoardView | undefined> = [];
    /** The floor the views belong to: a new floor drops all boards. */
    private viewFloor?: unknown;
    private demo?: Demo;
    /** Elapsed time of this Scene (ms), counted from `update`'s delta. */
    private clock = 0;
    /** What is drawn now (floor viewport and contents): a resize that changes none of it keeps the drawing. */
    private drawnKey = '';
    /** The "#" marks of every corridor walked on the floor shown now. */
    private corridorMarks: Phaser.GameObjects.Text[] = [];
    /** Opacity last applied to the corridor marks (the demo's fade). */
    private corridorAlpha = 1;
    /** Background-coloured rectangles that mask the demo outside its current clip rect (top, bottom, left, right). */
    private covers: Phaser.GameObjects.Rectangle[] = [];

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
        this.views = [];
        this.viewFloor = undefined;
        this.drawnKey = '';
        this.clock = 0;
        this.corridorMarks = [];
        this.corridorAlpha = 1;
        this.cameras.main.setBackgroundColor(BACKGROUND_COLOR);
        this.covers = Array.from({ length: 4 }, () => this.add.rectangle(0, 0, 1, 1, BACKGROUND_COLOR, 1)
            .setOrigin(0)
            .setDepth(DEMO_COVER_DEPTH)
            .setVisible(false));

        this.nameText = this.add.text(0, 0, GAME_NAME, {
            fontFamily: 'monospace',
            fontStyle: 'bold',
            color: '#ffffff'
        }).setOrigin(0.5).setDepth(TITLE_UI_DEPTH);
        // Phaser's own hit test: Rectangle.setSize keeps the hit area in step with the drawn button.
        this.buttonBg = this.add.rectangle(0, 0, 1, 1, BUTTON_FILL, 0.95)
            .setStrokeStyle(2, BUTTON_STROKE)
            .setInteractive({ useHandCursor: true })
            .setDepth(TITLE_UI_DEPTH);
        this.buttonLabel = this.add.text(0, 0, 'Start', {
            fontFamily: 'monospace',
            fontSize: BUTTON_LABEL_SIZE,
            fontStyle: 'bold',
            color: '#93c5fd'
        }).setOrigin(0.5).setDepth(TITLE_UI_DEPTH);

        this.padHidden = readPadHidden(browserStore());
        this.padPressId = null;
        this.padBg = this.add.rectangle(0, 0, 1, 1, BUTTON_FILL, 0.95)
            .setStrokeStyle(2, BUTTON_STROKE)
            .setInteractive({ useHandCursor: true })
            .setDepth(TITLE_UI_DEPTH);
        this.padIcon = this.add.graphics().setScrollFactor(0).setDepth(TITLE_UI_DEPTH);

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
            this.clearCorridorMarks();
            this.clearViews();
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
                demoVisible: demo !== undefined,
                demoStage: demo?.state.floor.stageNo ?? null,
                demoRoom: demo?.state.floorState.roomIndex ?? null,
                demoMode: demo?.state.mode ?? null,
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
            if (event.kind === 'action') {
                this.playDetail(event.detail, demo);
            } else if (event.kind === 'advance' || event.kind === 'fade-in') {
                // A new floor (or a rebuilt run) is in place: lay it out and draw it again.
                this.drawDemo();
            }
        }
        this.applyDemoAlpha(demo);
    }

    private applyDemoAlpha (demo: Demo): void
    {
        const alpha = demo.opacity(this.clock);
        for (const view of this.views) {
            view?.setAlpha(alpha);
        }
        if (alpha === this.corridorAlpha) {
            return;
        }
        this.corridorAlpha = alpha;
        for (const mark of this.corridorMarks) {
            mark.setAlpha(alpha);
        }
    }

    /** Draws what one action changed: the room's cells, or the switch to the corridor / next room. */
    private playDetail (detail: TitleDemoDetail, demo: Demo): void
    {
        if (detail.kind === 'room') {
            const index = demo.state.floorState.roomIndex;
            const stage = demo.state.floorState.current;
            const view = this.views[index];
            if (view) {
                view.renderChanged(stage, detail.changed);
                view.updatePlayer(stage);
                return;
            }
        }
        this.drawDemo();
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
            this.clearCorridorMarks();
            this.clearViews();
            this.hideCovers();
            return;
        }
        if (!this.demo) {
            this.demo = new DemoDirector(createTitleDemoGame(), TITLE_DEMO_OPTIONS, this.clock);
        }
        this.drawDemo(false);
        this.applyDemoAlpha(this.demo);
    }

    /**
     * The floor viewport of the demo (docs/spec/title-demo.md "レイアウト"): every visited room and every walked
     * corridor shares the floor's grid; the cell fits the current (or source) room, the window is centred on the
     * current room's centre (or follows the player while walking a corridor) with the content clipped around it.
     */
    private floorFrame (d: DemoLayout, state: TitleDemoState): DemoFloorFrame
    {
        const floor = state.floor;
        const activeIndex = state.floorState.roomIndex;
        const stage = state.floorState.current;
        const origin = floor.layout.roomOrigin[activeIndex];
        const walking = state.mode === 'corridor' && state.walk !== undefined;
        const player = walking && state.walk
            ? state.walk.cells[state.walk.index]
            : { x: origin.x + stage.player.x, y: origin.y + stage.player.y };
        const view = walking
            ? player
            : { x: origin.x + Math.floor(stage.width / 2), y: origin.y + Math.floor(stage.height / 2) };
        const content: DemoFloorContent = {
            rooms: floor.rooms.flatMap((_, index) => {
                if (!state.visited[index]) {
                    return [];
                }
                const room = state.floorState.roomAt(index);
                return [{ index, origin: floor.layout.roomOrigin[index], width: room.width, height: room.height }];
            }),
            corridors: floor.layout.corridors.filter((_, index) => state.walked[index]),
            player,
            focus: { width: stage.width, height: stage.height },
            view,
            edgePad: walking ? 0 : 1
        };
        return demoFloorFrame(d, content);
    }

    /** The key of the floor on screen (viewport, rooms and visible corridor cells): unchanged means nothing to redraw. */
    private displayKey (d: DemoLayout, state: TitleDemoState, frame: DemoFloorFrame): string
    {
        const area = `${d.centerX}:${d.regionTop}:${d.regionWidth}:${d.regionHeight}`;
        const rooms = frame.rooms
            .map((room) => `${room.index}:${room.x},${room.y},${room.width},${room.height}`)
            .join(';');
        const cells = frame.cells.map((cell) => `${cell.x},${cell.y}`).join(';');
        const c = frame.clip;
        return `f:${area}:${state.floor.stageNo}:${state.floorState.roomIndex}:${state.mode}:${state.walk?.index ?? -1}:${frame.cell}:${frame.originX}:${frame.originY}:${frame.left}:${frame.top}:${rooms}:${cells}:${frame.player.x},${frame.player.y}:${c.x},${c.y},${c.width},${c.height}`;
    }

    /** Draws the demo's floor viewport: every visited room, every walked corridor and the player, between the name and the button. */
    private drawDemo (force = true): void
    {
        const demo = this.demo;
        if (!demo) {
            return;
        }
        const { width, height } = this.scale.gameSize;
        const d = demoLayout(width, height);
        const state = demo.state;
        const frame = this.floorFrame(d, state);
        // The same floor at the same place and size is already on screen (a resize that moved nothing): keep it.
        const key = this.displayKey(d, state, frame);
        if (force === false && key === this.drawnKey) {
            return;
        }
        this.drawnKey = key;
        if (this.viewFloor !== state.floor) {
            this.clearViews();
            this.viewFloor = state.floor;
        }
        this.clearCorridorMarks();
        this.drawFloor(state, frame);
        this.showCovers(frame.clip);
    }

    /** The style of a corridor's "#" at the given cell size. */
    private corridorMarkStyle (cell: number): Phaser.Types.GameObjects.Text.TextStyle
    {
        return {
            fontFamily: 'monospace',
            fontSize: scaledFont(CORRIDOR_GLYPH.size, cell),
            fontStyle: 'bold',
            color: CORRIDOR_GLYPH.color,
            stroke: GLYPH_OUTLINE_COLOR,
            strokeThickness: scaledDimension(CORRIDOR_GLYPH.stroke, cell)
        };
    }

    /**
     * Draws the floor in the shared grid: the visited rooms' boards (cells, walls and doors), the "#" of all walked
     * corridors, and the player's highlight and mark on the walk cell or in the room the player is in.
     */
    private drawFloor (state: TitleDemoState, frame: DemoFloorFrame): void
    {
        const style = this.corridorMarkStyle(frame.cell);
        for (const cell of frame.cells) {
            const x = frame.originX + (cell.x - frame.left) * frame.cell + frame.cell / 2;
            const y = frame.originY + (cell.y - frame.top) * frame.cell + frame.cell / 2;
            this.corridorMarks.push(
                this.add.text(x, y, '#', style).setOrigin(0.5).setDepth(CORRIDOR_MARK_DEPTH).setAlpha(this.corridorAlpha)
            );
        }
        const activeIndex = state.floorState.roomIndex;
        let active: { view: BoardView; room: DemoFloorFrame['rooms'][number] } | undefined;
        for (const room of frame.rooms) {
            const layout = {
                originX: frame.originX + (room.x - frame.left) * frame.cell,
                originY: frame.originY + (room.y - frame.top) * frame.cell,
                cell: frame.cell
            };
            let view = this.views[room.index];
            if (!view) {
                view = new BoardView(this, layout);
                this.views[room.index] = view;
            } else {
                view.setLayout(layout);
            }
            view.setAlpha(this.corridorAlpha);
            view.render(state.floorState.roomAt(room.index));
            view.setPlayerVisible(room.index === activeIndex);
            if (room.index === activeIndex) {
                active = { view, room };
            }
        }
        if (state.mode === 'corridor' && state.walk && active) {
            const stage = state.floorState.current;
            active.view.updatePlayer({
                ...stage,
                player: { x: frame.player.x - active.room.x, y: frame.player.y - active.room.y }
            });
        }
    }

    private clearViews (): void
    {
        for (const view of this.views) {
            view?.destroy();
        }
        this.views = [];
        this.viewFloor = undefined;
    }

    /** Covers everything outside `clip` with the background colour, so the scrolled room and corridor stay in their area. */
    private showCovers (clip: DemoRect): void
    {
        const { width, height } = this.scale.gameSize;
        const x1 = Math.max(0, Math.min(width, clip.x));
        const y1 = Math.max(0, Math.min(height, clip.y));
        const x2 = Math.max(x1, Math.min(width, clip.x + clip.width));
        const y2 = Math.max(y1, Math.min(height, clip.y + clip.height));
        const [top, bottom, left, right] = this.covers;
        top.setPosition(0, 0).setSize(width, y1).setVisible(y1 > 0);
        bottom.setPosition(0, y2).setSize(width, height - y2).setVisible(height - y2 > 0);
        left.setPosition(0, y1).setSize(x1, y2 - y1).setVisible(x1 > 0);
        right.setPosition(x2, y1).setSize(width - x2, y2 - y1).setVisible(width - x2 > 0);
    }

    private hideCovers (): void
    {
        for (const cover of this.covers) {
            cover.setVisible(false);
        }
    }

    private clearCorridorMarks (): void
    {
        for (const mark of this.corridorMarks) {
            mark.destroy();
        }
        this.corridorMarks = [];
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
