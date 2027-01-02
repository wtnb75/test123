import { bindPauseTriggers, createPauseOverlay, type PauseState } from 'pause';
import { createGestureGuideView, type GestureGuide, type GestureGuideView } from 'gesture-guide';
import { GameObjects, Input, Scene } from 'phaser';
import {
    BANNER_FADE,
    BANNER_TIME,
    BG_COLOR,
    BUTTON_FLASH,
    CANVAS_H,
    CANVAS_W,
    CELL,
    ENEMY_RADIUS,
    FADE_TIME,
    HUD_CUE_RADIUS,
    HUD_CUE_Y,
    HUD_PREVIEW_FONT,
    HUD_PREVIEW_Y,
    HUD_STATUS_FONT,
    HUD_STATUS_Y,
    INVALID_FLASH,
    KILL_FX,
    KILL_REWARD,
    LEAK_FLASH,
    LIFE_FLASH,
    POPUP_MAX,
    POPUP_RISE,
    POPUP_TIME,
    RANGE_PULSE,
    SELL_RATE,
    SLOW_RANGE,
    SLOW_TOWER_COST,
    SPLASH_FLASH,
    SPLASH_RADIUS_BY_LEVEL,
    SPLASH_TOWER_COST,
    START_INPUT_DELAY,
    TURRET_COST,
    WALL_COST,
    WAVE_BONUS,
    WAVE_MAX
} from '../logic/config';
import { type CellPos, getCell, getTerrain, getTowerLevel, indexOf, isGoal, isStart } from '../logic/board';
import { CellTimers, Countdown, PopupPool } from '../logic/effects';
import { showsFlightLine, visibleRoute } from '../logic/flight';
import { createPlaceGuide, firstPlaceTarget, PLACE_GUIDE_PARAMS } from '../logic/guide';
import {
    BOARD_RECT,
    BUTTONS,
    type ButtonId,
    buttonAt,
    cellCenterX,
    cellCenterY,
    hpBarTop,
    pointToCell,
    TOWER_BUTTONS,
    TOWER_BUTTON_ORDER,
    type Tool,
    type TowerButtonId
} from '../logic/layout';
import { createMapGame, mapById, type MapId } from '../logic/maps';
import { previewForPhase } from '../logic/preview';
import {
    ageShotLines,
    closeTowerPanel,
    type Enemy,
    type FailureCue,
    failureCue,
    type GameState,
    isTowerKind,
    type Phase,
    runFrame,
    selectTool,
    startWave,
    tapCell,
    toggleSpeed,
    towerRange,
    type TowerKind,
    upgradeCost,
    upgradeSelected
} from '../logic/world';
import { BOARD_COLOR, BUILDING_LOOK, ENEMY_LOOK, TERRAIN_LOOK, UI_COLOR } from './palette';
import { toolLabel, type BuildingKind, type BuildingLook } from '../logic/looks';
import type { EnemyKind } from '../logic/wave';
import { RotateGuard } from './rotateGuard';
import { createPause } from '../logic/pause';
import { resolveStage } from 'dev-stage';

export interface ResultData {
    cleared: boolean;
    kills: number;
    bossKills: number;
    lives: number;
    wave: number;
    mapId: MapId;
}

const FONT = 'sans-serif';
const COLOR = {
    ...BOARD_COLOR,
    ...UI_COLOR
};
// A wide translucent stroke under the bright core line gives the neon glow.
const GLOW_W = 6;
// Build-phase flight-route line: short pink dashes along the S-to-G line.
const FLIGHT_DASH = 6;
const FLIGHT_GAP = 6;
const FLIGHT_LINE_W = 2;
const FLIGHT_LINE_ALPHA = 0.55;
const SLOW_RIM_W = 3;
// Level pips at the bottom of a tower cell: one circle per level, centred as a row.
const LEVEL_PIP_RADIUS = 3.5;
const LEVEL_PIP_GAP = 10;
const LEVEL_PIP_BOTTOM = 10;
// Applied to the render texture that holds the opaque union of all range circles, so overlaps don't darken.
const RANGE_FILL_ALPHA = 0.12;
const PREVIEW_COLOR = '#b0bec5';
const LIFE_COLOR = '#ffffff';
const LIFE_ALERT_COLOR = '#ff5252';
// Preview enemy shapes are scaled down from their board radii to fit the HUD row (64-84 px).
const PREVIEW_ICON_RADIUS: Readonly<Record<EnemyKind, number>> = {
    normal: 8,
    fast: 5.5,
    tank: 10,
    flyer: 8,
    boss: 10
};
const PREVIEW_GAP = 14;
const PREVIEW_NUMBER_GAP = 4;
const GUIDE_DEPTH = 400;
const FAILURE_BLINKS = 4;
const FAILURE_BLINK_DIM = 0.35;
const BUILDING_GLYPH_RADIUS = 15;

type AnyButtonId = ButtonId | TowerButtonId;
const BUTTON_IDS = Object.keys(BUTTONS) as ButtonId[];
const ALL_BUTTON_IDS: readonly AnyButtonId[] = [...BUTTON_IDS, ...TOWER_BUTTON_ORDER];
// Tool buttons: the pictogram is drawn from the building look, above a short common English word and the cost.
const BUTTON_LABELS: Readonly<Record<ButtonId, string>> = {
    wall: `${toolLabel('wall')} ${WALL_COST}`,
    turret: `${toolLabel('turret')} ${TURRET_COST}`,
    slow: `${toolLabel('slow')} ${SLOW_TOWER_COST}`,
    splash: `${toolLabel('splash')} ${SPLASH_TOWER_COST}`,
    sell: `${toolLabel('sell')} ${Math.round(SELL_RATE * 100)}%`,
    start: '',
    speed: '×1'
};

const PAUSE_DIM_ALPHA = 0.6;
/** Over the board, HUD and effects, below the rotate notice. */
const PAUSE_DEPTH = 500;

type RangeTool = 'turret' | 'slow' | 'splash';
const RANGE_COLOR: Readonly<Record<RangeTool, number>> = {
    turret: COLOR.range,
    slow: COLOR.slowRange,
    splash: COLOR.splashRange
};

function isRangeTool(tool: Tool): tool is RangeTool {
    return tool === 'turret' || tool === 'slow' || tool === 'splash';
}

/** Blinking alpha of a failure cue: bright and dim alternate FAILURE_BLINKS times over its duration. */
function blinkAlpha(progress: number): number {
    return Math.floor(progress * FAILURE_BLINKS) % 2 === 0 ? 1 : FAILURE_BLINK_DIM;
}

function drawHeart(g: GameObjects.Graphics, x: number, y: number, r: number, color: number): void {
    g.fillStyle(color);
    g.fillCircle(x - r * 0.45, y - r * 0.25, r * 0.52);
    g.fillCircle(x + r * 0.45, y - r * 0.25, r * 0.52);
    g.fillTriangle(x - r * 0.94, y - r * 0.02, x + r * 0.94, y - r * 0.02, x, y + r * 0.95);
}

function drawCoin(g: GameObjects.Graphics, x: number, y: number, r: number, color: number, edge: number, alpha = 1): void {
    g.fillStyle(color, alpha).fillCircle(x, y, r);
    g.lineStyle(2, edge, alpha).strokeCircle(x, y, r);
    g.lineStyle(1.5, edge, alpha).strokeCircle(x, y, r * 0.62);
}

function drawPlayShape(g: GameObjects.Graphics, x: number, y: number, size: number, color: number, alpha = 1): void {
    g.fillStyle(color, alpha).fillTriangle(x - size * 0.45, y - size * 0.6, x - size * 0.45, y + size * 0.6, x + size * 0.6, y);
}

function drawSpeedShape(g: GameObjects.Graphics, x: number, y: number, size: number, color: number, alpha = 1): void {
    drawPlayShape(g, x - size * 0.55, y, size, color, alpha);
    drawPlayShape(g, x + size * 0.45, y, size, color, alpha);
}

function drawPlayIcon(g: GameObjects.Graphics, x: number, y: number, radius: number): void {
    g.lineStyle(4, 0xffffff, 1).strokeCircle(x, y, radius);
    drawPlayShape(g, x + radius * 0.08, y, radius * 0.9, 0xffffff);
}

export class Game extends Scene {
    private state!: GameState;
    private mapId!: MapId;
    private boardGfx!: GameObjects.Graphics;
    private rangeFillTex!: GameObjects.RenderTexture;
    private rangeShapeGfx!: GameObjects.Graphics;
    private rangeLineGfx!: GameObjects.Graphics;
    private actorGfx!: GameObjects.Graphics;
    private goalFlashGfx!: GameObjects.Graphics;
    private buttonGfx!: GameObjects.Graphics;
    private hudGfx!: GameObjects.Graphics;
    private hudCueGfx!: GameObjects.Graphics;
    private previewGfx!: GameObjects.Graphics;
    private hudWave!: GameObjects.Text;
    private hudLives!: GameObjects.Text;
    private hudCoins!: GameObjects.Text;
    private previewNumberTexts!: GameObjects.Text[];
    private previewHpText!: GameObjects.Text;
    private shownPreview = '';
    private bannerText!: GameObjects.Text;
    private buttonTexts!: Record<ButtonId, GameObjects.Text>;
    private towerButtonTexts!: Record<TowerButtonId, GameObjects.Text>;
    private popupTexts!: GameObjects.Text[];

    private failureFlash!: Countdown;
    private leakFlash!: Countdown;
    private lifeFlash!: Countdown;
    private banner!: Countdown;
    private buttonFlash!: Record<AnyButtonId, Countdown>;
    private rangePulse!: CellTimers;
    private popups!: PopupPool;
    private guard!: RotateGuard;
    private guide!: GestureGuide;
    private guideView!: GestureGuideView;
    private guideCell: CellPos | null = null;
    /** Auto-pause during a wave (docs/spec/pause.md), and its veil. */
    private pause!: PauseState;
    private pauseLayer!: GameObjects.Container;
    private ending = false;
    private inputBlocked = false;
    private actorsWereAnimated = false;
    private buttonsWereFlashing = false;
    private lifeWasAlert = false;
    private hudCoinsAlert = false;
    private shownLives = -1;
    private shownCoins = -1;

    constructor() {
        super('Game');
    }

    create(data: { mapId?: string; wave?: number }) {
        this.mapId = mapById(data?.mapId).id;
        this.state = createMapGame(this.mapId);
        if (import.meta.env.DEV && data?.wave !== undefined) this.state.wave = data.wave;
        this.initEffects();
        // Ignore every tap for a short moment (spec: 操作仕様), so a burst of taps on Title's START can't reach the board.
        this.inputBlocked = true;
        this.time.paused = false;
        this.time.delayedCall(START_INPUT_DELAY * 1000, () => {
            this.inputBlocked = false;
        });
        this.cameras.main.setBackgroundColor(BG_COLOR);

        this.boardGfx = this.add.graphics();
        this.rangeFillTex = this.add.renderTexture(0, 0, CANVAS_W, CANVAS_H).setOrigin(0, 0).setAlpha(RANGE_FILL_ALPHA);
        // Off-screen scratch shape, stamped into rangeFillTex; not on the display list, so destroy it ourselves.
        this.rangeShapeGfx = this.make.graphics({}, false);
        this.events.once('shutdown', () => this.rangeShapeGfx.destroy());
        this.rangeLineGfx = this.add.graphics();
        this.goalFlashGfx = this.add.graphics();
        this.addStartGoalLabels();
        this.actorGfx = this.add.graphics();
        this.addBoardFrame();
        this.buttonGfx = this.add.graphics();
        this.createHud();
        this.buttonTexts = {} as Record<ButtonId, GameObjects.Text>;
        for (const id of BUTTON_IDS) {
            const r = BUTTONS[id];
            const isTool = id !== 'start' && id !== 'speed';
            const x = id === 'speed' ? r.x + r.w / 2 + 14 : r.x + r.w / 2;
            const y = isTool ? r.y + r.h - 18 : r.y + r.h / 2;
            const size = id === 'speed' ? 26 : 20;
            this.buttonTexts[id] = this.add
                .text(x, y, BUTTON_LABELS[id], { fontFamily: FONT, fontSize: size, color: '#ffffff', align: 'center' })
                .setOrigin(0.5);
        }
        this.towerButtonTexts = {} as Record<TowerButtonId, GameObjects.Text>;
        for (const id of TOWER_BUTTON_ORDER) {
            const r = TOWER_BUTTONS[id];
            this.towerButtonTexts[id] = this.add
                .text(r.x + r.w / 2, r.y + r.h / 2, '', { fontFamily: FONT, fontSize: id === 'close' ? 36 : 20, color: '#ffffff', align: 'center' })
                .setOrigin(0.5)
                .setVisible(false);
        }
        this.createEffectTexts();

        this.guide = createPlaceGuide();
        this.guideCell = firstPlaceTarget(this.state.board);
        this.guideView = createGestureGuideView(this, PLACE_GUIDE_PARAMS, { depth: GUIDE_DEPTH });

        // The rotate notice stops the wave and the timers (docs/spec.md "画面サイズ").
        this.guard = new RotateGuard(this, (active) => {
            this.time.paused = active;
        });
        this.input.on('pointerdown', this.onPointerDown, this);
        this.events.once('shutdown', () => this.input.off('pointerdown', this.onPointerDown, this));

        this.pause = createPause(() => this.state.phase === 'wave');
        bindPauseTriggers(this, this.pause);
        const text = (y: number, content: string, fontSize: number) => ({
            x: CANVAS_W / 2,
            y,
            text: content,
            style: { fontFamily: FONT, fontSize, color: '#ffffff' }
        });
        this.pauseLayer = createPauseOverlay(this, {
            width: CANVAS_W,
            height: CANVAS_H,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_DEPTH,
            title: text(CANVAS_H / 2 - 30, 'PAUSED', 48),
            // The resume hint is a play icon (no text); the shared overlay still takes a hint slot.
            hint: text(CANVAS_H / 2 + 30, '', 1)
        });
        const playIcon = this.add.graphics();
        drawPlayIcon(playIcon, CANVAS_W / 2, CANVAS_H / 2 + 30, 26);
        this.pauseLayer.add(playIcon);

        this.redrawStatic();

        // Dev-only QA hook (not in the production bundle): read the state and jump to a later wave to reach the boss waves.
        if (import.meta.env.DEV) {
            const state = this.state;
            const guideCell = this.guideCell;
            const mapId = this.mapId;
            const guardActive = () => this.guard.active;
            const pause = this.pause;
            const qa = {
                scene: 'Game',
                map: mapId,
                get phase() {
                    return state.phase;
                },
                get wave() {
                    return state.wave;
                },
                get stage() {
                    return state.wave;
                },
                gotoStage: (n: unknown) => {
                    const wave = resolveStage(n, WAVE_MAX);
                    if (wave !== null) this.scene.restart({ mapId, wave });
                },
                get speed() {
                    return state.speed;
                },
                get lives() {
                    return state.lives;
                },
                get coins() {
                    return state.coins;
                },
                get preview() {
                    return previewForPhase(state.phase, state.wave);
                },
                get guideTarget() {
                    return guideCell;
                },
                get guard() {
                    return guardActive();
                },
                get paused() {
                    return pause.isPaused;
                },
                get enemyPositions() {
                    return state.enemies.map((e) => [e.x, e.y]);
                },
                get enemyKinds() {
                    return state.enemies.map((e) => `${e.kind ?? 'normal'}:${e.hp}/${e.maxHp}`);
                },
                setBossHp: (hp: number) => {
                    for (const e of state.enemies) if (e.kind === 'boss') e.hp = hp;
                },
                setup: (wave: number, lives: number, coins: number) => {
                    state.wave = wave;
                    state.lives = lives;
                    state.coins = coins;
                    this.refreshHud();
                    this.redrawStatic();
                }
            };
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private initEffects() {
        this.failureFlash = new Countdown(INVALID_FLASH);
        this.leakFlash = new Countdown(LEAK_FLASH);
        this.lifeFlash = new Countdown(LIFE_FLASH);
        this.banner = new Countdown(BANNER_TIME);
        this.buttonFlash = {} as Record<AnyButtonId, Countdown>;
        for (const id of ALL_BUTTON_IDS) this.buttonFlash[id] = new Countdown(BUTTON_FLASH);
        this.rangePulse = new CellTimers(RANGE_PULSE);
        this.popups = new PopupPool(POPUP_MAX, POPUP_TIME);
        this.ending = false;
        this.actorsWereAnimated = false;
        this.buttonsWereFlashing = false;
        this.lifeWasAlert = false;
        this.hudCoinsAlert = false;
        this.shownLives = -1;
        this.shownCoins = -1;
        this.shownPreview = '';
    }

    private createHud() {
        const y = HUD_STATUS_Y;
        this.hudGfx = this.add.graphics();
        drawHeart(this.hudGfx, 244, y, 11, COLOR.heart);
        drawCoin(this.hudGfx, 408, y, 11, COLOR.coin, COLOR.coinEdge);
        const style = { fontFamily: FONT, fontSize: HUD_STATUS_FONT, color: '#ffffff' };
        this.hudWave = this.add.text(CANVAS_W * 0.18, y, '', style).setOrigin(0.5);
        this.hudLives = this.add.text(260, y, '', style).setOrigin(0, 0.5);
        this.hudCoins = this.add.text(424, y, '', style).setOrigin(0, 0.5);
        this.hudCueGfx = this.add.graphics();
        this.previewGfx = this.add.graphics();
        const previewStyle = { fontFamily: FONT, fontSize: HUD_PREVIEW_FONT, color: PREVIEW_COLOR };
        this.previewNumberTexts = [];
        for (let i = 0; i < 4; i++) {
            this.previewNumberTexts.push(this.add.text(0, HUD_PREVIEW_Y, '', previewStyle).setOrigin(0, 0.5).setVisible(false));
        }
        this.previewHpText = this.add.text(0, HUD_PREVIEW_Y, '', previewStyle).setOrigin(0, 0.5).setVisible(false);
    }

    private createEffectTexts() {
        const popupStyle = { fontFamily: FONT, fontSize: 22, color: '#ffe082', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3 };
        this.popupTexts = [];
        for (let i = 0; i < POPUP_MAX; i++) {
            this.popupTexts.push(this.add.text(0, 0, `+${KILL_REWARD}`, popupStyle).setOrigin(0.5).setVisible(false));
        }
        this.bannerText = this.add
            .text(BOARD_RECT.x + BOARD_RECT.w / 2, BOARD_RECT.y + BOARD_RECT.h / 2, '', {
                fontFamily: FONT,
                fontSize: 36,
                color: '#ffffff',
                fontStyle: 'bold',
                stroke: '#000000',
                strokeThickness: 6
            })
            .setOrigin(0.5)
            .setVisible(false);
    }

    update(_time: number, delta: number) {
        if (this.guard.active) return; // the rotate notice holds the whole Scene
        // Capped like the logic (DT_MAX), so a slow frame can't swallow a whole effect; 0 while auto-paused.
        const dt = this.pause.frame(delta);
        this.pauseLayer.setVisible(this.pause.isPaused);
        if (this.pause.isPaused) return;
        // Age running effects first: ones started below get their full length from this frame on.
        this.tickEffects(dt);
        // Logic is frozen while fading out; shot lines still age with the other effects.
        if (this.ending) ageShotLines(this.state, dt);
        else if (this.state.phase === 'wave') this.stepWave(dt);
        this.updatePlaceGuide(delta);
        this.drawEffectsIfNeeded();
    }

    /** Advances and draws the first-placement finger guide while the board is still empty in build. */
    private updatePlaceGuide(deltaMs: number): void {
        const active = this.state.phase === 'build' && !this.ending;
        this.guide.advance(deltaMs, active);
        const cell = this.guideCell;
        const show =
            active &&
            cell !== null &&
            this.guide.visible &&
            this.state.selected === null &&
            getCell(this.state.board, cell.col, cell.row) === 'empty';
        if (!show || !cell) {
            this.guideView.clear();
            return;
        }
        this.guideView.draw(this.guide, cellCenterX(cell.col), cellCenterY(cell.row));
    }

    /** Covers everything outside the board with the background so range circles stay on the board. */
    private addBoardFrame() {
        const g = this.add.graphics();
        const right = BOARD_RECT.x + BOARD_RECT.w;
        const bottom = BOARD_RECT.y + BOARD_RECT.h;
        g.fillStyle(BG_COLOR);
        g.fillRect(0, 0, CANVAS_W, BOARD_RECT.y);
        g.fillRect(0, bottom, CANVAS_W, CANVAS_H - bottom);
        g.fillRect(0, BOARD_RECT.y, BOARD_RECT.x, BOARD_RECT.h);
        g.fillRect(right, BOARD_RECT.y, CANVAS_W - right, BOARD_RECT.h);
    }

    private stepWave(dt: number) {
        // At 2x this runs the logic twice; each update's events are read before the next one clears them.
        runFrame(this.state, dt, (phase) => this.afterStep(phase));
    }

    private afterStep(phase: Phase) {
        const { events } = this.state;
        for (let i = 0; i < events.killX.length; i++) this.popups.spawn(events.killX[i], events.killY[i], events.killReward[i]);
        if (events.leaks > 0) {
            this.leakFlash.start();
            this.lifeFlash.start();
        }
        if (phase === 'gameover' || phase === 'cleared') {
            this.refreshHud();
            this.drawButtons();
            this.beginEnding(phase === 'cleared');
        } else if (phase === 'build') {
            this.showBanner(this.state.wave - 1);
            this.redrawStatic();
        } else if (this.state.lives !== this.shownLives || this.state.coins !== this.shownCoins) {
            this.refreshHud();
        }
    }

    private tickEffects(dt: number) {
        this.failureFlash.tick(dt);
        this.leakFlash.tick(dt);
        this.lifeFlash.tick(dt);
        this.banner.tick(dt);
        for (const id of ALL_BUTTON_IDS) this.buttonFlash[id].tick(dt);
        this.rangePulse.tick(dt);
        this.popups.tick(dt);
    }

    private drawEffectsIfNeeded() {
        const animated =
            this.state.phase === 'wave' ||
            this.ending ||
            this.failureFlash.active ||
            this.leakFlash.active ||
            this.popups.anyActive ||
            (this.rangePulse.size > 0 && this.showsRanges());
        // One extra frame after the last animation clears what it left behind.
        if (animated || this.actorsWereAnimated) this.drawActors();
        this.actorsWereAnimated = animated;

        let flashing = false;
        for (const id of ALL_BUTTON_IDS) if (this.buttonFlash[id].active) flashing = true;
        if (flashing || this.buttonsWereFlashing) this.drawButtons();
        this.buttonsWereFlashing = flashing;

        const alert = this.lifeFlash.active;
        if (alert !== this.lifeWasAlert) this.hudLives.setColor(alert ? LIFE_ALERT_COLOR : LIFE_COLOR);
        this.lifeWasAlert = alert;

        const cue = this.failureFlash.active ? failureCue(this.state) : null;
        const coinAlert = cue?.target === 'coins';
        if (coinAlert !== this.hudCoinsAlert) this.hudCoins.setColor(coinAlert ? LIFE_ALERT_COLOR : LIFE_COLOR);
        this.hudCoinsAlert = coinAlert;
        this.hudCoins.setAlpha(coinAlert ? blinkAlpha(this.failureFlash.progress) : 1);
        this.drawFailureHud(cue);

        this.updateBanner();
        this.updatePopupTexts();
    }

    /** The HUD part of a failure cue: the blinking coin icon in row 2 when coins are short. */
    private drawFailureHud(cue: FailureCue | null): void {
        const g = this.hudCueGfx;
        g.clear();
        if (!cue || cue.target !== 'coins') return;
        const alpha = blinkAlpha(this.failureFlash.progress);
        drawCoin(g, CANVAS_W / 2, HUD_CUE_Y, HUD_CUE_RADIUS, COLOR.leak, COLOR.leak, alpha);
    }

    private onPointerDown(pointer: Input.Pointer) {
        if (this.guard.active) return;
        // The resume tap does nothing else.
        if (!this.pause.acceptPointerDown()) return;
        if (this.ending || this.inputBlocked) return;
        const button = buttonAt(pointer.x, pointer.y, this.state.selected !== null);
        if (button === 'start') {
            if (!startWave(this.state)) return;
            this.guide.act();
            this.buttonFlash.start.start();
            this.banner.stop();
            this.redrawStatic();
            return;
        }
        if (button === 'speed') {
            if (!toggleSpeed(this.state)) return;
            this.buttonFlash.speed.start();
            this.drawButtons();
            return;
        }
        if (button === 'upgrade') {
            const result = upgradeSelected(this.state);
            if (result === 'upgraded') this.buttonFlash.upgrade.start();
            else if (result === 'failed') this.failureFlash.start();
            if (result !== 'ignored') this.redrawStatic();
            return;
        }
        if (button === 'close') {
            closeTowerPanel(this.state);
            this.buttonFlash.close.start();
            this.redrawStatic();
            return;
        }
        if (button) {
            this.buttonFlash[button].start();
            selectTool(this.state, button);
            this.redrawStatic();
            return;
        }
        const cell = pointToCell(pointer.x, pointer.y);
        if (!cell) return;
        const hadSelection = this.state.selected !== null;
        const result = tapCell(this.state, cell.col, cell.row);
        const index = indexOf(this.state.board, cell.col, cell.row);
        if (result === 'failed') {
            this.failureFlash.start();
        } else if (result === 'placed') {
            this.guide.act();
            if (isRangeTool(this.state.tool)) this.rangePulse.start(index);
        } else if (result === 'sold') {
            this.rangePulse.remove(index);
        }
        // An ignored tap can still clear the selection, so the panel and outline must be redrawn then too.
        if (result !== 'ignored' || hadSelection !== (this.state.selected !== null)) this.redrawStatic();
    }

    private beginEnding(cleared: boolean) {
        const { kills, bossKills, lives, wave } = this.state;
        const data: ResultData = { cleared, kills, bossKills, lives, wave, mapId: this.mapId };
        this.ending = true;
        this.guide.act();
        this.guideView.clear();
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Result', data));
        this.cameras.main.fadeOut(FADE_TIME * 1000, 0, 0, 0);
    }

    private showBanner(clearedWave: number) {
        this.bannerText.setText(`WAVE ${clearedWave} CLEAR +${WAVE_BONUS}`);
        this.banner.start();
    }

    private updateBanner() {
        if (!this.banner.active) {
            if (this.bannerText.visible) this.bannerText.setVisible(false);
            return;
        }
        this.bannerText.setVisible(true).setAlpha(Math.min(1, this.banner.left / BANNER_FADE));
    }

    private updatePopupTexts() {
        const items = this.popups.items;
        for (let i = 0; i < items.length; i++) {
            const p = items[i];
            const text = this.popupTexts[i];
            if (!p.active) {
                if (text.visible) text.setVisible(false);
                continue;
            }
            const t = p.age / POPUP_TIME;
            const label = `+${p.reward}`;
            if (text.text !== label) text.setText(label);
            text.setVisible(true).setPosition(p.x, p.y - POPUP_RISE * t).setAlpha(1 - t);
        }
    }

    private refreshHud() {
        const s = this.state;
        this.shownLives = s.lives;
        this.shownCoins = s.coins;
        this.hudWave.setText(`WAVE ${s.wave}/${WAVE_MAX}`);
        this.hudLives.setText(`${s.lives}`);
        this.hudCoins.setText(`${s.coins}`);
        this.refreshPreview();
    }

    /** The next-wave preview shows only while building; the row is empty in the wave and ending phases. */
    private refreshPreview() {
        const preview = previewForPhase(this.state.phase, this.state.wave);
        const key = preview ? `${this.state.wave}` : '';
        if (key === this.shownPreview) return;
        this.shownPreview = key;
        this.previewGfx.clear();
        for (const text of this.previewNumberTexts) text.setVisible(false);
        this.previewHpText.setVisible(false);
        if (!preview) return;
        const numbers = preview.counts.map((c, i) => {
            const text = this.previewNumberTexts[i].setText(`${c.count}`);
            return { text, width: text.width };
        });
        const hpWidth = this.previewHpText.setText(`HP ${preview.totalHp}`).width;
        const widths = preview.counts.map((c, i) => 2 * PREVIEW_ICON_RADIUS[c.kind] + PREVIEW_NUMBER_GAP + numbers[i].width);
        let total = widths.reduce((sum, w) => sum + w + PREVIEW_GAP, 0) + hpWidth;
        if (preview.boss) total += PREVIEW_GAP + 2 * PREVIEW_ICON_RADIUS.boss;
        let x = Math.max(0, (CANVAS_W - total) / 2);
        preview.counts.forEach((c, i) => {
            const r = PREVIEW_ICON_RADIUS[c.kind];
            this.drawPreviewGlyph(this.previewGfx, c.kind, x + r, HUD_PREVIEW_Y, r);
            numbers[i].text.setPosition(x + 2 * r + PREVIEW_NUMBER_GAP, HUD_PREVIEW_Y).setVisible(true);
            x += widths[i] + PREVIEW_GAP;
        });
        this.previewHpText.setPosition(x, HUD_PREVIEW_Y).setVisible(true);
        x += hpWidth;
        if (preview.boss) {
            const r = PREVIEW_ICON_RADIUS.boss;
            this.drawPreviewGlyph(this.previewGfx, 'boss', x + PREVIEW_GAP + r, HUD_PREVIEW_Y, r);
        }
    }

    /** A small enemy shape in the HUD preview: the same shape and colour as on the board, scaled down. */
    private drawPreviewGlyph(g: GameObjects.Graphics, kind: EnemyKind, cx: number, cy: number, r: number): void {
        const look = ENEMY_LOOK[kind];
        if (look.shape === 'diamond') {
            this.traceDiamond(g, cx, cy, r);
            g.fillStyle(look.color, 0.9).fillPath();
            this.traceDiamond(g, cx, cy, r);
            g.lineStyle(1.5, look.glow, 0.9).strokePath();
        } else {
            g.fillStyle(look.color, 0.9).fillCircle(cx, cy, r);
            g.lineStyle(1.5, look.glow, 0.9).strokeCircle(cx, cy, r);
        }
    }

    /** Redraws everything that only changes on player actions or phase changes. */
    private redrawStatic() {
        this.refreshHud();
        this.drawBoard();
        this.drawButtons();
    }

    private showsRanges(): boolean {
        return this.state.phase === 'build' && isRangeTool(this.state.tool);
    }

    private drawBoard() {
        const g = this.boardGfx;
        const { board } = this.state;
        g.clear();
        g.fillStyle(COLOR.board).fillRect(BOARD_RECT.x, BOARD_RECT.y, BOARD_RECT.w, BOARD_RECT.h);
        for (let row = 0; row < board.rows; row++) {
            for (let col = 0; col < board.cols; col++) {
                const x = BOARD_RECT.x + col * CELL;
                const y = BOARD_RECT.y + row * CELL;
                const terrain = getTerrain(board, col, row);
                this.drawTerrain(g, x, y, terrain);
                if (isStart(board, col, row)) this.drawEndCell(g, x, y, COLOR.start, COLOR.startGlow);
                else if (isGoal(board, col, row)) this.drawEndCell(g, x, y, COLOR.goal, COLOR.goalGlow);
                const kind = getCell(board, col, row);
                if (kind !== 'empty') this.drawBuilding(g, x, y, kind, terrain);
                if (isTowerKind(kind)) this.drawLevelPips(g, x, y, getTowerLevel(board, col, row));
            }
        }
        this.drawGrid(g, board.cols, board.rows);
        const selected = this.state.selected;
        if (selected) {
            const rx = BOARD_RECT.x + selected.col * CELL + 2;
            const ry = BOARD_RECT.y + selected.row * CELL + 2;
            g.lineStyle(9, COLOR.selected, 0.22).strokeRoundedRect(rx, ry, CELL - 4, CELL - 4, 6);
            g.lineStyle(3, COLOR.selected).strokeRoundedRect(rx, ry, CELL - 4, CELL - 4, 6);
        }
        this.drawRanges();
        if (this.state.phase === 'build') this.drawPathPreview(g);
        if (showsFlightLine(this.state.phase, this.state.wave)) this.drawFlightLine(g);
    }

    /** Plain cell texture, or the rock/swamp terrain drawn on top of it. */
    private drawTerrain(g: GameObjects.Graphics, x: number, y: number, terrain: ReturnType<typeof getTerrain>) {
        g.fillStyle(terrain === 'swamp' ? TERRAIN_LOOK.swamp.color : TERRAIN_LOOK.plain.color).fillRect(x, y, CELL, CELL);
        if (terrain === 'swamp') this.drawSwamp(g, x, y);
        else if (terrain === 'rock') this.drawRock(g, x, y);
        g.lineStyle(1, TERRAIN_LOOK.plain.glow, 0.4).strokeRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3);
    }

    /** Neon S/G cell: dark tinted fill with a glowing outline, so the white letter stays readable. */
    private drawEndCell(g: GameObjects.Graphics, x: number, y: number, color: number, glow: number) {
        g.fillStyle(color, 0.22).fillRect(x, y, CELL, CELL);
        g.lineStyle(GLOW_W, glow, 0.6).strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);
        g.lineStyle(2.5, color).strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);
    }

    /** Neon building: a dark tile with the same pictogram as its tool button (bricks, cannon, snowflake or burst). */
    private drawBuilding(g: GameObjects.Graphics, x: number, y: number, kind: BuildingKind, terrain: ReturnType<typeof getTerrain>) {
        const look = BUILDING_LOOK[kind];
        const cx = x + CELL / 2;
        const cy = y + CELL / 2;
        const base =
            kind === 'turret' ? COLOR.turretBase : kind === 'slow' ? COLOR.slowBase : kind === 'splash' ? COLOR.splashBase : COLOR.wallBase;
        g.fillStyle(base).fillRoundedRect(x + 4, y + 4, CELL - 8, CELL - 8, 8);
        g.lineStyle(1, look.color, 0.4).strokeRoundedRect(x + 4, y + 4, CELL - 8, CELL - 8, 8);
        if (terrain === 'swamp') {
            // Keep a small wave on the tile so a building on a swamp cell differs from one on plain ground.
            g.lineStyle(2, TERRAIN_LOOK.swamp.glow, 0.9);
            g.beginPath();
            g.moveTo(x + 8, y + 14);
            g.lineTo(x + 13, y + 10);
            g.lineTo(x + 18, y + 14);
            g.lineTo(x + 23, y + 10);
            g.strokePath();
        }
        this.drawBuildingGlyph(g, look, cx, cy, BUILDING_GLYPH_RADIUS);
    }

    /** Shared by the board buildings and the tool buttons; the shape (frame and pictogram) says the kind. */
    private drawBuildingGlyph(g: GameObjects.Graphics, look: BuildingLook, cx: number, cy: number, r: number): void {
        if (look.shape === 'bricks') this.drawBricksIcon(g, look, cx, cy, r);
        else if (look.shape === 'cannon') this.drawCannonIcon(g, look, cx, cy, r);
        else if (look.shape === 'snowflake') this.drawSnowflakeIcon(g, look, cx, cy, r);
        else this.drawBurstIcon(g, look, cx, cy, r);
    }

    /** Wall icon: a square frame filled with staggered brick courses. */
    private drawBricksIcon(g: GameObjects.Graphics, look: BuildingLook, cx: number, cy: number, r: number): void {
        const x = cx - r;
        const y = cy - r;
        const size = 2 * r;
        const row = size / 3;
        g.fillStyle(look.color, 0.2).fillRoundedRect(x, y, size, size, 4);
        g.lineStyle(GLOW_W, look.color, 0.22).strokeRoundedRect(x, y, size, size, 4);
        g.lineStyle(2.5, look.color).strokeRoundedRect(x, y, size, size, 4);
        g.lineStyle(2, look.color, 0.95);
        g.lineBetween(x + 1.5, y + row, x + size - 1.5, y + row);
        g.lineBetween(x + 1.5, y + 2 * row, x + size - 1.5, y + 2 * row);
        g.lineBetween(cx, y + 1.5, cx, y + row - 1);
        g.lineBetween(cx - r / 2, y + row + 1, cx - r / 2, y + 2 * row - 1);
        g.lineBetween(cx + r / 2, y + row + 1, cx + r / 2, y + 2 * row - 1);
        g.lineBetween(cx, y + 2 * row + 1, cx, y + size - 1.5);
    }

    /** Turret icon: a circular frame with a cannon barrel on a round mount. */
    private drawCannonIcon(g: GameObjects.Graphics, look: BuildingLook, cx: number, cy: number, r: number): void {
        g.fillStyle(look.color, 0.14).fillCircle(cx, cy, r + 1);
        g.lineStyle(GLOW_W, look.glow, 0.65).strokeCircle(cx, cy, r + 1);
        g.lineStyle(2.5, look.color).strokeCircle(cx, cy, r + 1);
        g.fillStyle(look.color).fillRoundedRect(cx - r * 0.3, cy - r * 1.05, r * 0.6, r * 1.15, 2);
        g.fillStyle(look.color).fillCircle(cx, cy + r * 0.3, r * 0.52);
        g.fillStyle(look.glow).fillCircle(cx, cy + r * 0.3, r * 0.2);
    }

    /** Slow tower icon: a hexagonal frame with a six-armed snowflake. */
    private drawSnowflakeIcon(g: GameObjects.Graphics, look: BuildingLook, cx: number, cy: number, r: number): void {
        const frame = r + 2;
        this.traceRegularPolygon(g, cx, cy, frame, 6);
        g.fillStyle(look.color, 0.14).fillPath();
        this.traceRegularPolygon(g, cx, cy, frame, 6);
        g.lineStyle(GLOW_W, look.glow, 0.7).strokePath();
        this.traceRegularPolygon(g, cx, cy, frame, 6);
        g.lineStyle(2.5, look.color).strokePath();
        const arm = r * 0.68;
        g.lineStyle(2, look.color);
        for (let k = 0; k < 6; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 3;
            g.lineBetween(cx, cy, cx + Math.cos(a) * arm, cy + Math.sin(a) * arm);
            const bx = cx + Math.cos(a) * arm * 0.62;
            const by = cy + Math.sin(a) * arm * 0.62;
            for (const sign of [-1, 1]) {
                const ba = a + (sign * Math.PI) / 3;
                g.lineBetween(bx, by, bx + Math.cos(ba) * arm * 0.38, by + Math.sin(ba) * arm * 0.38);
            }
        }
        g.fillStyle(look.color).fillCircle(cx, cy, r * 0.17);
    }

    /** Splash tower icon: a diamond frame around an eight-point burst. */
    private drawBurstIcon(g: GameObjects.Graphics, look: BuildingLook, cx: number, cy: number, r: number): void {
        this.traceDiamond(g, cx, cy, r + 2);
        g.fillStyle(look.color, 0.14).fillPath();
        this.traceDiamond(g, cx, cy, r + 2);
        g.lineStyle(GLOW_W, look.glow, 0.7).strokePath();
        this.traceDiamond(g, cx, cy, r + 2);
        g.lineStyle(2.5, look.color).strokePath();
        const outer = r * 0.78;
        const inner = r * 0.34;
        g.beginPath();
        for (let i = 0; i < 16; i++) {
            const a = -Math.PI / 2 + (i * Math.PI) / 8;
            const rr = i % 2 === 0 ? outer : inner;
            const px = cx + Math.cos(a) * rr;
            const py = cy + Math.sin(a) * rr;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.closePath();
        g.fillStyle(look.color).fillPath();
        g.fillStyle(0xfff3d0).fillCircle(cx, cy, r * 0.18);
    }

    /** Low-alpha glow line under the bright grid lines. */
    private drawGrid(g: GameObjects.Graphics, cols: number, rows: number) {
        const draw = (width: number, color: number, alpha: number) => {
            g.lineStyle(width, color, alpha);
            for (let col = 0; col <= cols; col++) {
                g.lineBetween(BOARD_RECT.x + col * CELL, BOARD_RECT.y, BOARD_RECT.x + col * CELL, BOARD_RECT.y + BOARD_RECT.h);
            }
            for (let row = 0; row <= rows; row++) {
                g.lineBetween(BOARD_RECT.x, BOARD_RECT.y + row * CELL, BOARD_RECT.x + BOARD_RECT.w, BOARD_RECT.y + row * CELL);
            }
        };
        draw(5, COLOR.gridGlow, 0.55);
        draw(1, COLOR.grid, 0.9);
    }

    /** One bright dot per level along the bottom of a tower cell, so levels 1-3 are told apart. */
    private drawLevelPips(g: GameObjects.Graphics, x: number, y: number, level: number) {
        const gap = LEVEL_PIP_GAP;
        const startX = x + CELL / 2 - ((level - 1) * gap) / 2;
        const py = y + CELL - LEVEL_PIP_BOTTOM;
        for (let i = 0; i < level; i++) {
            const px = startX + i * gap;
            g.fillStyle(0x111a2e).fillCircle(px, py, LEVEL_PIP_RADIUS + 1.5);
            g.fillStyle(COLOR.levelPip).fillCircle(px, py, LEVEL_PIP_RADIUS);
        }
    }

    /** Dashed line over the board along the flyers' route, outside the S and G cells. */
    private drawFlightLine(g: GameObjects.Graphics) {
        const seg = visibleRoute(this.state.route);
        if (seg === null) return;
        const dx = seg.x1 - seg.x0;
        const dy = seg.y1 - seg.y0;
        const len = Math.hypot(dx, dy);
        const ux = dx / len;
        const uy = dy / len;
        g.lineStyle(FLIGHT_LINE_W, ENEMY_LOOK.flyer.color, FLIGHT_LINE_ALPHA);
        for (let d = 0; d < len; d += FLIGHT_DASH + FLIGHT_GAP) {
            const end = Math.min(d + FLIGHT_DASH, len);
            g.lineBetween(seg.x0 + ux * d, seg.y0 + uy * d, seg.x0 + ux * end, seg.y0 + uy * end);
        }
    }

    /** Diamond whose corners are r px from the centre (the flyer's shape). */
    private traceDiamond(g: GameObjects.Graphics, x: number, y: number, r: number) {
        g.beginPath();
        g.moveTo(x, y - r);
        g.lineTo(x + r, y);
        g.lineTo(x, y + r);
        g.lineTo(x - r, y);
        g.closePath();
    }

    /** Regular polygon with `sides` corners on a circle of radius r, starting at the top. */
    private traceRegularPolygon(g: GameObjects.Graphics, x: number, y: number, r: number, sides: number) {
        g.beginPath();
        for (let i = 0; i < sides; i++) {
            const a = -Math.PI / 2 + (i * Math.PI * 2) / sides;
            const px = x + Math.cos(a) * r;
            const py = y + Math.sin(a) * r;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.closePath();
    }

    /** Two glowing wave lines over the swamp cell's dark teal fill. */
    private drawSwamp(g: GameObjects.Graphics, x: number, y: number) {
        for (const wy of [CELL * 0.35, CELL * 0.7]) {
            for (const [width, alpha] of [
                [GLOW_W, 0.28],
                [2, 0.95]
            ] as const) {
                g.lineStyle(width, TERRAIN_LOOK.swamp.glow, alpha);
                g.beginPath();
                g.moveTo(x + 6, y + wy);
                for (let i = 1; i <= 4; i++) g.lineTo(x + 6 + i * ((CELL - 12) / 4), y + wy + (i % 2 === 1 ? -4 : 4));
                g.strokePath();
            }
        }
    }

    /** An angular slate lump with a bright rim and a lit face (neon rock). */
    private drawRock(g: GameObjects.Graphics, x: number, y: number) {
        const lump = [[10, 46], [5, 26], [17, 8], [38, 6], [51, 25], [45, 47]];
        const face = [[17, 38], [14, 26], [22, 16], [36, 15], [43, 26], [38, 38]];
        const trace = (points: number[][]) => {
            g.beginPath();
            g.moveTo(x + points[0][0], y + points[0][1]);
            for (let i = 1; i < points.length; i++) g.lineTo(x + points[i][0], y + points[i][1]);
            g.closePath();
        };
        trace(lump);
        g.fillStyle(0x18233f).fillPath();
        g.lineStyle(GLOW_W, TERRAIN_LOOK.rock.glow, 0.55).strokePath();
        g.lineStyle(2, TERRAIN_LOOK.rock.color).strokePath();
        trace(face);
        g.fillStyle(TERRAIN_LOOK.rock.color, 0.28).fillPath();
        g.lineStyle(1.5, TERRAIN_LOOK.rock.color, 0.9).strokePath();
    }

    /** Range circles of the buildings of the selected range tool only; the circles are clipped to the board. */
    private drawRanges() {
        const fill = this.rangeShapeGfx;
        const line = this.rangeLineGfx;
        fill.clear();
        line.clear();
        this.rangeFillTex.clear();
        const { board, tool } = this.state;
        if (!this.showsRanges() || !isRangeTool(tool)) {
            this.rangeFillTex.render();
            return;
        }
        const color = RANGE_COLOR[tool];
        fill.fillStyle(color, 1);
        const circles: Array<{ x: number; y: number; r: number }> = [];
        for (let row = 0; row < board.rows; row++) {
            for (let col = 0; col < board.cols; col++) {
                if (getCell(board, col, row) !== tool) continue;
                const x = cellCenterX(col);
                const y = cellCenterY(row);
                const r = this.rangeRadiusOf(tool, col, row);
                fill.fillCircle(x, y, r);
                circles.push({ x, y, r });
            }
        }
        for (const [width, alpha] of [
            [GLOW_W, 0.2],
            [2, 0.85]
        ] as const) {
            line.lineStyle(width, color, alpha);
            for (const c of circles) line.strokeCircle(c.x, c.y, c.r);
        }
        this.rangeFillTex.draw(fill).render();
    }

    /** Range of the building in a cell: slow towers have a fixed range, turrets/splash towers depend on their level. */
    private rangeRadiusOf(tool: RangeTool, col: number, row: number): number {
        return tool === 'slow' ? SLOW_RANGE : towerRange(tool, getTowerLevel(this.state.board, col, row));
    }

    /** The selected tower's kind and level, or null when no upgradable tower is selected. */
    private selectedTower(): { kind: TowerKind; level: number } | null {
        const selected = this.state.selected;
        if (!selected) return null;
        const kind = getCell(this.state.board, selected.col, selected.row);
        if (!isTowerKind(kind)) return null;
        return { kind, level: getTowerLevel(this.state.board, selected.col, selected.row) };
    }

    private drawPathPreview(g: GameObjects.Graphics) {
        const { board } = this.state;
        for (const p of this.state.path) {
            if (isStart(board, p.col, p.row) || isGoal(board, p.col, p.row)) continue;
            const x = cellCenterX(p.col);
            const y = cellCenterY(p.row);
            g.fillStyle(COLOR.path, 0.25).fillCircle(x, y, 9);
            g.fillStyle(COLOR.path, 0.95).fillCircle(x, y, 4.5);
        }
    }

    private addStartGoalLabels() {
        const { start, goal } = this.state.board;
        const style = { fontFamily: FONT, fontSize: 28, color: '#ffffff', fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 };
        this.add.text(cellCenterX(start.col), cellCenterY(start.row), 'S', style).setOrigin(0.5);
        this.add.text(cellCenterX(goal.col), cellCenterY(goal.row), 'G', style).setOrigin(0.5);
    }

    private drawButtons() {
        const g = this.buttonGfx;
        const s = this.state;
        const tower = this.selectedTower();
        g.clear();
        for (const id of BUTTON_IDS) {
            if (tower && (id === 'start' || id === 'speed')) {
                this.buttonTexts[id].setVisible(false);
                continue;
            }
            const r = BUTTONS[id];
            const disabled = (id === 'start' && s.phase !== 'build') || (id === 'speed' && s.phase !== 'wave');
            let color: number = COLOR.button;
            let border: number = COLOR.buttonBorder;
            let borderWidth = 2;
            // Flash wins over the disabled look: a valid Start tap flashes even though the wave has begun.
            if (this.buttonFlash[id].active) {
                color = COLOR.buttonFlash;
                border = COLOR.buttonFlashBorder;
                borderWidth = 3;
            } else if (disabled) {
                color = COLOR.buttonDisabled;
                border = COLOR.buttonDisabledBorder;
            } else if (id === 'speed' ? s.speed > 1 : id === s.tool) {
                color = COLOR.buttonSelected;
                border = COLOR.buttonSelectedBorder;
            }
            this.drawButton(g, r, color, border, borderWidth);
            const alpha = disabled ? 0.4 : 1;
            this.buttonTexts[id].setVisible(true).setAlpha(alpha);
            const glyphColor = disabled ? COLOR.buttonDisabledBorder : 0xffffff;
            if (id === 'start') {
                drawPlayShape(g, r.x + r.w / 2, r.y + r.h / 2, 36, glyphColor, alpha);
            } else if (id === 'speed') {
                this.buttonTexts[id].setText(`×${s.speed}`).setAlpha(alpha);
                drawSpeedShape(g, r.x + r.w / 2 - 38, r.y + r.h / 2, 16, glyphColor, alpha);
            } else {
                this.drawToolGlyph(g, id, r.x + r.w / 2, r.y + r.h / 2 - 10);
            }
        }
        if (!tower) {
            for (const id of TOWER_BUTTON_ORDER) this.towerButtonTexts[id].setVisible(false);
            return;
        }
        for (const id of TOWER_BUTTON_ORDER) {
            const r = TOWER_BUTTONS[id];
            let label = '×';
            let disabled = false;
            if (id === 'upgrade') {
                const cost = upgradeCost(tower.kind, tower.level);
                disabled = cost === null;
                label = cost === null ? `▲\nLv.${tower.level} MAX` : `▲ ${cost}\nLv.${tower.level}→${tower.level + 1}`;
            }
            let color: number = COLOR.button;
            let border: number = COLOR.buttonBorder;
            let borderWidth = 2;
            if (this.buttonFlash[id].active) {
                color = COLOR.buttonFlash;
                border = COLOR.buttonFlashBorder;
                borderWidth = 3;
            } else if (disabled) {
                color = COLOR.buttonDisabled;
                border = COLOR.buttonDisabledBorder;
            }
            this.drawButton(g, r, color, border, borderWidth);
            this.towerButtonTexts[id].setVisible(true).setText(label).setAlpha(disabled ? 0.4 : 1);
        }
    }

    /** A tool button's pictogram, the same bricks / cannon / snowflake / burst as the building on the board. */
    private drawToolGlyph(g: GameObjects.Graphics, id: Exclude<ButtonId, 'start' | 'speed'>, cx: number, cy: number): void {
        if (id === 'sell') {
            drawCoin(g, cx + 6, cy, 11, COLOR.coin, COLOR.coinEdge);
            g.lineStyle(3, 0xffffff, 0.9).lineBetween(cx - 4, cy, cx - 18, cy);
            g.fillStyle(0xffffff, 0.9).fillTriangle(cx - 24, cy, cx - 16, cy - 6, cx - 16, cy + 6);
            return;
        }
        this.drawBuildingGlyph(g, BUILDING_LOOK[id as BuildingKind], cx, cy, BUILDING_GLYPH_RADIUS);
    }

    /** Rounded button with a neon outline; only the look changes, the rect stays as laid out in logic/layout. */
    private drawButton(g: GameObjects.Graphics, r: { x: number; y: number; w: number; h: number }, fill: number, border: number, borderWidth: number) {
        g.fillStyle(fill).fillRoundedRect(r.x, r.y, r.w, r.h, 10);
        g.lineStyle(borderWidth, border).strokeRoundedRect(r.x, r.y, r.w, r.h, 10);
    }

    /** The board part of a failure cue: a single end cell (S/G) or every path cell, never the same place. */
    private drawFailureBoard(g: GameObjects.Graphics, cue: FailureCue | null): void {
        if (!cue) return;
        const alpha = blinkAlpha(this.failureFlash.progress);
        if (cue.target === 'cell' && cue.cell) {
            const x = BOARD_RECT.x + cue.cell.col * CELL;
            const y = BOARD_RECT.y + cue.cell.row * CELL;
            g.fillStyle(COLOR.invalid, 0.35 * alpha).fillRect(x, y, CELL, CELL);
            g.lineStyle(4, COLOR.invalid, alpha).strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);
        } else if (cue.target === 'path') {
            for (const p of cue.path) {
                const x = BOARD_RECT.x + p.col * CELL;
                const y = BOARD_RECT.y + p.row * CELL;
                g.fillStyle(COLOR.invalid, 0.32 * alpha).fillRect(x, y, CELL, CELL);
                g.lineStyle(2, COLOR.invalid, alpha).strokeRect(x + 4, y + 4, CELL - 8, CELL - 8);
            }
        }
    }

    private drawGoalFlash() {
        const g = this.goalFlashGfx;
        g.clear();
        if (!this.leakFlash.active) return;
        const { goal } = this.state.board;
        const alpha = 0.7 * (1 - this.leakFlash.progress);
        g.fillStyle(COLOR.leak, alpha).fillRect(BOARD_RECT.x + goal.col * CELL, BOARD_RECT.y + goal.row * CELL, CELL, CELL);
    }

    private drawActors() {
        this.drawGoalFlash();
        const g = this.actorGfx;
        g.clear();
        if (this.failureFlash.active) this.drawFailureBoard(g, failureCue(this.state));
        if (this.showsRanges()) this.drawRangePulses(g);
        for (const t of this.state.turrets) {
            if (t.flash <= 0) continue;
            // A turret shows its shot as a line; a splash tower shows the ring it hit.
            if (t.splash) {
                // Line from the tower to the impact and the ring both fade out over SPLASH_FLASH.
                const fade = t.flash / SPLASH_FLASH;
                const ringRadius = SPLASH_RADIUS_BY_LEVEL[(t.level ?? 1) - 1];
                g.lineStyle(8, COLOR.splashRing, 0.28 * fade).lineBetween(t.x, t.y, t.targetX, t.targetY);
                g.lineStyle(3, COLOR.splashRing, fade).lineBetween(t.x, t.y, t.targetX, t.targetY);
                g.fillStyle(COLOR.splashRing, 0.3 * fade).fillCircle(t.targetX, t.targetY, ringRadius);
                g.lineStyle(7, COLOR.splashRing, 0.25 * fade).strokeCircle(t.targetX, t.targetY, ringRadius);
                g.lineStyle(3, COLOR.splashRing, fade).strokeCircle(t.targetX, t.targetY, ringRadius);
            } else {
                // A wide cyan glow under a white core so the shot line stays bright on the dark board.
                g.lineStyle(7, COLOR.shotGlow, 0.3).lineBetween(t.x, t.y, t.targetX, t.targetY);
                g.lineStyle(2.5, COLOR.shot, 0.95).lineBetween(t.x, t.y, t.targetX, t.targetY);
            }
        }
        // The boss goes first so the smaller enemies are drawn on top of it.
        for (const e of this.state.enemies) if (e.kind === 'boss') this.drawEnemy(g, e);
        for (const e of this.state.enemies) if (e.kind !== 'boss') this.drawEnemy(g, e);
        for (const p of this.popups.items) {
            if (!p.active || p.age >= KILL_FX) continue;
            const t = p.age / KILL_FX;
            g.lineStyle(7, COLOR.killRing, 0.25 * (1 - t)).strokeCircle(p.x, p.y, ENEMY_RADIUS * (1 + t));
            g.lineStyle(3, COLOR.killRing, 1 - t).strokeCircle(p.x, p.y, ENEMY_RADIUS * (1 + t));
        }
    }

    private drawEnemy(g: GameObjects.Graphics, e: Enemy) {
        const look = ENEMY_LOOK[e.kind ?? 'normal'];
        const r = look.radius;
        const flyer = look.shape === 'diamond';
        // Wide translucent halo under the bright body; the shape (circle/diamond) and radius tell kinds apart.
        if (flyer) {
            this.traceDiamond(g, e.x, e.y, r);
            g.lineStyle(7, look.glow, 0.32).strokePath();
            this.traceDiamond(g, e.x, e.y, r);
            g.fillStyle(look.color).fillPath();
            this.traceDiamond(g, e.x, e.y, r);
            g.lineStyle(1.5, look.glow, 0.9).strokePath();
        } else {
            g.lineStyle(7, look.glow, 0.32).strokeCircle(e.x, e.y, r);
            g.fillStyle(look.color).fillCircle(e.x, e.y, r);
            g.lineStyle(1.5, look.glow, 0.9).strokeCircle(e.x, e.y, r);
        }
        // A slowed enemy keeps its kind's fill; the slow tower's effect is the light-blue rim.
        if (e.slowed) {
            g.lineStyle(SLOW_RIM_W, COLOR.slowedEnemy);
            if (flyer) {
                this.traceDiamond(g, e.x, e.y, r);
                g.strokePath();
            } else {
                g.strokeCircle(e.x, e.y, r);
            }
        }
        // The boss shows its HP bar from the moment it spawns; the others once they are hurt.
        if (e.kind === 'boss' || e.hp < e.maxHp) {
            const w = r * 2;
            const top = hpBarTop(e.y, r);
            g.fillStyle(COLOR.hpBack).fillRect(e.x - r, top, w, 4);
            g.fillStyle(COLOR.hp).fillRect(e.x - r, top, (w * e.hp) / e.maxHp, 4);
        }
    }

    private drawRangePulses(g: GameObjects.Graphics) {
        const { board, tool } = this.state;
        if (!isRangeTool(tool)) return;
        for (let row = 0; row < board.rows; row++) {
            for (let col = 0; col < board.cols; col++) {
                if (!this.rangePulse.has(indexOf(board, col, row))) continue;
                // Only the building of the selected tool gets its pulse drawn, like its range circle.
                if (getCell(board, col, row) !== tool) continue;
                const cx = cellCenterX(col);
                const cy = cellCenterY(row);
                const radius = this.rangeRadiusOf(tool, col, row);
                g.lineStyle(9, RANGE_COLOR[tool], 0.25).strokeCircle(cx, cy, radius);
                g.lineStyle(4, RANGE_COLOR[tool], 0.95).strokeCircle(cx, cy, radius);
            }
        }
    }
}
