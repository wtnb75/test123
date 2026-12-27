import * as Phaser from 'phaser';
import { PAD_BASE_RADIUS, PAD_COMPACT_SCALE, padBaseRadius } from '../core/boardFit';
import { inBounds, indexOf } from '../core/board';
import { HEADING_VECTOR, cellAtWorld } from '../core/floorLayout';
import { roomDoors } from '../core/walls';
import { LONG_PRESS_MS, isLongPress, readPadHidden } from '../core/padSetting';
import { flagWaitAction } from '../core/run';
import { travelRoute } from '../core/travel';
import { isBlockedViKey, isRepeatedPress, viKeyDirection, type KeyPress } from '../core/moveKeys';
import { CONTROL_MARGIN, controlsLayout, mapAccepted, mapKeyPressed } from '../core/mapOverlay';
import { PressTracker, gameOverKeyAction, type StageFlow } from '../core/flow';
import { graveLocked } from '../core/gravePanel';
import type { RestartChoice } from '../core/restartButtons';
import {
    FLAG_OFF_STROKE_WIDTH,
    FLAG_ON_STROKE_WIDTH,
    FLAG_ON_FILL,
    FLAG_ON_LABEL_COLOR,
    FLAG_ON_STROKE,
    PAD_COLORS,
    PAD_DIRECTION_THRESHOLD,
    flagCircleSize,
    padSectorAlpha,
    padSectorArc,
    padSectorOf,
    padThemeOf,
    sectorOfAngle
} from '../core/padFeedback';
import {
    FLAG_WAIT_MESSAGE,
    flagModeMessage,
    initialInputKind,
    inputKindOfKey,
    inputKindOfPointer,
    type InputKind
} from '../core/hudText';
import type { KeyValueStore } from '../core/highScore';
import type { Position, Stage } from '../core/types';

/** The STAGE button (and its prompt) exists only on the dev server, never in the production build. */
export const STAGE_BUTTON_ENABLED = import.meta.env.DEV;

const INPUT_LOCK_MS = 100;
const SCROLL_THRESHOLD = 8;

type JoystickState = {
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
};

const JOYSTICK_BASE_RADIUS = PAD_BASE_RADIUS;
const JOYSTICK_THUMB_RADIUS = 20;
const JOYSTICK_TAP_THRESHOLD = PAD_DIRECTION_THRESHOLD;
const JOYSTICK_REPEAT_DELAY = 380;  // ms until first repeat
const JOYSTICK_REPEAT_INTERVAL = 180; // ms between subsequent repeats

const JOYSTICK_DIRS: Position[] = [
    { x: 1,  y: 0  }, // 0 E
    { x: 1,  y: 1  }, // 1 SE
    { x: 0,  y: 1  }, // 2 S
    { x: -1, y: 1  }, // 3 SW
    { x: -1, y: 0  }, // 4 W
    { x: -1, y: -1 }, // 5 NW
    { x: 0,  y: -1 }, // 6 N
    { x: 1,  y: -1 }  // 7 NE
];

type DragState = {
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
};

/** Last input kind of this page (keys / touch): outside the Scene so NEW GAME and Title keep it. Not stored. */
let sessionInputKind: InputKind | undefined;

/** The input kind (keys / touch) the HUD wording follows; the first value comes from the device. */
export const inputKind = (): InputKind => {
    sessionInputKind ??= initialInputKind(typeof navigator === 'undefined' ? undefined : navigator.maxTouchPoints);
    return sessionInputKind;
};

/** The game operations the input processing calls: the Scene handles the rules, the controller the input. */
export type InputActions = {
    readonly flow: StageFlow;
    stage(): Stage;
    cellSize(): number;
    roomOrigin(): Position;
    currentHudMessage(): string;
    hasRunOrTravel(): boolean;
    runActive(): boolean;
    restartChoiceAt(x: number, y: number): RestartChoice | null;
    applyDirectionInput(direction: Position, asFlag: boolean): void;
    toggleFlagAt(direction: Position): void;
    toggleFlagAtCell(target: Position): void;
    chordHere(): void;
    startRun(direction: Position): void;
    stopRun(): void;
    startTravel(cells: Position[]): void;
    showMap(): void;
    promptAndStartStage(): void;
    enterGrave(): void;
    doRestart(choice: RestartChoice): void;
    refreshHud(message: string): void;
    scrollCameraBy(stepX: number, stepY: number): void;
};

/**
 * Handles the input (docs/spec/run-and-touch.md): keys, pointer taps and drags, the long press, the virtual pad
 * with its FLAG / MAP / STAGE buttons, and the presses that are still accepted. The game operations are called
 * through `InputActions`; this class keeps only the input state and the virtual control objects.
 */
export class InputController
{
    private readonly scene: Phaser.Scene;
    private readonly actions: InputActions;
    /** The last press handled (its code and time stamp), so a second report of it is not handled again. */
    private lastKeyPress?: KeyPress;
    private presses = new PressTracker();
    private inputLockUntil = 0;
    dragState: DragState = { active: false, startX: 0, startY: 0, lastX: 0, lastY: 0 };
    /** The part of the drag distance under one pixel that has not scrolled the camera yet (it is carried over). */
    private dragCarryX = 0;
    private dragCarryY = 0;
    private virtualControlLayer?: Phaser.GameObjects.Container;
    private joystickBase?: Phaser.GameObjects.Ellipse;
    private joystickThumb?: Phaser.GameObjects.Ellipse;
    private joystickHitArea?: Phaser.Geom.Circle;
    private joystickState: JoystickState = { active: false, pointerId: -1, startX: 0, startY: 0 };
    private joystickCurrentDir?: Position;
    private joystickRepeatEvent?: Phaser.Time.TimerEvent;
    private joystickHasFired = false;
    private flagBg?: Phaser.GameObjects.Ellipse;
    private flagLabel?: Phaser.GameObjects.Text;
    private flagHitArea?: Phaser.Geom.Circle;
    private stageSelectBg?: Phaser.GameObjects.Rectangle;
    private stageSelectLabel?: Phaser.GameObjects.Text;
    private stageSelectHitArea?: Phaser.Geom.Rectangle;
    /** Whether FLAG mode is on (the FLAG button switches it). */
    private flagModeOn = false;
    /** The board press in progress: when it started (its length decides a long press or a short tap). */
    private boardPress?: { pointerId: number; startedAt: number };
    /** A press on an unopened neighbour: its flag is set after LONG_PRESS_MS while it is held (docs/spec.md). */
    private hold?: { pointerId: number; x: number; y: number; cell: Position; fired: boolean; timer?: Phaser.Time.TimerEvent };
    /** Whether the virtual pad and FLAG are hidden (docs/spec.md "隠す設定"): read once when `Game` starts. */
    private readonly padHidden: boolean;
    /** `f` was pressed: the next move key sets the flag of that neighbour; the message to restore if it is cancelled. */
    private flagWait = false;
    private messageBeforeWait = '';
    /** The lit sector of the pad (drawn over the base and the thumb) and the FLAG circle's size without its frame. */
    private padSectorGraphics?: Phaser.GameObjects.Graphics;
    private flagBaseSize = 52;
    private mapBg?: Phaser.GameObjects.Ellipse;
    private mapLabel?: Phaser.GameObjects.Text;
    private mapHitArea?: Phaser.Geom.Circle;
    /** When the gravestone screen appeared (`time.now`): the inputs of the first `GRAVE_INPUT_LOCK_MS` are ignored. */
    private graveEnteredAt = 0;

    constructor (scene: Phaser.Scene, actions: InputActions, store: KeyValueStore | null)
    {
        this.scene = scene;
        this.actions = actions;
        this.padHidden = readPadHidden(store);
        this.createVirtualControls();
        scene.input.keyboard?.on('keydown', this.onKeyDown, this);
        scene.input.on('pointerdown', this.onPointerDown, this);
        scene.input.on('pointermove', this.onPointerMove, this);
        scene.input.on('pointerup', this.onPointerUp, this);
    }

    /** Whether FLAG mode is on (the QA view reads it). */
    get flagMode (): boolean
    {
        return this.flagModeOn;
    }

    /** Where the STAGE button is (the HUD keeps its rows left of it); undefined when there is no STAGE button. */
    get stageSelectArea (): Phaser.Geom.Rectangle | undefined
    {
        return this.stageSelectHitArea;
    }

    /** Places the virtual controls again for the current screen size, with the current pad and FLAG state. */
    layoutControls (): void
    {
        if (!this.joystickBase || !this.joystickThumb || !this.flagBg || !this.flagLabel) {
            return;
        }

        const camera = this.scene.cameras.main;
        const W = camera.width;
        const H = camera.height;
        const controls = controlsLayout(W, H);
        const compact = controls.compact;
        const margin = CONTROL_MARGIN;

        const baseR = padBaseRadius(compact);
        const thumbR = compact ? Math.round(JOYSTICK_THUMB_RADIUS * PAD_COMPACT_SCALE) : JOYSTICK_THUMB_RADIUS;
        const flagSize = controls.flag.size;
        const flagFontSize = 11;

        // Joystick: bottom-left
        const jsX = margin + baseR;
        const jsY = H - margin - baseR;
        this.joystickBase.setPosition(jsX, jsY).setSize(baseR * 2, baseR * 2);
        if (!this.joystickState.active) {
            this.joystickThumb.setPosition(jsX, jsY);
        }
        this.joystickThumb.setSize(thumbR * 2, thumbR * 2);
        this.joystickHitArea = this.padHidden ? undefined : new Phaser.Geom.Circle(jsX, jsY, baseR + 14);

        // FLAG button: bottom-right
        const flagX = controls.flag.x;
        const flagY = controls.flag.y;
        this.flagBaseSize = flagSize;
        this.flagBg.setPosition(flagX, flagY);
        this.flagLabel.setPosition(flagX, flagY).setFontSize(flagFontSize);
        this.flagHitArea = this.padHidden ? undefined : new Phaser.Geom.Circle(flagX, flagY, controls.flag.hitRadius);

        // MAP button: right above FLAG, the same size; its hit circle only touches FLAG's.
        if (this.mapBg && this.mapLabel) {
            this.mapBg.setPosition(controls.map.x, controls.map.y).setSize(controls.map.size, controls.map.size);
            this.mapLabel.setPosition(controls.map.x, controls.map.y);
            this.mapHitArea = new Phaser.Geom.Circle(controls.map.x, controls.map.y, controls.map.hitRadius);
        }

        if (this.stageSelectBg && this.stageSelectLabel) {
            const stageW = compact ? 82 : 90;
            const stageH = compact ? 30 : 34;
            const stageX = W - margin - stageW / 2;
            const stageY = margin + stageH / 2;
            this.stageSelectBg.setPosition(stageX, stageY).setSize(stageW, stageH);
            this.stageSelectLabel.setPosition(stageX, stageY).setFontSize(compact ? 11 : 12);
            this.stageSelectHitArea = new Phaser.Geom.Rectangle(stageX - stageW / 2, stageY - stageH / 2, stageW, stageH);
        }

        // The FLAG circle (its frame is inside it), the pad colours and the lit sector follow the new layout.
        this.updateFlagButtonVisual();

        // A hidden pad and FLAG are not drawn and take no press (docs/spec.md "隠す設定").
        this.setPadVisible(!this.padHidden);
    }

    /** A stage starts: forget the presses and the flag wait (the Scene drops a run or a tap walk). */
    resetStageInput (): void
    {
        this.presses.clear();
        this.cancelHold();
        this.boardPress = undefined;
        this.flagWait = false;
    }

    /** The game-over screen appeared: the inputs of its first moments are ignored. */
    markGraveEntered (): void
    {
        this.graveEnteredAt = this.scene.time.now;
    }

    clearPresses (): void
    {
        this.presses.clear();
    }

    /** Death, goal, a door (the corridor starts) and the STAGE jump: forget every press and the pad, so nothing acts on a later release. */
    discardPointerState (): void
    {
        this.presses.clear();
        this.cancelHold();
        this.boardPress = undefined;
        this.resetJoystickThumb();
        this.dragState.active = false;
    }

    /** Ends a flag wait without changing any flag, and puts back the message it covered. */
    cancelFlagWait (): void
    {
        if (!this.flagWait) {
            return;
        }
        this.flagWait = false;
        this.actions.refreshHud(this.messageBeforeWait);
    }

    /** The Scene shut down: remove the listeners and the virtual controls and forget the input state. */
    destroy (): void
    {
        this.scene.input.keyboard?.off('keydown', this.onKeyDown, this);
        this.scene.input.off('pointerdown', this.onPointerDown, this);
        this.scene.input.off('pointermove', this.onPointerMove, this);
        this.scene.input.off('pointerup', this.onPointerUp, this);
        this.virtualControlLayer?.destroy(true);
        this.virtualControlLayer = undefined;
        this.joystickBase = undefined;
        this.joystickThumb = undefined;
        this.joystickHitArea = undefined;
        this.flagBg = undefined;
        this.flagLabel = undefined;
        this.flagHitArea = undefined;
        this.mapBg = undefined;
        this.mapLabel = undefined;
        this.mapHitArea = undefined;
        this.stageSelectBg = undefined;
        this.stageSelectLabel = undefined;
        this.stageSelectHitArea = undefined;
        this.padSectorGraphics = undefined;
        this.joystickState = { active: false, pointerId: -1, startX: 0, startY: 0 };
        this.cancelJoystickRepeat();
        this.joystickCurrentDir = undefined;
        this.joystickHasFired = false;
    }

    private createVirtualControls (): void
    {
        this.virtualControlLayer?.destroy(true);
        this.virtualControlLayer = this.scene.add.container(0, 0).setScrollFactor(0).setDepth(30);

        // --- Joystick base (outer ring) ---
        this.joystickBase = this.scene.add.ellipse(0, 0, JOYSTICK_BASE_RADIUS * 2, JOYSTICK_BASE_RADIUS * 2, 0x071a33, 0.55)
            .setStrokeStyle(2, 0x3b82f6, 0.65)
            .setScrollFactor(0)
            .setDepth(31);

        // --- Lit sector of the pad (over the base and the thumb: the thumb would hide most of it) ---
        this.padSectorGraphics = this.scene.add.graphics().setScrollFactor(0).setDepth(34);

        // --- Joystick thumb ---
        this.joystickThumb = this.scene.add.ellipse(0, 0, JOYSTICK_THUMB_RADIUS * 2, JOYSTICK_THUMB_RADIUS * 2, 0x2563eb, 0.92)
            .setStrokeStyle(2, 0x93c5fd, 0.95)
            .setScrollFactor(0)
            .setDepth(33);

        // --- FLAG button ---
        this.flagBg = this.scene.add.ellipse(0, 0, 52, 52, 0x071a33, 0.82)
            .setStrokeStyle(2, 0x22c55e, 0.9)
            .setScrollFactor(0)
            .setDepth(31);

        this.flagLabel = this.scene.add.text(0, 0, 'FLAG', {
            fontFamily: 'monospace',
            fontSize: 11,
            fontStyle: 'bold',
            color: '#86efac',
            stroke: '#0b1220',
            strokeThickness: 3,
            align: 'center'
        }).setOrigin(0.5).setScrollFactor(0).setDepth(32);

        // --- MAP button (above FLAG; docs/spec/floor-map.md): same size, a blue frame ---
        this.mapBg = this.scene.add.ellipse(0, 0, 52, 52, 0x071a33, 0.82)
            .setStrokeStyle(2, 0x38bdf8, 0.9)
            .setScrollFactor(0)
            .setDepth(31);
        this.mapLabel = this.scene.add.text(0, 0, 'MAP', {
            fontFamily: 'monospace',
            fontSize: 11,
            fontStyle: 'bold',
            color: '#7dd3fc',
            stroke: '#0b1220',
            strokeThickness: 3,
            align: 'center'
        }).setOrigin(0.5).setScrollFactor(0).setDepth(32);

        this.virtualControlLayer.add(this.joystickBase);
        this.virtualControlLayer.add(this.joystickThumb);
        this.virtualControlLayer.add(this.padSectorGraphics);
        this.virtualControlLayer.add(this.flagBg);
        this.virtualControlLayer.add(this.flagLabel);
        this.virtualControlLayer.add(this.mapBg);
        this.virtualControlLayer.add(this.mapLabel);

        if (STAGE_BUTTON_ENABLED) {
            this.stageSelectBg = this.scene.add.rectangle(0, 0, 90, 34, 0x071a33, 0.88)
                .setStrokeStyle(2, 0xf59e0b, 0.95)
                .setScrollFactor(0)
                .setDepth(31);

            this.stageSelectLabel = this.scene.add.text(0, 0, 'STAGE', {
                fontFamily: 'monospace',
                fontSize: 12,
                fontStyle: 'bold',
                color: '#fbbf24',
                stroke: '#0b1220',
                strokeThickness: 3,
                align: 'center'
            }).setOrigin(0.5).setScrollFactor(0).setDepth(32);

            this.virtualControlLayer.add(this.stageSelectBg);
            this.virtualControlLayer.add(this.stageSelectLabel);
        }
    }

    private updateFlagButtonVisual (): void
    {
        if (!this.flagBg || !this.flagLabel) {
            return;
        }
        if (this.flagModeOn) {
            this.flagBg.setFillStyle(FLAG_ON_FILL, 1);
            this.flagBg.setStrokeStyle(FLAG_ON_STROKE_WIDTH, FLAG_ON_STROKE, 1.0);
            this.flagLabel.setText('FLAG\nON').setColor(FLAG_ON_LABEL_COLOR).setStroke('#0b1220', 0);
        } else {
            this.flagBg.setFillStyle(0x071a33, 0.82);
            this.flagBg.setStrokeStyle(FLAG_OFF_STROKE_WIDTH, 0x22c55e, 0.9);
            this.flagLabel.setText('FLAG').setColor('#86efac').setStroke('#0b1220', 3);
        }
        // The frame is drawn inside the circle, so the outline (and the hit area) stays the same.
        const size = flagCircleSize(this.flagBaseSize, this.flagModeOn);
        this.flagBg.setSize(size, size);
        this.applyPadTheme();
    }

    /** Pad frame and thumb: blue while FLAG is off, green while it is on; the lit sector follows. */
    private applyPadTheme (): void
    {
        const colors = PAD_COLORS[padThemeOf(this.flagModeOn)];
        this.joystickBase?.setStrokeStyle(2, colors.frame, 0.65);
        this.joystickThumb?.setFillStyle(colors.thumbFill, 0.92);
        this.joystickThumb?.setStrokeStyle(2, colors.thumbStroke, 0.95);
        this.drawPadSector();
    }

    /** Lights the sector of the held direction (thin until the first repeat fired, thick after); clears it otherwise. */
    private drawPadSector (): void
    {
        const g = this.padSectorGraphics;
        const base = this.joystickBase;
        if (!g || !base) {
            return;
        }
        g.clear();
        const dir = this.joystickCurrentDir;
        if (!this.joystickState.active || !dir) {
            return;
        }
        const sector = JOYSTICK_DIRS.findIndex((d) => d.x === dir.x && d.y === dir.y);
        if (sector < 0) {
            return;
        }
        const arc = padSectorArc(sector);
        g.fillStyle(PAD_COLORS[padThemeOf(this.flagModeOn)].sector, padSectorAlpha(this.joystickHasFired));
        g.beginPath();
        g.moveTo(base.x, base.y);
        g.arc(base.x, base.y, base.width / 2, arc.start, arc.end);
        g.closePath();
        g.fillPath();
    }

    private updateJoystickThumb (px: number, py: number): void
    {
        if (!this.joystickBase || !this.joystickThumb) {
            return;
        }
        const baseR = this.joystickBase.width / 2;
        const maxR = baseR - this.joystickThumb.width / 2 - 2;
        const dx = px - this.joystickBase.x;
        const dy = py - this.joystickBase.y;
        const dist = Math.hypot(dx, dy);
        const ratio = dist > 0 ? Math.min(1, maxR / dist) : 0;
        this.joystickThumb.setPosition(
            this.joystickBase.x + dx * ratio,
            this.joystickBase.y + dy * ratio
        );

        // Repeat input when stick is held in a direction
        const sector = padSectorOf(dx, dy);
        if (sector !== null) {
            const dir = JOYSTICK_DIRS[sector];
            const dirChanged = !this.joystickCurrentDir ||
                this.joystickCurrentDir.x !== dir.x ||
                this.joystickCurrentDir.y !== dir.y;
            if (dirChanged) {
                this.joystickCurrentDir = dir;
                this.cancelJoystickRepeat();
                this.joystickRepeatEvent = this.scene.time.addEvent({
                    delay: JOYSTICK_REPEAT_DELAY,
                    callback: () => {
                        this.fireJoystickDirection();
                        if (!this.joystickCurrentDir || !this.actions.flow.playing) {
                            // The first repeat step ended the stage (death / goal) and released the pad.
                            return;
                        }
                        this.joystickRepeatEvent = this.scene.time.addEvent({
                            delay: JOYSTICK_REPEAT_INTERVAL,
                            callback: this.fireJoystickDirection,
                            callbackScope: this,
                            loop: true
                        });
                    },
                    callbackScope: this
                });
            }
        } else {
            this.cancelJoystickRepeat();
            this.joystickCurrentDir = undefined;
        }
        this.drawPadSector();
    }

    private fireJoystickDirection (): void
    {
        if (!this.joystickCurrentDir || !this.actions.flow.playing) {
            return;
        }
        this.joystickHasFired = true;
        this.drawPadSector();
        this.actions.applyDirectionInput(this.joystickCurrentDir, this.flagModeOn);
    }

    private cancelJoystickRepeat (): void
    {
        this.joystickRepeatEvent?.remove(false);
        this.joystickRepeatEvent = undefined;
    }

    private resetJoystickThumb (): void
    {
        this.cancelJoystickRepeat();
        this.joystickCurrentDir = undefined;
        this.joystickHasFired = false;
        this.joystickState = { active: false, pointerId: -1, startX: 0, startY: 0 };
        if (this.joystickBase && this.joystickThumb) {
            this.joystickThumb.setPosition(this.joystickBase.x, this.joystickBase.y);
        }
        this.drawPadSector();
    }

    private resolveJoystick (upX: number, upY: number): void
    {
        if (!this.actions.flow.playing || this.scene.time.now < this.inputLockUntil) {
            return;
        }

        // Already moved via repeat: don't fire again on release
        if (this.joystickHasFired) {
            return;
        }

        const dx = upX - this.joystickState.startX;
        const dy = upY - this.joystickState.startY;
        const dist = Math.hypot(dx, dy);

        if (dist < JOYSTICK_TAP_THRESHOLD) {
            // Tap → Chord
            this.actions.chordHere();
            return;
        }

        // Short drag released before first repeat: fire once
        const sector = sectorOfAngle((Math.atan2(dy, dx) * 180) / Math.PI);
        this.actions.applyDirectionInput(JOYSTICK_DIRS[sector], this.flagModeOn);
    }

    /** Shows or hides the virtual pad and FLAG; a hidden one is not drawn and takes no press (docs/spec.md "隠す設定"). */
    private setPadVisible (visible: boolean): void
    {
        this.joystickBase?.setVisible(visible);
        this.joystickThumb?.setVisible(visible);
        this.padSectorGraphics?.setVisible(visible);
        this.flagBg?.setVisible(visible);
        this.flagLabel?.setVisible(visible);
    }

    private mapDirection (code: string): Position | null
    {
        const mapping: Record<string, Position> = {
            ArrowUp: { x: 0, y: -1 },
            ArrowDown: { x: 0, y: 1 },
            ArrowLeft: { x: -1, y: 0 },
            ArrowRight: { x: 1, y: 0 },
            KeyW: { x: 0, y: -1 },
            KeyX: { x: 0, y: 1 },
            KeyA: { x: -1, y: 0 },
            KeyD: { x: 1, y: 0 },
            KeyQ: { x: -1, y: -1 },
            KeyE: { x: 1, y: -1 },
            KeyZ: { x: -1, y: 1 },
            KeyC: { x: 1, y: 1 },
            Numpad8: { x: 0, y: -1 },
            Numpad2: { x: 0, y: 1 },
            Numpad4: { x: -1, y: 0 },
            Numpad6: { x: 1, y: 0 },
            Numpad7: { x: -1, y: -1 },
            Numpad9: { x: 1, y: -1 },
            Numpad1: { x: -1, y: 1 },
            Numpad3: { x: 1, y: 1 }
        };

        return mapping[code] ?? viKeyDirection(code);
    }

    private onKeyDown (event: KeyboardEvent): void
    {
        // One press is handled once, even if the browser reports the same keydown twice (docs/spec.md "移動キーの対応").
        if (isRepeatedPress(this.lastKeyPress, event)) {
            return;
        }
        this.lastKeyPress = { code: event.code, timeStamp: event.timeStamp };
        sessionInputKind = inputKindOfKey();
        if (mapKeyPressed(event.code, event.repeat, event) && mapAccepted(this.actions.flow.phase)) {
            this.actions.showMap();
            return;
        }
        if (this.actions.flow.awaitingRestart) {
            if (this.actions.flow.onGrave && graveLocked(this.scene.time.now, this.graveEnteredAt)) {
                return;
            }
            const action = gameOverKeyAction(this.actions.flow.onGrave ? 'grave' : 'gameover', event.code, event.repeat);
            if (action === 'grave') {
                this.actions.enterGrave();
            } else if (action !== 'none') {
                this.actions.doRestart(action);
            }
            return;
        }

        if (!this.actions.flow.playing) {
            return;
        }

        if (event.repeat || this.scene.time.now < this.inputLockUntil) {
            return;
        }
        // A new press stops a run and is not carried out (a repeat, from a held key, does not stop it).
        if (this.actions.hasRunOrTravel()) {
            this.actions.stopRun();
            return;
        }

        // Ctrl, Alt or Meta with h j k l y u b n: no move and no flag, and the browser keeps its own action.
        const blocked = isBlockedViKey(event.code, event);
        const direction = blocked ? null : this.mapDirection(event.code);
        if (this.flagWait) {
            this.flagWait = false;
            const action = flagWaitAction(direction, event.shiftKey);
            if (action.kind === 'run') {
                this.actions.startRun(action.dir);
            } else if (action.kind === 'toggle') {
                this.actions.toggleFlagAt(action.dir);
            } else {
                this.actions.refreshHud(this.messageBeforeWait);
            }
            return;
        }
        if (blocked) {
            return;
        }
        if (event.code === 'KeyF') {
            this.messageBeforeWait = this.actions.currentHudMessage();
            this.flagWait = true;
            this.actions.refreshHud(FLAG_WAIT_MESSAGE);
            return;
        }
        if (!direction) {
            if (event.code === 'KeyS' || event.code === 'Numpad5') {
                this.actions.chordHere();
            }
            return;
        }

        if (event.shiftKey) {
            this.actions.startRun(direction);
            return;
        }
        this.actions.applyDirectionInput(direction, false);
    }

    /**
     * A tap on the "+" of the door the player stands on walks out through it (docs/spec/rooms-and-floors.md "扉を通る").
     * The mark sits in the wall, half a cell beyond the door cell's edge; a tap within half a cell of it counts.
     */
    private tapDoorExit (pointer: Phaser.Input.Pointer): void
    {
        const stage = this.actions.stage();
        const player = stage.player;
        const door = roomDoors(stage).find((d) => d.cell.x === player.x && d.cell.y === player.y);
        if (!door) {
            return;
        }
        const way = HEADING_VECTOR[door.side];
        const world = pointer.positionToCamera(this.scene.cameras.main) as Phaser.Math.Vector2;
        const origin = this.actions.roomOrigin();
        const cell = this.actions.cellSize();
        const markX = origin.x + (player.x + 0.5 + way.x * 0.5) * cell;
        const markY = origin.y + (player.y + 0.5 + way.y * 0.5) * cell;
        if (Math.hypot(world.x - markX, world.y - markY) > cell * 0.5) {
            return;
        }
        this.actions.applyDirectionInput({ x: way.x, y: way.y }, false);
    }

    /** The board cell under a pointer, or null when it is off the board. */
    private boardCellAt (pointer: Phaser.Input.Pointer): Position | null
    {
        const world = pointer.positionToCamera(this.scene.cameras.main) as Phaser.Math.Vector2;
        const origin = this.actions.roomOrigin();
        const target = cellAtWorld(world.x, world.y, origin.x, origin.y, this.actions.cellSize());
        return inBounds(this.actions.stage(), target) ? target : null;
    }

    /** A press on an unopened neighbour starts the long-press timer (docs/spec.md "長押しでフラグ"). */
    private startHold (pointer: Phaser.Input.Pointer): void
    {
        const cell = this.boardCellAt(pointer);
        const stage = this.actions.stage();
        const player = stage.player;
        if (!cell || Math.max(Math.abs(cell.x - player.x), Math.abs(cell.y - player.y)) !== 1) {
            return;
        }
        if (stage.cells[indexOf(stage, cell)].revealed) {
            return;
        }
        const pointerId = pointer.id;
        this.hold = {
            pointerId,
            x: pointer.x,
            y: pointer.y,
            cell,
            fired: false,
            timer: this.scene.time.delayedCall(LONG_PRESS_MS, () => this.fireHold(pointerId))
        };
    }

    private fireHold (pointerId: number): void
    {
        const hold = this.hold;
        if (!hold || hold.pointerId !== pointerId || hold.fired || !this.actions.flow.playing) {
            return;
        }
        // The player may have moved while the press was held: only a cell still next to the player gets the flag.
        const player = this.actions.stage().player;
        if (Math.max(Math.abs(hold.cell.x - player.x), Math.abs(hold.cell.y - player.y)) !== 1) {
            this.cancelHold();
            return;
        }
        hold.fired = true;
        this.actions.toggleFlagAtCell(hold.cell);
    }

    private cancelHold (): void
    {
        this.hold?.timer?.remove(false);
        this.hold = undefined;
    }

    private onPointerDown (pointer: Phaser.Input.Pointer): void
    {
        sessionInputKind = inputKindOfPointer(pointer.wasTouch);
        if (this.stageSelectHitArea && Phaser.Geom.Rectangle.Contains(this.stageSelectHitArea, pointer.x, pointer.y)) {
            // STAGE is always accepted: it stops a run or a tap walk too.
            this.actions.stopRun();
            this.presses.begin(pointer.id, 'button');
            this.actions.promptAndStartStage();
            return;
        }

        // MAP button (docs/spec/floor-map.md): taken in play and while a corridor is walked; FLAG's circle goes first.
        const onFlag = this.flagHitArea !== undefined && Phaser.Geom.Circle.Contains(this.flagHitArea, pointer.x, pointer.y);
        if (
            !onFlag &&
            mapAccepted(this.actions.flow.phase) &&
            this.mapHitArea &&
            Phaser.Geom.Circle.Contains(this.mapHitArea, pointer.x, pointer.y)
        ) {
            this.presses.begin(pointer.id, 'button');
            this.actions.showMap();
            return;
        }

        // A press during a run or a flag wait stops it (or cancels the wait) and is not carried out.
        if (this.actions.hasRunOrTravel() || this.flagWait) {
            this.actions.stopRun();
            this.cancelFlagWait();
            return;
        }

        if (this.actions.flow.awaitingRestart) {
            // Only a press that starts after the screen took input (and after the gravestone lock) can act.
            if (!this.actions.flow.onGrave || !graveLocked(this.scene.time.now, this.graveEnteredAt)) {
                this.presses.begin(pointer.id, 'restart');
            }
            return;
        }

        if (!this.actions.flow.playing) {
            return;
        }

        // FLAG button
        if (this.flagHitArea && Phaser.Geom.Circle.Contains(this.flagHitArea, pointer.x, pointer.y)) {
            this.presses.begin(pointer.id, 'button');
            this.flagModeOn = !this.flagModeOn;
            this.updateFlagButtonVisual();
            this.actions.refreshHud(flagModeMessage(this.flagModeOn));
            return;
        }

        // Joystick area
        if (this.joystickHitArea && Phaser.Geom.Circle.Contains(this.joystickHitArea, pointer.x, pointer.y)) {
            this.presses.begin(pointer.id, 'pad');
            this.joystickState = {
                active: true,
                pointerId: pointer.id,
                startX: pointer.x,
                startY: pointer.y
            };
            this.updateJoystickThumb(pointer.x, pointer.y);
            return;
        }

        this.presses.begin(pointer.id, 'board');
        this.dragState = {
            active: false,
            startX: pointer.x,
            startY: pointer.y,
            lastX: pointer.x,
            lastY: pointer.y
        };
        this.boardPress = { pointerId: pointer.id, startedAt: this.scene.time.now };
        this.startHold(pointer);
    }

    private onPointerMove (pointer: Phaser.Input.Pointer): void
    {
        if (!this.actions.flow.playing) {
            return;
        }

        // Update joystick thumb
        if (this.joystickState.active && pointer.id === this.joystickState.pointerId) {
            if (pointer.isDown) {
                this.updateJoystickThumb(pointer.x, pointer.y);
            }
            return;
        }

        // Only a press accepted on the board may scroll (a finger held across a death / goal / jump may not).
        if (!pointer.isDown || !this.presses.holds(pointer.id, 'board')) {
            return;
        }

        const dxFromStart = pointer.x - this.dragState.startX;
        const dyFromStart = pointer.y - this.dragState.startY;
        const distance = Math.hypot(dxFromStart, dyFromStart);

        // Moving on from a press on a neighbour turns it into a scroll: the long press is cancelled (no flag).
        if (this.hold?.pointerId === pointer.id && distance >= SCROLL_THRESHOLD) {
            this.cancelHold();
        }

        if (!this.dragState.active && distance >= SCROLL_THRESHOLD) {
            this.dragState.active = true;
            this.dragCarryX = 0;
            this.dragCarryY = 0;
        }

        if (this.dragState.active) {
            // Whole pixels only (see roundCameraScroll); the fraction of a pointer move is carried to the next one.
            this.dragCarryX += pointer.x - this.dragState.lastX;
            this.dragCarryY += pointer.y - this.dragState.lastY;
            const stepX = Math.trunc(this.dragCarryX);
            const stepY = Math.trunc(this.dragCarryY);
            this.dragCarryX -= stepX;
            this.dragCarryY -= stepY;
            this.actions.scrollCameraBy(stepX, stepY);
        }

        this.dragState.lastX = pointer.x;
        this.dragState.lastY = pointer.y;
    }

    private onPointerUp (pointer: Phaser.Input.Pointer): void
    {
        if (pointer.wasCanceled) {
            // A touch the system cancelled never acts: drop what it started (a long press too).
            const ownsDrag = this.presses.holds(pointer.id, 'board');
            this.presses.cancel(pointer.id);
            if (this.hold?.pointerId === pointer.id) {
                this.cancelHold();
            }
            if (this.boardPress?.pointerId === pointer.id) {
                this.boardPress = undefined;
            }
            if (this.joystickState.active && pointer.id === this.joystickState.pointerId) {
                this.resetJoystickThumb();
            }
            if (ownsDrag) {
                this.dragState.active = false;
            }
            return;
        }

        const press = this.presses.end(pointer.id);
        if (press === null) {
            return;
        }

        if (press === 'restart') {
            if (!this.actions.flow.awaitingRestart) {
                return;
            }
            if (!this.actions.flow.onGrave) {
                // A release on the revealed bombs goes on to the gravestone screen, wherever it is.
                this.actions.enterGrave();
                return;
            }
            // The release position chooses: TITLE, RETRY, or (anywhere else, NEW GAME included) a new game.
            const choice = this.actions.restartChoiceAt(pointer.x, pointer.y);
            if (choice) {
                this.actions.doRestart(choice);
            }
            return;
        }

        if (!this.actions.flow.playing) {
            return;
        }

        // Resolve joystick
        if (press === 'pad') {
            if (this.joystickState.active && pointer.id === this.joystickState.pointerId) {
                this.resolveJoystick(pointer.x, pointer.y);
                this.resetJoystickThumb();
            }
            return;
        }

        if (this.dragState.active) {
            this.inputLockUntil = this.scene.time.now + INPUT_LOCK_MS;
            return;
        }

        // How long this press was, and its long-press state (docs/spec.md "長押しでフラグ"); the press ends here.
        const held = this.boardPress?.pointerId === pointer.id ? this.scene.time.now - this.boardPress.startedAt : 0;
        const hold = this.hold?.pointerId === pointer.id ? this.hold : undefined;
        this.boardPress = undefined;
        this.cancelHold();

        if (this.scene.time.now < this.inputLockUntil) {
            return;
        }

        const target = this.boardCellAt(pointer);
        if (!target) {
            this.tapDoorExit(pointer);
            return;
        }

        const stage = this.actions.stage();
        const dx = Math.abs(target.x - stage.player.x);
        const dy = Math.abs(target.y - stage.player.y);
        if (dx === 0 && dy === 0) {
            // A tap (or a long press) on the player's own cell is the chord.
            this.actions.chordHere();
            return;
        }
        if (isLongPress(held)) {
            // A long press on an unopened neighbour sets its flag (when the timer was late, now); on an opened one, nothing.
            if (hold && !hold.fired && this.actions.flow.playing) {
                this.actions.toggleFlagAtCell(hold.cell);
            }
            return;
        }
        if (dx > 1 || dy > 1) {
            // A tap on a cell that is not next to the player walks there over opened cells (docs/spec.md "タップで歩く").
            // Not while a run is going (a finger held down before the run started).
            const route = this.actions.runActive() ? null : travelRoute(stage, target);
            if (route) {
                this.actions.startTravel(route);
            }
            return;
        }

        this.actions.applyDirectionInput({ x: target.x - stage.player.x, y: target.y - stage.player.y }, false);
    }
}
