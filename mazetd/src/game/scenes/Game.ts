import { bindPauseTriggers, createPauseOverlay, type PauseState } from 'pause';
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
    HUD_MESSAGE_FONT,
    HUD_MESSAGE_Y,
    HUD_PREVIEW_FONT,
    HUD_PREVIEW_FONT_MIN,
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
import { getCell, getTerrain, getTowerLevel, indexOf, isGoal, isStart } from '../logic/board';
import { CellTimers, Countdown, PopupPool } from '../logic/effects';
import { showsFlightLine, visibleRoute } from '../logic/flight';
import {
    BOARD_RECT,
    BUTTONS,
    type ButtonId,
    buttonAt,
    cellCenterX,
    cellCenterY,
    fittedFontSize,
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
    type GameState,
    isTowerKind,
    messageText,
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
import type { BuildingKind } from '../logic/looks';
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

type AnyButtonId = ButtonId | TowerButtonId;
const BUTTON_IDS = Object.keys(BUTTONS) as ButtonId[];
const ALL_BUTTON_IDS: readonly AnyButtonId[] = [...BUTTON_IDS, ...TOWER_BUTTON_ORDER];
// Tool buttons: the name on the first line, the cost (or the refund rate for sell) on the second.
const BUTTON_LABELS: Readonly<Record<ButtonId, string>> = {
    wall: `壁\n${WALL_COST}`,
    turret: `砲台\n${TURRET_COST}`,
    slow: `減速塔\n${SLOW_TOWER_COST}`,
    splash: `範囲砲\n${SPLASH_TOWER_COST}`,
    sell: `売却\n${Math.round(SELL_RATE * 100)}%`,
    start: '開始',
    speed: '倍速 ×1'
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
    private hudWave!: GameObjects.Text;
    private hudLives!: GameObjects.Text;
    private hudCoins!: GameObjects.Text;
    private messageText!: GameObjects.Text;
    private previewHud!: GameObjects.Text;
    private shownPreview = '';
    private bannerText!: GameObjects.Text;
    private buttonTexts!: Record<ButtonId, GameObjects.Text>;
    private towerButtonTexts!: Record<TowerButtonId, GameObjects.Text>;
    private popupTexts!: GameObjects.Text[];

    private invalidCell = { col: 0, row: 0 };
    private invalidFlash!: Countdown;
    private leakFlash!: Countdown;
    private lifeFlash!: Countdown;
    private banner!: Countdown;
    private buttonFlash!: Record<AnyButtonId, Countdown>;
    private rangePulse!: CellTimers;
    private popups!: PopupPool;
    private guard!: RotateGuard;
    /** Auto-pause during a wave (docs/spec/pause.md), and its veil. */
    private pause!: PauseState;
    private pauseLayer!: GameObjects.Container;
    private ending = false;
    private inputBlocked = false;
    private actorsWereAnimated = false;
    private buttonsWereFlashing = false;
    private lifeWasAlert = false;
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
            this.buttonTexts[id] = this.add
                .text(r.x + r.w / 2, r.y + r.h / 2, BUTTON_LABELS[id], { fontFamily: FONT, fontSize: id === 'speed' ? 26 : 20, color: '#ffffff', align: 'center' })
                .setOrigin(0.5);
        }
        this.towerButtonTexts = {} as Record<TowerButtonId, GameObjects.Text>;
        for (const id of TOWER_BUTTON_ORDER) {
            const r = TOWER_BUTTONS[id];
            this.towerButtonTexts[id] = this.add
                .text(r.x + r.w / 2, r.y + r.h / 2, '', { fontFamily: FONT, fontSize: 20, color: '#ffffff', align: 'center' })
                .setOrigin(0.5)
                .setVisible(false);
        }
        this.createEffectTexts();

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
            hint: text(CANVAS_H / 2 + 30, 'タップで再開', 26)
        });

        this.redrawStatic();

        // Dev-only QA hook (not in the production bundle): read the state and jump to a later wave to reach the boss waves.
        if (import.meta.env.DEV) {
            const state = this.state;
            const preview = this.previewHud;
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
                    return { text: preview.text, width: preview.width, fontSize: preview.style.fontSize };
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
        this.invalidFlash = new Countdown(INVALID_FLASH);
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
        this.shownLives = -1;
        this.shownCoins = -1;
        this.shownPreview = '';
    }

    private createHud() {
        const style = { fontFamily: FONT, fontSize: HUD_STATUS_FONT, color: '#ffffff' };
        const y = HUD_STATUS_Y;
        this.hudWave = this.add.text(CANVAS_W * 0.18, y, '', style).setOrigin(0.5);
        this.hudLives = this.add.text(CANVAS_W * 0.5, y, '', style).setOrigin(0.5);
        this.hudCoins = this.add.text(CANVAS_W * 0.82, y, '', style).setOrigin(0.5);
        this.messageText = this.add
            .text(CANVAS_W / 2, HUD_MESSAGE_Y, '', { fontFamily: FONT, fontSize: HUD_MESSAGE_FONT, color: '#ffe082' })
            .setOrigin(0.5);
        // Calm blue-grey, apart from the yellow message and the red life alert.
        this.previewHud = this.add
            .text(CANVAS_W / 2, HUD_PREVIEW_Y, '', { fontFamily: FONT, fontSize: HUD_PREVIEW_FONT, color: PREVIEW_COLOR })
            .setOrigin(0.5);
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
        this.drawEffectsIfNeeded();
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
        this.invalidFlash.tick(dt);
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
            this.invalidFlash.active ||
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

        this.updateBanner();
        this.updatePopupTexts();
    }

    private onPointerDown(pointer: Input.Pointer) {
        if (this.guard.active) return;
        // The resume tap does nothing else.
        if (!this.pause.acceptPointerDown()) return;
        if (this.ending || this.inputBlocked) return;
        const button = buttonAt(pointer.x, pointer.y, this.state.selected !== null);
        if (button === 'start') {
            if (!startWave(this.state)) return;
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
            this.invalidCell = cell;
            this.invalidFlash.start();
        } else if (result === 'placed' && isRangeTool(this.state.tool)) {
            this.rangePulse.start(index);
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
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Result', data));
        this.cameras.main.fadeOut(FADE_TIME * 1000, 0, 0, 0);
    }

    private showBanner(clearedWave: number) {
        this.bannerText.setText(`ウェーブ ${clearedWave} クリア！ +${WAVE_BONUS}`);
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
        this.hudWave.setText(`ウェーブ ${s.wave}/${WAVE_MAX}`);
        this.hudLives.setText(`ライフ ${s.lives}`);
        this.hudCoins.setText(`コイン ${s.coins}`);
        this.messageText.setText(messageText(s));
        this.refreshPreview();
    }

    /** The next-wave line shows only while building; it is empty in the wave and ending phases. */
    private refreshPreview() {
        const text = previewForPhase(this.state.phase, this.state.wave);
        if (text === this.shownPreview) return;
        this.shownPreview = text;
        // Measure at the full size, then shrink (down to the on-screen floor) only if it does not fit the width.
        this.previewHud.setFontSize(HUD_PREVIEW_FONT).setText(text);
        const size = fittedFontSize(this.previewHud.width, HUD_PREVIEW_FONT, HUD_PREVIEW_FONT_MIN, CANVAS_W);
        if (size !== HUD_PREVIEW_FONT) this.previewHud.setFontSize(size);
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

    /** Neon building: a dark tile with a glowing glyph whose shape says the kind (square/circle/hexagon/diamond). */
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
        if (look.shape === 'square') {
            g.fillStyle(look.color, 0.24).fillRoundedRect(x + 15, y + 15, CELL - 30, CELL - 30, 3);
            g.lineStyle(GLOW_W, look.color, 0.22).strokeRoundedRect(x + 12, y + 12, CELL - 24, CELL - 24, 4);
            g.lineStyle(2.5, look.color).strokeRoundedRect(x + 12, y + 12, CELL - 24, CELL - 24, 4);
        } else if (look.shape === 'circle') {
            g.fillStyle(look.color, 0.18).fillCircle(cx, cy, 19);
            g.lineStyle(GLOW_W, look.glow, 0.65).strokeCircle(cx, cy, 16);
            g.lineStyle(2.5, look.color).strokeCircle(cx, cy, 16);
            g.fillStyle(look.color).fillCircle(cx, cy, 9);
            g.lineStyle(2, look.color).lineBetween(cx, cy - 13, cx, cy - 20);
            g.lineBetween(cx + 13, cy, cx + 20, cy);
            g.lineBetween(cx, cy + 13, cx, cy + 20);
            g.lineBetween(cx - 13, cy, cx - 20, cy);
        } else if (look.shape === 'hexagon') {
            this.traceRegularPolygon(g, cx, cy, 17, 6);
            g.lineStyle(GLOW_W, look.glow, 0.7).strokePath();
            g.lineStyle(2.5, look.color).strokePath();
            this.traceRegularPolygon(g, cx, cy, 11, 6);
            g.lineStyle(1.5, look.color, 0.7).strokePath();
            g.fillStyle(look.color).fillCircle(cx, cy, 4.5);
        } else {
            this.traceDiamond(g, cx, cy, 19);
            g.fillStyle(look.color, 0.2).fillPath();
            this.traceDiamond(g, cx, cy, 19);
            g.lineStyle(GLOW_W, look.glow, 0.7).strokePath();
            g.lineStyle(2.5, look.color).strokePath();
            this.traceDiamond(g, cx, cy, 9);
            g.fillStyle(look.color).fillPath();
        }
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
            this.buttonTexts[id].setVisible(true).setAlpha(disabled ? 0.4 : 1);
            if (id === 'speed') this.buttonTexts[id].setText(`倍速 ×${s.speed}`);
        }
        if (!tower) {
            for (const id of TOWER_BUTTON_ORDER) this.towerButtonTexts[id].setVisible(false);
            return;
        }
        for (const id of TOWER_BUTTON_ORDER) {
            const r = TOWER_BUTTONS[id];
            let label = 'とじる';
            let disabled = false;
            if (id === 'upgrade') {
                const cost = upgradeCost(tower.kind, tower.level);
                disabled = cost === null;
                label =
                    cost === null
                        ? `強化\nLv.${tower.level} MAX`
                        : `強化 ${cost}\nLv.${tower.level} → Lv.${tower.level + 1}`;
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

    /** Rounded button with a neon outline; only the look changes, the rect stays as laid out in logic/layout. */
    private drawButton(g: GameObjects.Graphics, r: { x: number; y: number; w: number; h: number }, fill: number, border: number, borderWidth: number) {
        g.fillStyle(fill).fillRoundedRect(r.x, r.y, r.w, r.h, 10);
        g.lineStyle(borderWidth, border).strokeRoundedRect(r.x, r.y, r.w, r.h, 10);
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
        if (this.invalidFlash.active) {
            const { col, row } = this.invalidCell;
            g.fillStyle(COLOR.invalid, 0.6).fillRect(BOARD_RECT.x + col * CELL, BOARD_RECT.y + row * CELL, CELL, CELL);
        }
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
