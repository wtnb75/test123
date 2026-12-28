import * as Phaser from 'phaser';
import { Scene } from 'phaser';
import { generateFloor, type FloorOptions } from '../core/generator';
import { parseAspectOverride } from '../core/roomAspect';
import { exitMarkers, type ExitTarget, type FloorMap } from '../core/floorLayout';
import {
    BOARD_AREA_SIDE,
    BOARD_AREA_TOP,
    boardArea,
    boardCell,
    cameraScrollRange,
    centerScroll,
    followScroll,
    roomFits,
    type BoardArea,
    type RoomSize,
    type ScrollRange
} from '../core/boardFit';
import { FloorState } from '../core/floor';
import { moveByDelta, chordAtPlayer, movePlayer, toggleFlag } from '../core/rules';
import { RUN_STEP_MS, isDoorExit, runBlockAt, runSteps } from '../core/run';
import { indexOf } from '../core/board';
import { analyzeCurrentState } from '../core/solver';
import { roomExits } from '../core/exits';
import { mapAccepted } from '../core/mapOverlay';
import type { LogicalAnalysis } from '../core/solver';
import type { Position, Stage } from '../core/types';
import { REFERENCE_CELL } from '../core/title';
import { FADE_COLOR, FADE_DEPTH, FADE_LABEL_SIZE, FloorFade, fadeLabel } from '../core/floorFade';
import { BoardView } from './boardView';
import { CorridorView, type CorridorWalkContext } from './corridorView';
import { FloorMapView, type FloorMapFrame } from './floorMapView';
import { GravePanelView } from './gravePanelView';
import { InputController, STAGE_BUTTON_ENABLED, inputKind, type InputActions } from './inputController';
import { StageFlow } from '../core/flow';
import { graveCauseOf, isNewRecord } from '../core/gravePanel';
import { restartButtonAt, restartButtonLayout, type ButtonBox, type RestartButtonLayout, type RestartChoice } from '../core/restartButtons';
import { HIGHSCORE_KEY, browserStore, createSessionBest, currentHighScore, recordScore, safeGetItem, safeSetItem } from '../core/highScore';
import { STAGE_MAX, parseStagePrompt, resolveStartStage } from '../core/startStage';
import {
    DEFAULT_STAGE_BUTTON_WIDTH,
    ENTER_ROOM_MESSAGE,
    HUD_BAND_ALPHA,
    HUD_BAND_COLOR,
    HUD_BAND_DEPTH,
    HUD_GAP,
    HUD_LEFT,
    HUD_LEGEND_FONT,
    HUD_MESSAGE_FONT,
    HUD_MESSAGE_Y,
    HUD_TEXT_DEPTH,
    hudBandHeight,
    LEGEND_TEXT,
    fitFontSize,
    flagMessage,
    hudLegendTop,
    hudRowWidth,
    invalidStageMessage,
    jumpMessage,
    resultMessage,
    stageStartMessage,
    statusLine,
    STATUS_FONT_MAX
} from '../core/hudText';

const BOARD_ORIGIN_X = BOARD_AREA_SIDE;
const BOARD_ORIGIN_Y = BOARD_AREA_TOP;
/** Space under the floor's last row that the camera may show (px). */
const BOARD_BOTTOM_MARGIN = 40;
const CAMERA_FOLLOW_MARGIN_CELLS = 4;
const START_STAGE_KEY = 'minefield-rogue-start-stage';
const DEATH_DELAY_MS = 600;
/** Exit arrows: how many at most (a room's entry, two exits and two loop doors), and the gap below the HUD band (spec `ExitArrowTopGap`). */
const EXIT_ARROW_COUNT = 5;
const EXIT_ARROW_TOP_GAP = 18;

// True until the first Game of this page is created: only that game reads `?stage=` (docs/spec.md "開始ステージの決め方").
let firstGameOfPage = true;

// Best score of this page's session: lives outside the Scene so NEW GAME / RETRY keep it.
const sessionBest = createSessionBest();

export class Game extends Scene implements InputActions
{
    camera!: Phaser.Cameras.Scene2D.Camera;
    statusText!: Phaser.GameObjects.Text;
    messageText!: Phaser.GameObjects.Text;
    legendText!: Phaser.GameObjects.Text;
    /** Translucent band behind the HUD rows: keeps them readable when the board is scrolled under them. */
    private hudBand!: Phaser.GameObjects.Rectangle;
    /** The last message shown, so the HUD can be laid out again on resize. */
    private hudMessage = '';
    /** What the HUD texts were last drawn with (width|text): an unchanged row is not drawn again. */
    private messageKey = '';
    private statusKey = '';
    private legendKey = '';
    /** The exit arrows (docs/spec/rooms-and-floors.md: up to three, a branching room's entry and two exits). */
    exitArrows: Phaser.GameObjects.Text[] = [];
    /** The board drawings: room A from the start, room B once the player has entered it (each room keeps its own). */
    private views: Array<BoardView | undefined> = [];
    /** Where the rooms and the corridors sit on the floor's grid. */
    private layout!: FloorMap;
    stageData!: Stage;
    /** The three rooms of the floor (A, B, C) and the one the player is in (docs/spec/rooms-and-floors.md). */
    floorState = new FloorState([]);
    /** The size of one cell (px) on this floor and screen, the play area, and the scrolls the camera may take (docs/spec/board-render.md "盤面の大きさと位置"). */
    private cell = REFERENCE_CELL;
    private area: BoardArea = boardArea(0, 0);
    /** The range the camera may take (the floor's, widened to the centring scrolls: a drag and the centring), and the floor's own (the follow). */
    private scrollRange: ScrollRange = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    private followRange: ScrollRange = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    flow = new StageFlow();
    store = browserStore();
    /** The input processing (keys, pointer, virtual pad, long press); the Scene passes only the game operations. */
    private inputController!: InputController;
    /** The run in progress (docs/spec.md "走る"): its direction and the time of its next step. */
    private run?: { dir: Position; left: number; nextAt: number };
    /** The walk after a tap on a non-adjacent opened cell (docs/spec.md "タップで歩く"): the cells still to step on. */
    private travel?: { cells: Position[]; nextAt: number };
    /** The floor map (docs/spec/floor-map.md) and the corridor walk in progress (docs/spec/rooms-and-floors.md). */
    private floorMap!: FloorMapView;
    private corridor!: CorridorView;
    /** The black cover and its label while the next floor is entered (docs/spec/floor-fade.md). */
    private fade = new FloorFade();
    private fadeCover?: Phaser.GameObjects.Rectangle;
    private fadeText?: Phaser.GameObjects.Text;
    gameOverLogical?: LogicalAnalysis;
    gameOverStageNo = 0;
    /** The game-over buttons (backgrounds and labels) while they are on screen. */
    restartButtons?: Record<keyof RestartButtonLayout, { bg: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }>;
    /** Where the game-over buttons are now (set when they appear, redone on every resize while shown). */
    restartLayout?: RestartButtonLayout;
    /** The gravestone panel objects and what it says while it is shown. */
    private grave!: GravePanelView;

    constructor ()
    {
        super('Game');
    }

    create ()
    {
        this.camera = this.cameras.main;
        this.camera.setBackgroundColor(0x0a1f2f);
        this.hudBand = this.add.rectangle(0, 0, this.camera.width, 0, HUD_BAND_COLOR, HUD_BAND_ALPHA)
            .setOrigin(0)
            .setScrollFactor(0)
            .setDepth(HUD_BAND_DEPTH)
            .setVisible(false);

        this.messageText = this.add.text(HUD_LEFT, HUD_MESSAGE_Y, '', {
            fontFamily: 'monospace',
            fontSize: HUD_MESSAGE_FONT,
            color: '#c6deff'
        }).setScrollFactor(0).setDepth(HUD_TEXT_DEPTH);

        this.statusText = this.add.text(HUD_LEFT, 0, '', {
            fontFamily: 'monospace',
            fontSize: STATUS_FONT_MAX,
            color: '#ffffff'
        }).setScrollFactor(0).setDepth(HUD_TEXT_DEPTH);

        // Phaser reuses this instance on scene.start: the new Text objects have not been drawn with any key yet.
        this.messageKey = '';
        this.statusKey = '';
        this.legendKey = '';
        this.legendText = this.add.text(HUD_LEFT, 0, LEGEND_TEXT, {
            fontFamily: 'monospace',
            fontSize: HUD_LEGEND_FONT,
            color: '#c6deff'
        }).setScrollFactor(0).setDepth(HUD_TEXT_DEPTH).setVisible(false);

        const makeArrow = (): Phaser.GameObjects.Text => this.add.text(0, 0, '', {
            fontFamily: 'monospace',
            fontSize: 20,
            fontStyle: 'bold',
            color: '#ffa502',
            stroke: '#0b1220',
            strokeThickness: 3
        }).setScrollFactor(0).setDepth(10);
        this.exitArrows = Array.from({ length: EXIT_ARROW_COUNT }, makeArrow);
        // Phaser reuses this instance on scene.start: the views start fresh, with their own new drawings.
        this.floorMap = new FloorMapView(this);
        this.corridor = new CorridorView(this);
        this.grave = new GravePanelView(this);
        // The cover is in front of everything else and never takes input. A reused instance starts with no fade.
        this.fade = new FloorFade();
        this.fadeCover = this.add.rectangle(0, 0, this.scale.width, this.scale.height, FADE_COLOR)
            .setOrigin(0, 0).setScrollFactor(0).setDepth(FADE_DEPTH).setVisible(false);
        this.fadeText = this.add.text(this.scale.width / 2, this.scale.height / 2, '', {
            fontFamily: 'monospace',
            fontSize: FADE_LABEL_SIZE,
            fontStyle: 'bold',
            color: '#ffffff'
        }).setOrigin(0.5).setScrollFactor(0).setDepth(FADE_DEPTH + 1).setVisible(false);

        // Phaser reuses this instance on scene.start: a new game starts with FLAG off and no input lock.
        this.run = undefined;
        this.travel = undefined;
        this.inputController = new InputController(this, this, this.store);
        this.startFirstStage();
        this.layoutVirtualControls();

        this.scale.on('resize', this.onResize, this);
        // Phaser pauses the loop while the page is hidden, so the run is stopped by the event, not by update().
        this.game.events.on(Phaser.Core.Events.HIDDEN, this.stopRun, this);

        this.events.once('shutdown', () => {
            this.scale.off('resize', this.onResize, this);
            this.game.events.off(Phaser.Core.Events.HIDDEN, this.stopRun, this);
            this.inputController.destroy();
            this.fade.cancel();
            this.fadeCover = undefined;
            this.fadeText = undefined;
            this.corridor.cancel();
            this.destroyViews();
            this.restartButtons = undefined;
            this.restartLayout = undefined;
            this.grave.destroy();
        });
    }

    /** `fromFade`: the next floor is generated behind the cover; every other start (jump, retry, first) drops the fade. */
    private startStage (stageNo: number, fromFade = false): void
    {
        if (!fromFade) {
            this.cancelFade();
        }
        this.floorMap.hide();
        this.flow.reset();
        this.inputController.resetStageInput();
        this.run = undefined;
        this.travel = undefined;
        this.gameOverLogical = undefined;
        this.grave.clearInfo();
        this.corridor.cancel();
        this.destroyViews();
        const floor = generateFloor(stageNo, this.floorOptions());
        this.floorState = new FloorState(floor.rooms, floor.graph);
        this.floorMap.setFloor(floor.rooms, floor.graph);
        this.layout = floor.layout;
        this.refreshBoardFit(floor.rooms);
        this.views = floor.rooms.map(() => undefined);
        this.views[this.floorState.roomIndex] = this.makeView(this.floorState.roomIndex);
        this.view.setPlayerGlyph('@');
        this.stageData = this.floorState.current;
        this.renderBoard();
        this.legendText.setVisible(false);
        this.refreshHud(stageStartMessage(inputKind(), this.stageData.stageNo));
        this.placeCameraInRoom();
    }

    /** The dev-only `?aspect=` (docs/spec/rooms-and-floors.md); production ignores it and reads nothing. */
    private floorOptions (): Pick<FloorOptions, 'aspect'> | undefined {
        if (!import.meta.env.DEV) {
            return undefined;
        }
        const aspect = parseAspectOverride(new URLSearchParams(window.location.search).get('aspect'));
        return aspect ? { aspect } : undefined;
    }

    private startFirstStage (): void
    {
        // `?stage=` counts for the first game of the page only; the saved start stage is read (and written) on dev only.
        const first = firstGameOfPage;
        firstGameOfPage = false;
        const start = resolveStartStage(
            new URLSearchParams(window.location.search).get('stage'),
            STAGE_BUTTON_ENABLED ? safeGetItem(this.store, START_STAGE_KEY) : null,
            { first, useSaved: STAGE_BUTTON_ENABLED }
        );
        this.startStage(start.stage);
        // Saved only once the stage has started, so an oversized value can never block later launches.
        if (start.fromQuery && STAGE_BUTTON_ENABLED) {
            safeSetItem(this.store, START_STAGE_KEY, String(start.stage));
        }
    }

    /** The board drawing of room `index`, placed where the floor's grid puts the room (docs/spec/rooms-and-floors.md). */
    private makeView (index: number): BoardView
    {
        const origin = this.roomOriginPx(index);
        return new BoardView(this, { originX: origin.x, originY: origin.y, cell: this.cell });
    }

    /** The room the player is in. */
    private get view (): BoardView
    {
        return this.views[this.floorState.roomIndex] as BoardView;
    }

    private destroyViews (): void
    {
        for (const view of this.views) {
            view?.destroy();
        }
        this.views = [];
    }

    /** The world position (px) of the top-left of room `index`'s first cell. */
    private roomOriginPx (index: number): Position
    {
        const origin = this.layout.roomOrigin[index];
        return { x: BOARD_ORIGIN_X + origin.x * this.cell, y: BOARD_ORIGIN_Y + origin.y * this.cell };
    }

    private renderBoard (): void
    {
        this.view.render(this.stageData, this.gameOverLogical);
        this.updateCameraRange();
    }

    private collectChangedCellIndices (prevStage: Stage, nextStage: Stage): number[]
    {
        if (prevStage.cells === nextStage.cells) {
            return [];
        }

        const changed: number[] = [];
        const len = Math.min(prevStage.cells.length, nextStage.cells.length);
        for (let i = 0; i < len; i += 1) {
            const prev = prevStage.cells[i];
            const next = nextStage.cells[i];
            if (
                prev.revealed !== next.revealed ||
                prev.flagged !== next.flagged ||
                prev.hasBomb !== next.hasBomb ||
                prev.hint !== next.hint
            ) {
                changed.push(i);
            }
        }
        return changed;
    }

    /** Works out the play area and the cell for this screen and the floor's rooms. True when the cell changed. */
    private refreshBoardFit (rooms: readonly RoomSize[]): boolean
    {
        this.area = boardArea(this.camera.width, this.camera.height);
        const cell = boardCell(rooms, this.area);
        const changed = cell !== this.cell;
        this.cell = cell;
        return changed;
    }

    /** The scroll that puts room `index`'s board in the middle of the play area; null when the board does not fit it. */
    private roomCenterScroll (index: number): Position | null
    {
        const room = this.floorMap.floorRooms[index];
        if (!room || !roomFits(room.width, room.height, this.cell, this.area)) {
            return null;
        }
        return centerScroll(this.roomOriginPx(index), room.width, room.height, this.cell, this.area);
    }

    /** The camera on the room the player is in: in the middle of the play area when it fits, else on the player. */
    private placeCameraInRoom (): void
    {
        const scroll = this.roomCenterScroll(this.floorState.roomIndex);
        if (!scroll) {
            this.centerCameraOnPlayer(true);
            return;
        }
        this.camera.setScroll(scroll.x, scroll.y);
        this.roundCameraScroll();
        this.updateGoalArrow();
    }

    private updateCameraRange (): void
    {
        const centers: Position[] = [];
        for (let index = 0; index < this.floorMap.floorRooms.length; index += 1) {
            const scroll = this.roomCenterScroll(index);
            if (scroll) {
                centers.push(scroll);
            }
        }
        const margins = { side: BOARD_ORIGIN_X, top: BOARD_ORIGIN_Y, bottom: BOARD_BOTTOM_MARGIN };
        this.followRange = cameraScrollRange(this.layout.cols, this.layout.rows, this.cell, margins, this.camera, []);
        this.scrollRange = cameraScrollRange(this.layout.cols, this.layout.rows, this.cell, margins, this.camera, centers);
        const { minX, maxX, minY, maxY } = this.scrollRange;
        this.camera.setBounds(minX, minY, maxX - minX + this.camera.width, maxY - minY + this.camera.height);
    }

    /** The cell size changed: every room drawn so far, the corridors' "#" and the walk are drawn again at the new size. */
    private relayoutBoard (): void
    {
        const current = this.floorState.roomIndex;
        this.views.forEach((old, index) => {
            if (!old) {
                return;
            }
            old.destroy();
            const view = this.makeView(index);
            this.views[index] = view;
            if (index === current) {
                view.render(this.stageData, this.gameOverLogical);
                view.setPlayerGlyph(this.gameOverLogical ? '†' : '@');
            } else {
                view.render(this.floorState.roomAt(index));
                view.setPlayerVisible(false);
            }
        });
        this.corridor.relayout(this.corridorContext(), this.flow.inCorridor);
    }

    private onResize (gameSize: Phaser.Structs.Size): void
    {
        this.camera.setSize(gameSize.width, gameSize.height);
        this.layoutFade();
        if (this.refreshBoardFit(this.floorMap.floorRooms)) {
            this.relayoutBoard();
        }
        this.updateCameraRange();
        if (this.flow.inCorridor) {
            this.corridor.follow(this.corridor.elapsedMs, this.corridorContext());
        } else {
            this.placeCameraInRoom();
        }
        this.updateGoalArrow();
        this.layoutVirtualControls();
        this.relayoutRestartButtons(gameSize.width, gameSize.height);
        // The map's area depends on the screen and the HUD band: place it again.
        this.floorMap.invalidatePlace();
        this.floorMap.draw(this.floorMapFrame());
    }

    /** Places the virtual controls and then the HUD rows that keep clear of the STAGE button. */
    private layoutVirtualControls (): void
    {
        this.inputController.layoutControls();
        this.layoutHud();
    }

    promptAndStartStage (): void
    {
        if (!STAGE_BUTTON_ENABLED) {
            return;
        }
        const current = Math.min(this.stageData?.stageNo ?? 1, STAGE_MAX);
        const answer = parseStagePrompt(window.prompt(`Start stage number (1-${STAGE_MAX})`, String(current)));
        if (answer.kind === 'cancel') {
            return;
        }
        if (answer.kind === 'invalid') {
            this.refreshHud(invalidStageMessage(STAGE_MAX));
            return;
        }

        const selected = answer.stage;
        this.hideRestartButtons();
        this.inputController.discardPointerState();
        this.time.removeAllEvents();
        this.startStage(selected);
        safeSetItem(this.store, START_STAGE_KEY, String(selected));
        this.refreshHud(jumpMessage(selected));
    }

    /** HUD wording of a move / chord result (spec "メッセージの文言"). */
    private messageOf (out: { result: { status: 'alive' | 'dead' | 'goal' | 'door'; message?: string }; changedCellIndices?: number[] }): string
    {
        return resultMessage(out.result.status, out.result.message, out.changedCellIndices?.length ?? 0, inputKind());
    }

    /** Puts `message` on the message line and rebuilds the status line from the current stage and high score. */
    refreshHud (message: string): void
    {
        this.hudMessage = message;
        this.layoutHud();

        if (import.meta.env.DEV) {
            // QA only: a read-only view of the state (never part of the production bundle).
            const flow = this.flow;
            const stage = this.stageData;
            const floorMap = this.floorMap;
            const flagModeNow = (): boolean => this.inputController.flagMode;
            const camera = this.camera;
            const cellNow = (): number => this.cell;
            const areaNow = (): BoardArea => this.area;
            const originNow = (): Position => this.roomOriginPx(this.floorState.roomIndex);
            const fadeStageNow = (): string => this.fade.stage;
            const graveNow = () => this.grave.qaState(this.camera.width, this.camera.height, this.hudBand.height);
            const layoutNow = (): FloorMap => this.layout;
            (window as unknown as { __qa?: unknown }).__qa = {
                get phase () { return flow.phase; },
                get mapAlpha () { return floorMap.alpha; },
                get flagMode () { return flagModeNow(); },
                get fadeStage () { return fadeStageNow(); },
                message,
                get cell () { return cellNow(); },
                get origin () { return originNow(); },
                get grave () {
                    const g = graveNow();
                    return g ? { charWidth: g.charWidth, variant: g.layout.variant, fontPx: g.layout.fontPx, rowHeight: g.layout.rowHeight, rowWidth: g.rowWidth, rowLength: g.rowLength } : null;
                },
                get scroll () { return { x: camera.scrollX, y: camera.scrollY }; },
                get area () { return { ...areaNow() }; },
                room: String.fromCharCode(65 + this.floorState.roomIndex),
                roomIndex: this.floorState.roomIndex,
                get roomSizes () { return floorMap.floorRooms.map((r) => ({ width: r.width, height: r.height })); },
                get floorSize () { return { cols: layoutNow().cols, rows: layoutNow().rows }; },
                doorSide: stage.doorSide,
                doors: (stage.doors ?? []).map((door) => ({ x: door.cell.x, y: door.cell.y, side: door.side })),
                corridorLengths: this.layout.corridors.map((cells) => cells.length),
                hudBandHeight: this.hudBand.height,
                arrows: this.exitArrows.filter((arrow) => arrow.text !== '').map((arrow) => ({ text: arrow.text, x: arrow.x, y: arrow.y })),
                goalKind: stage.goalKind,
                status: this.statusText.text,
                stage: stage.stageNo,
                width: stage.width,
                height: stage.height,
                player: { x: stage.player.x, y: stage.player.y },
                goal: { x: stage.goal.x, y: stage.goal.y },
                bombs: stage.cells.map((cell) => cell.hasBomb),
                revealed: stage.cells.map((cell) => cell.revealed),
                flagged: stage.cells.map((cell) => cell.flagged)
            };
        }
    }

    /**
     * Lays the HUD rows out (spec "HUD のメッセージとステータス"): message, status, then the legend (game over).
     * Message and status stay left of the STAGE button; the legend sits below the button.
     */
    private layoutHud (): void
    {
        const area = this.inputController.stageSelectArea;
        const rowWidth = hudRowWidth(this.camera.width, STAGE_BUTTON_ENABLED ? (area?.width ?? DEFAULT_STAGE_BUTTON_WIDTH) : null);

        // Redrawing a Text re-uploads its texture: only rows whose width or text changed are drawn again.
        const messageKey = `${rowWidth}|${this.hudMessage}`;
        if (messageKey !== this.messageKey) {
            this.messageKey = messageKey;
            this.messageText.setWordWrapWidth(rowWidth, true).setText(this.hudMessage);
        }
        this.messageText.setPosition(HUD_LEFT, HUD_MESSAGE_Y);

        const highscore = currentHighScore(this.store, HIGHSCORE_KEY, sessionBest);
        const status = statusLine(this.stageData.stageNo, highscore);
        const statusKey = `${rowWidth}|${status}`;
        if (statusKey !== this.statusKey) {
            this.statusKey = statusKey;
            this.statusText.setWordWrapWidth(0);
            this.statusText.setText(status);
            const fit = fitFontSize((size) => this.statusText.setFontSize(size).width, rowWidth);
            this.statusText.setFontSize(fit.size);
            if (fit.wrap) {
                this.statusText.setWordWrapWidth(rowWidth, true);
            }
        }
        this.statusText.setPosition(HUD_LEFT, this.messageText.y + this.messageText.height + HUD_GAP);

        if (this.legendText.visible) {
            const statusBottom = this.statusText.y + this.statusText.height;
            const legendKey = `${this.camera.width}`;
            if (legendKey !== this.legendKey) {
                this.legendKey = legendKey;
                this.legendText.setWordWrapWidth(this.camera.width - 2 * HUD_LEFT, true);
            }
            this.legendText.setPosition(HUD_LEFT, hudLegendTop(statusBottom, area ? area.bottom : null, HUD_GAP));
        }

        // The band covers every visible row: it follows wraps, the legend row and resizes.
        const bottoms = [this.messageText.y + this.messageText.height, this.statusText.y + this.statusText.height];
        if (this.legendText.visible) {
            bottoms.push(this.legendText.y + this.legendText.height);
        }
        const bandHeight = hudBandHeight(bottoms);
        this.hudBand.setSize(this.camera.width, bandHeight).setVisible(bandHeight > 0);
        // The arrows keep below the band: a band that grew (the HUD wrapped) moves them.
        this.updateGoalArrow();
    }

    private revealAllBombs (): void
    {
        for (const cell of this.stageData.cells) {
            if (cell.hasBomb) {
                cell.revealed = true;
            }
        }
    }

    private centerCameraOnPlayer (force = false): void
    {
        const origin = this.roomOriginPx(this.floorState.roomIndex);
        // A room that fits the play area stays where it was put: the whole board is in view (docs/spec/board-render.md).
        if (this.roomCenterScroll(this.floorState.roomIndex)) {
            this.updateGoalArrow();
            return;
        }

        const px = origin.x + this.stageData.player.x * this.cell + this.cell / 2;
        const py = origin.y + this.stageData.player.y * this.cell + this.cell / 2;

        if (!force) {
            const margin = CAMERA_FOLLOW_MARGIN_CELLS * this.cell;
            const left = this.camera.scrollX + margin;
            const top = this.camera.scrollY + margin;
            const right = this.camera.scrollX + this.camera.width - margin;
            const bottom = this.camera.scrollY + this.camera.height - margin;
            if (px >= left && px <= right && py >= top && py <= bottom) {
                this.updateGoalArrow();
                return;
            }
        }

        this.centerCameraOnPoint(px, py);
    }

    /** Puts the camera's centre on a world point, as near as the floor's bounds allow. */
    private centerCameraOnPoint (px: number, py: number): void
    {
        const scroll = followScroll({ x: px, y: py }, this.camera, this.followRange);

        this.camera.setScroll(scroll.x, scroll.y);
        this.roundCameraScroll();
        this.updateGoalArrow();
    }

    /**
     * Keeps the camera on whole pixels: an odd screen width puts the scroll on a half pixel, which shifts
     * the cell edges of the board's render textures against the rest of the picture (docs/spec/board-render.md).
     */
    private roundCameraScroll (): void
    {
        this.camera.setScroll(Math.round(this.camera.scrollX), Math.round(this.camera.scrollY));
    }

    /** The exits to point at from the room the player is in (docs/spec/rooms-and-floors.md "画面外の出口の矢印"). */
    private exitTargets (): ExitTarget[]
    {
        return roomExits(this.stageData, this.floorState.roomIndex, this.roomOriginPx(this.floorState.roomIndex), this.cell);
    }

    private updateGoalArrow (): void
    {
        if (!this.stageData) {
            return;
        }
        const markers = this.flow.inCorridor
            ? []
            : exitMarkers(
                this.exitTargets(),
                { left: this.camera.scrollX, top: this.camera.scrollY, width: this.camera.width, height: this.camera.height },
                undefined,
                // Below the HUD band (it grows when the HUD wraps): the arrows never sit on the status line.
                this.hudBand.height > 0 ? this.hudBand.height + EXIT_ARROW_TOP_GAP : 0
            );
        this.exitArrows.forEach((arrow, i) => {
            const marker = markers[i];
            if (!marker) {
                arrow.setText('');
                return;
            }
            arrow.setText(marker.text);
            // The word is centred on the point: keep the whole word on the screen (a few px from the border).
            const half = arrow.width / 2 + 4;
            const x = Math.min(this.camera.width - half, Math.max(half, marker.x));
            arrow.setPosition(x, marker.y).setOrigin(0.5);
        });
    }

    /** Moves one step in `direction`, or toggles the flag there when `asFlag` (the flag wait and FLAG mode). */
    applyDirectionInput (direction: Position, asFlag: boolean): void
    {
        if (asFlag) {
            this.toggleFlagAt(direction);
            return;
        }

        const out = moveByDelta(this.stageData, direction.x, direction.y);
        this.applyResult(out.stage, out.result.status, this.messageOf(out), out.changedCellIndices, out.result.message, out.result.doorIndex);
    }

    /** Toggles the flag of the neighbour in `direction` (the flag key's second stroke, and the FLAG mode of the pad). */
    toggleFlagAt (direction: Position): void
    {
        this.toggleFlagAtCell({
            x: this.stageData.player.x + direction.x,
            y: this.stageData.player.y + direction.y
        });
    }

    /** Toggles the flag of `target` (a neighbour of the player, unopened; `toggleFlag` ignores anything else). */
    toggleFlagAtCell (target: Position): void
    {
        const nextStage = toggleFlag(this.stageData, target);
        const changedCellIndices = nextStage === this.stageData ? [] : [indexOf(this.stageData, target)];
        const after = nextStage === this.stageData ? null : nextStage.cells[indexOf(nextStage, target)].flagged;
        this.applyResult(nextStage, 'alive', flagMessage(after), changedCellIndices);
    }

    /** The chord at the player's cell: S, the numpad 5 key, or a tap on the player's own cell (docs/spec.md). */
    chordHere (): void
    {
        const out = chordAtPlayer(this.stageData);
        if (out.result.status === 'alive' && out.stage === this.stageData) {
            this.refreshHud(this.messageOf(out));
            return;
        }
        this.applyResult(out.stage, out.result.status, this.messageOf(out), out.changedCellIndices, out.result.message, out.result.doorIndex);
    }

    /** Shift + a move key: a run (docs/spec.md "走る"). The first step is taken at once, the next ones every RUN_STEP_MS. */
    startRun (direction: Position): void
    {
        const stage = this.stageData;
        const next = { x: stage.player.x + direction.x, y: stage.player.y + direction.y };
        if (isDoorExit(stage, next)) {
            // Out through the door: a plain move, the corridor starts.
            this.applyDirectionInput(direction, false);
            return;
        }
        const steps = runSteps(stage, direction);
        if (steps === 0) {
            // The wall gives its message; the down-stairs take one ordinary step (the run cannot enter them, but the
            // key still moves); a cell not open yet gives nothing.
            const block = runBlockAt(stage, next);
            if (block === 'edge' || block === 'goal') {
                this.applyDirectionInput(direction, false);
            }
            return;
        }
        this.run = { dir: direction, left: steps, nextAt: this.time.now + RUN_STEP_MS };
        this.stepRun();
    }

    private stepRun (): void
    {
        if (!this.run) {
            return;
        }
        this.run.left -= 1;
        this.applyDirectionInput(this.run.dir, false);
        // The last cell of the run is taken: from now on the next press acts normally.
        if (this.run && this.run.left === 0) {
            this.stopRun();
        }
    }

    /** The later steps of a run, each RUN_STEP_MS after the previous due time, until the cells it may enter are used up. */
    private advanceRun (): void
    {
        if (!this.run || this.time.now < this.run.nextAt) {
            return;
        }
        // The cadence is kept from the due time, so a late frame does not stretch it; a long stall starts it again
        // from now (no burst of catch-up steps).
        const due = this.run.nextAt + RUN_STEP_MS;
        this.run.nextAt = due < this.time.now ? this.time.now + RUN_STEP_MS : due;
        this.stepRun();
    }

    /** Stops a run or a tap walk (a new press, the map, a hidden page, a death or a goal). */
    stopRun (): void
    {
        this.run = undefined;
        this.travel = undefined;
    }

    /** A tap on a non-adjacent opened cell: the first step at once, the next ones every RUN_STEP_MS. */
    startTravel (cells: Position[]): void
    {
        this.travel = { cells, nextAt: this.time.now + RUN_STEP_MS };
        this.stepTravel();
    }

    private stepTravel (): void
    {
        if (!this.travel) {
            return;
        }
        const [next, ...rest] = this.travel.cells;
        this.travel.cells = rest;
        const out = movePlayer(this.stageData, next);
        this.applyResult(out.stage, out.result.status, this.messageOf(out), out.changedCellIndices, out.result.message, out.result.doorIndex);
        if (this.travel && this.travel.cells.length === 0) {
            this.stopRun();
        }
    }

    private advanceTravel (): void
    {
        if (!this.travel || this.time.now < this.travel.nextAt) {
            return;
        }
        const due = this.travel.nextAt + RUN_STEP_MS;
        this.travel.nextAt = due < this.time.now ? this.time.now + RUN_STEP_MS : due;
        this.stepTravel();
    }

    private hasVisibleStageChange (prevStage: Stage, nextStage: Stage, changedCellIndices?: number[]): boolean
    {
        if (prevStage === nextStage) {
            return false;
        }

        if (
            prevStage.stageNo !== nextStage.stageNo ||
            prevStage.width !== nextStage.width ||
            prevStage.height !== nextStage.height ||
            prevStage.start.x !== nextStage.start.x ||
            prevStage.start.y !== nextStage.start.y ||
            prevStage.goal.x !== nextStage.goal.x ||
            prevStage.goal.y !== nextStage.goal.y
        ) {
            return true;
        }

        if (changedCellIndices != null) {
            return changedCellIndices.length > 0;
        }

        if (prevStage.cells === nextStage.cells) {
            return false;
        }

        const len = prevStage.cells.length;
        if (len !== nextStage.cells.length) {
            return true;
        }

        for (let i = 0; i < len; i += 1) {
            const prev = prevStage.cells[i];
            const next = nextStage.cells[i];
            if (prev.revealed !== next.revealed || prev.flagged !== next.flagged) {
                return true;
            }
        }

        return false;
    }

    private applyResult (
        nextStage: Stage,
        status: 'alive' | 'dead' | 'goal' | 'door',
        message: string,
        changedCellIndices?: number[],
        ruleMessage?: string,
        doorIndex?: number
    ): void
    {
        // Anything but a plain step (death, the goal, a door) ends a run.
        if (status !== 'alive') {
            this.stopRun();
        }
        if (!this.flow.playing) {
            return;
        }

        const prevStage = this.stageData;
        const hasVisibleChange = this.hasVisibleStageChange(prevStage, nextStage, changedCellIndices);
        // A move onto a door redraws the room like a plain move (the corridor starts after it).
        const moved = status === 'alive' || status === 'door';
        const useDiffRender = moved && hasVisibleChange && this.view.canDiff(prevStage, nextStage, this.gameOverLogical);
        this.stageData = nextStage;

        if (status === 'goal') {
            this.renderBoard();
        } else if (moved && useDiffRender) {
            const changedIndices = changedCellIndices ?? this.collectChangedCellIndices(prevStage, nextStage);
            this.view.renderChanged(this.stageData, changedIndices, this.gameOverLogical);
        } else if (moved && hasVisibleChange) {
            this.renderBoard();
        }

        this.view.updatePlayer(this.stageData);
        this.centerCameraOnPlayer();

        if (status === 'dead') {
            this.floorMap.hide();
            this.flow.die();
            this.inputController.discardPointerState();
            this.gameOverStageNo = this.stageData.stageNo;
            const score = this.stageData.stageNo - 1;
            const previousHigh = currentHighScore(this.store, HIGHSCORE_KEY, sessionBest);
            recordScore(this.store, HIGHSCORE_KEY, sessionBest, score);
            this.grave.setInfo({
                stageNo: this.stageData.stageNo,
                cause: graveCauseOf(ruleMessage),
                high: currentHighScore(this.store, HIGHSCORE_KEY, sessionBest),
                record: isNewRecord(score, previousHigh)
            });
            this.view.setPlayerGlyph('†');
            this.gameOverLogical = analyzeCurrentState(this.stageData);
            this.revealAllBombs();
            this.renderBoard();
            this.centerCameraOnPlayer(true);
            this.legendText.setVisible(true);
            this.refreshHud(resultMessage('dead', undefined, 0, inputKind()));
            // After DeathDelay the revealed bombs take input; the buttons come with the gravestone screen.
            this.time.delayedCall(DEATH_DELAY_MS, () => {
                this.flow.showRestart();
            });
            return;
        }

        if (status === 'goal') {
            this.floorMap.hide();
            this.flow.reachGoal();
            this.inputController.discardPointerState();
            this.refreshHud(resultMessage('goal', undefined, 0, inputKind()));
            this.beginFade(this.stageData.stageNo);
            return;
        }

        if (status === 'door') {
            this.startCorridor(message, doorIndex ?? 0);
            return;
        }

        this.refreshHud(message);
    }

    /** The player went out through a door: the room is kept as it is and the player walks the corridor to the other room. */
    private startCorridor (message: string, doorIndex: number): void
    {
        this.flow.enterCorridor();
        this.inputController.discardPointerState();
        this.floorState.commit(this.stageData);
        const route = { ...this.floorState.route(doorIndex), doorIndex };
        this.corridor.start(route, this.corridorContext());
        this.updateGoalArrow();
        this.refreshHud(message);
    }

    /** Shows the floor map from the start of its time (docs/spec/floor-map.md): in play and in a corridor walk only. */
    showMap (): void
    {
        if (!mapAccepted(this.flow.phase)) {
            return;
        }
        // The map (M, MAP) stops a run or a flag wait, and is shown as usual (docs/spec.md "走る").
        this.stopRun();
        this.inputController.cancelFlagWait();
        this.floorMap.show();
        this.floorMap.draw(this.floorMapFrame());
    }

    /** The walk's progress: one corridor cell per `CORRIDOR_STEP_MS` (the walk takes as long as the corridor is long), then the other room is entered. */
    update (_time: number, delta: number): void
    {
        this.floorMap.advance(delta);
        this.advanceFade(delta);
        this.advanceRun();
        this.advanceTravel();
        this.advanceWalk(delta);
        // After the walk, so the map shows the cell and the room of this frame.
        if (this.floorMap.shown) {
            this.floorMap.draw(this.floorMapFrame());
        }
    }

    /** What the floor map view needs for this frame: the floor, what was entered and walked, and the player's cell on its grid. */
    private floorMapFrame (): FloorMapFrame
    {
        const walkedCell = this.flow.inCorridor ? this.corridor.floorCell(this.layout) : undefined;
        const origin = this.layout.roomOrigin[this.floorState.roomIndex];
        return {
            layout: this.layout,
            entered: this.views.map((view) => view !== undefined),
            walked: this.layout.corridors.map((_, index) => this.corridor.walked(index)),
            current: this.floorState.roomIndex,
            player: walkedCell ?? { x: origin.x + this.stageData.player.x, y: origin.y + this.stageData.player.y },
            cameraWidth: this.camera.width,
            cameraHeight: this.camera.height,
            bandHeight: this.hudBand.height
        };
    }

    /** What the corridor view needs: the floor's placement, the room being walked in and where to centre the camera. */
    private corridorContext (): CorridorWalkContext
    {
        return {
            layout: this.layout,
            cell: this.cell,
            roomIndex: this.floorState.roomIndex,
            stage: this.stageData,
            view: this.view,
            centerOn: (px, py) => this.centerCameraOnPoint(px, py)
        };
    }

    /** The stairs were reached: the screen goes dark, then the next floor is generated and entered (docs/spec/floor-fade.md). */
    private beginFade (floorNo: number): void
    {
        this.fade.start(floorNo);
        this.fadeText?.setText(fadeLabel(floorNo));
        this.paintFade(0);
    }

    /** Drops the cover and what it was waiting for (a jump, a retry, a new floor from elsewhere). */
    private cancelFade (): void
    {
        this.fade.cancel();
        this.paintFade(null);
    }

    private paintFade (alpha: number | null): void
    {
        const visible = alpha !== null;
        this.fadeCover?.setVisible(visible).setAlpha(alpha ?? 0);
        this.fadeText?.setVisible(visible).setAlpha(alpha ?? 0);
    }

    /** Places the cover and its label again for the current screen size (the time is not touched). */
    private layoutFade (): void
    {
        this.fadeCover?.setSize(this.scale.width, this.scale.height);
        this.fadeText?.setPosition(this.scale.width / 2, this.scale.height / 2);
    }

    private advanceFade (delta: number): void
    {
        if (!this.fade.active) {
            return;
        }
        const frame = this.fade.advance(delta);
        if (frame.generate) {
            // The cover has been drawn fully dark for a frame; input stays locked until the fade-in begins.
            this.startStage(this.fade.nextFloor, true);
            this.flow.keepClearing();
        }
        if (frame.resume) {
            this.flow.endClearing();
        }
        this.paintFade(frame.alpha);
    }

    private advanceWalk (delta: number): void
    {
        if (!this.flow.inCorridor) {
            return;
        }
        if (!this.corridor.advance(delta, this.corridorContext())) {
            return;
        }
        this.finishCorridor();
    }

    /** The walk is over: the player is in the other room, on its door cell (where they left it, or the entry of room B). */
    private finishCorridor (): void
    {
        if (!this.flow.leaveCorridor()) {
            return;
        }
        this.view.setPlayerVisible(false);
        this.stageData = this.floorState.cross(this.corridor.doorIndex);
        const index = this.floorState.roomIndex;
        if (!this.views[index]) {
            this.views[index] = this.makeView(index);
        }
        this.view.setPlayerVisible(true);
        this.renderBoard();
        this.placeCameraInRoom();
        this.refreshHud(ENTER_ROOM_MESSAGE);
    }

    /** Second stage of the game over: dims the board, puts the panel over it and shows the three buttons. */
    enterGrave (): void
    {
        if (!this.flow.showGrave()) {
            return;
        }
        // A finger that went down on the revealed bombs does nothing when it lifts (spec: only presses after this one act).
        this.inputController.clearPresses();
        this.inputController.markGraveEntered();
        this.grave.show(this.camera.width, this.camera.height, this.hudBand.height);
        this.showRestartButtons();
    }

    private showRestartButtons (): void
    {
        const layout = restartButtonLayout(this.camera.width, this.camera.height);
        this.restartLayout = layout;
        this.restartButtons = {
            retry: this.makeRestartButton(layout.retry, 'RETRY [R]', 0x1e3a5f, 0x60a5fa, '#93c5fd'),
            newGame: this.makeRestartButton(layout.newGame, 'NEW GAME', 0x1a1a2e, 0x6b7280, '#9ca3af'),
            title: this.makeRestartButton(layout.title, 'TITLE [T]', 0x1a1a2e, 0x6b7280, '#9ca3af')
        };
    }

    /**
     * Moves the shown game-over buttons for the new screen size; does nothing while they are not shown
     * (before `DeathDelay` ends, or after they were taken away).
     */
    private relayoutRestartButtons (width: number, height: number): void
    {
        this.grave.layout(width, height, this.hudBand.height);
        const buttons = this.restartButtons;
        if (!buttons) {
            return;
        }
        const layout = restartButtonLayout(width, height);
        this.restartLayout = layout;
        for (const key of ['retry', 'newGame', 'title'] as const) {
            buttons[key].bg.setPosition(layout[key].x, layout[key].y);
            buttons[key].label.setPosition(layout[key].x, layout[key].y);
        }
    }

    private makeRestartButton (
        box: ButtonBox, text: string, fill: number, stroke: number, color: string
    ): { bg: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }
    {
        const bg = this.add.rectangle(box.x, box.y, box.width, box.height, fill, 0.95)
            .setStrokeStyle(2, stroke)
            .setScrollFactor(0).setDepth(50).setOrigin(0.5, 0.5);
        const label = this.add.text(box.x, box.y, text, {
            fontFamily: 'monospace', fontSize: 15, fontStyle: 'bold', color
        }).setScrollFactor(0).setDepth(51).setOrigin(0.5, 0.5);
        return { bg, label };
    }

    private hideRestartButtons (): void
    {
        if (this.restartButtons) {
            for (const { bg, label } of Object.values(this.restartButtons)) {
                bg.destroy();
                label.destroy();
            }
        }
        this.restartButtons = undefined;
        this.restartLayout = undefined;
        this.grave.hide();
    }

    doRestart (choice: RestartChoice): void
    {
        if (!this.flow.beginRestart()) {
            return;
        }
        this.hideRestartButtons();
        if (choice === 'retry') {
            this.startStage(this.gameOverStageNo);
        } else if (choice === 'title') {
            this.scene.start('Title');
        } else {
            this.scene.start('Game');
        }
    }

    /** The stage as it is now (the input processing reads the player, the cells and the doors). */
    stage (): Stage
    {
        return this.stageData;
    }

    /** The size of one cell (px) on this floor and screen. */
    cellSize (): number
    {
        return this.cell;
    }

    /** The world position (px) of the top-left of the room the player is in. */
    roomOrigin (): Position
    {
        return this.roomOriginPx(this.floorState.roomIndex);
    }

    /** The message line as it is now (the flag wait puts it back when it is cancelled). */
    currentHudMessage (): string
    {
        return this.hudMessage;
    }

    /** True while a run or a tap walk is going (a new press stops it and is not carried out). */
    hasRunOrTravel (): boolean
    {
        return this.run !== undefined || this.travel !== undefined;
    }

    /** True while a run is going (a tap on a far cell does not walk while it runs). */
    runActive (): boolean
    {
        return this.run !== undefined;
    }

    /** The restart choice of the game-over button at a screen point; null while no buttons are shown. */
    restartChoiceAt (x: number, y: number): RestartChoice | null
    {
        return this.restartLayout ? restartButtonAt(this.restartLayout, x, y) : null;
    }

    /** Drags the camera by `stepX` / `stepY` pixels, keeping it on whole pixels and redrawing the exit arrows. */
    scrollCameraBy (stepX: number, stepY: number): void
    {
        this.camera.scrollX -= stepX;
        this.camera.scrollY -= stepY;
        this.roundCameraScroll();
        this.updateGoalArrow();
    }
}
