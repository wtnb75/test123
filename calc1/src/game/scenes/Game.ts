import { Input, Scene, Scenes } from 'phaser';
import { browserStorage } from 'best-store';
import { bindPauseTriggers, createPauseOverlay } from 'pause';
import {
    type Operation,
    type TurnSlot,
    type ProgressState,
    type HistoryEntry,
    ROUND_TIME_MS,
    generateProblem,
    evaluateProgress,
    START_LEVEL,
    handleLossLevelChoice,
    nextReachedLevel,
    levelAfterClear,
    isRoundOpen,
    countUsedMoves,
    loadBest,
    saveBest,
    saveReachedLevel,
    progressStore,
    clearResult,
    type HintMove,
    canUseHint,
    takeHint,
    hintMessage,
    DEV_MAX_LEVEL,
} from '../logic';
import { C, FONT } from '../palette';
import {
    GameClock, PAUSE_DIM_ALPHA, PAUSE_LAYER_DEPTH, PAUSE_RESUME_COLOR, PAUSE_RESUME_ICON_SIZE, PAUSE_RESUME_OFFSET_Y,
    PAUSE_TITLE, PAUSE_TITLE_COLOR, PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE_SIZE, createPause,
} from '../pause';
import {
    BUTTON_HEIGHT, HEADER_TEXT_X, HEADER_TEXT_Y, LEVEL_TEXT_X, RESULT_BUTTON_HEIGHT,
    RESULT_BUTTON_WIDTH, RESULT_BUTTON_X, RESULT_BUTTON_Y, ROW_HEIGHT, rowCenterY, scoreY, statusY, TABLE_TOP,
    TIMER_TEXT_RIGHT_X, TOP_TEXT_SIZE, TOP_TEXT_Y, tableMetrics, VALUE_PAIR_GAP, valuePairScale,
    HINT_BUTTON_WIDTH, HINT_BUTTON_X, HINT_USED_TEXT_X, hintTapArea, type HintTapArea, valueFitScale,
} from '../layout';
import { resolveStage } from 'dev-stage';
import {
    CHIP_LAYOUT, GUIDE_DURATION_MS, MARKER_COLORS, RESULT_CONTINUE, RESULT_TITLE_BUTTON,
    firstMoveGuide, gameHud, guideAlpha, resultStatus, scoreLine as formatScoreLine, solutionClicks,
    timeMarkerColor, type Marker,
} from '../wordless';
import {
    createChip, drawIcon, drawResumeBadge, layoutChipRow, placeRightChip,
    type Chip, type Icon, type IconKind,
} from './icons';

/** 'leaving' is set once the player has chosen to go back to `Title`, so no later input reaches this Scene. */
type SceneMode = 'playing' | 'result' | 'leaving';

type RowButton = {
    bg: Phaser.GameObjects.Rectangle;
    txt: Phaser.GameObjects.Text;
    /** Receives taps: the background, or an invisible zone over the expanded hint tap area. */
    hit: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Zone;
    /** Optional pictogram above the label (the hint button's bulb). */
    icon?: Icon;
};

const DISABLED_TEXT = '#64748b';
const DISABLED_ICON = 0x64748b;
const HINT_ICON_SIZE = 28;
const POINTER_ICON_SIZE = 22;
const STATUS_ICON_SIZE = 26;
const STATUS_PLAY_COLOR = 0x4ade80;
const CONTINUE_PLAY_COLOR = 0xe2e8f0;
/** The guide ring and the pointer sit above the table and below the action buttons / pause veil. */
const GUIDE_RING_DEPTH = 4500;
const GUIDE_POINTER_DEPTH = 4501;

export class Game extends Scene {
    private level = 1;
    private roundLevel = 1;
    private reachedLevel = 1;
    private initialValue = 0;
    private targetValue = 0;
    private slots: TurnSlot[] = [];
    private progress: ProgressState = { currentValue: 0, won: false, wonAtTurn: null, rows: [] };
    private shortestPath: HistoryEntry[] = [];

    private mode: SceneMode = 'playing';
    private roundWon = false;
    private roundDeadline = 0;
    private timerEvent?: Phaser.Time.TimerEvent;
    private statusPop?: Phaser.Tweens.Tween;
    private swallowNextResultClick = false;
    private pause = createPause();
    private readonly clock = new GameClock();
    private pauseLayer!: Phaser.GameObjects.Container;
    /** The hint taken in this round; null while none has been taken. */
    private hintMove: HintMove | null = null;
    /** Set while the hint button can still be pressed; dimmed once it cannot. */
    private hintButton?: RowButton;

    private levelText!: Phaser.GameObjects.Text;
    private targetChip!: Chip;
    private startChip!: Chip;
    private currentChip!: Chip;
    private timerChip!: Chip;
    private statusText!: Phaser.GameObjects.Text;
    private scoreText!: Phaser.GameObjects.Text;
    private statusBulb!: Icon;
    private hintUsedIcon!: Icon;
    private statusPlay!: Icon;
    private continuePlay!: Icon;
    private guideRing?: Phaser.GameObjects.Rectangle;
    private guidePointer?: Phaser.GameObjects.Container;
    private guideStartMs = 0;
    private guideDeadlineMs = 0;
    private tableObjects: Phaser.GameObjects.GameObject[] = [];
    private actionButtons: RowButton[] = [];

    constructor() {
        super('Game');
    }

    create(data?: { level?: number }): void {
        this.cameras.main.setBackgroundColor(C.BG);
        this.pause = createPause();
        this.clock.reset(this.game.loop.time);
        this.statusPop = undefined;
        this.level = data?.level ?? START_LEVEL;
        this.reachedLevel = this.level;

        const height = this.scale.height;
        const topFont = `${TOP_TEXT_SIZE}px`;
        const chipStyle = (marker: Marker) => ({
            fontSize: TOP_TEXT_SIZE,
            color: C.TEXT,
            iconSize: CHIP_LAYOUT.iconSize,
            iconColor: MARKER_COLORS[marker],
        });
        this.levelText = this.add.text(LEVEL_TEXT_X, TOP_TEXT_Y, '', { fontFamily: FONT, fontSize: topFont, color: C.SUB });
        this.targetChip = createChip(this, 'target', chipStyle('target'));
        this.startChip = createChip(this, 'start', chipStyle('start'));
        this.currentChip = createChip(this, 'current', chipStyle('current'));
        this.timerChip = createChip(this, 'time', {
            fontSize: TOP_TEXT_SIZE, color: C.TIMER_OK, iconSize: CHIP_LAYOUT.iconSize, iconColor: MARKER_COLORS.time,
        });
        this.statusText = this.add.text(240, statusY(height), '', {
            fontFamily: FONT,
            fontSize: '22px',
            color: C.TEXT,
            align: 'center',
        }).setOrigin(0.5);
        // The score and best line on a clear result, under the status text (shown only after a clear),
        // or CONTINUE on a loss.
        this.scoreText = this.add.text(240, scoreY(height), '', {
            fontFamily: FONT,
            fontSize: '25px',
            color: C.TEXT,
            align: 'center',
        }).setOrigin(0.5);

        this.statusBulb = drawIcon(this, 'hint', 22, MARKER_COLORS.hint);
        this.statusBulb.container.setVisible(false);
        this.hintUsedIcon = drawIcon(this, 'hint', CHIP_LAYOUT.iconSize, MARKER_COLORS.hint);
        this.hintUsedIcon.container.setPosition(HINT_USED_TEXT_X, TOP_TEXT_Y + TOP_TEXT_SIZE * 0.55).setVisible(false);
        this.statusPlay = drawIcon(this, 'play', STATUS_ICON_SIZE, STATUS_PLAY_COLOR);
        this.statusPlay.container.setVisible(false);
        this.continuePlay = drawIcon(this, 'play', STATUS_ICON_SIZE, CONTINUE_PLAY_COLOR);
        this.continuePlay.container.setVisible(false);

        this.createPauseLayer();
        this.setupInputHandlers();
        this.startRound(this.level === START_LEVEL);
        this.events.on(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
    }

    /**
     * Runs before the Scene's Clock ticks, so a pause applies on its first frame (no timer tick happens
     * while paused) and a running tick sees this frame's time.
     */
    private readonly onPreUpdate = (time: number, delta: number): void => {
        const wasPaused = this.pause.isPaused;
        this.pause.frame(delta);
        const paused = this.pause.isPaused;
        this.pauseLayer.setVisible(paused);
        this.clock.tick(time, !paused);
        if (this.timerEvent) this.timerEvent.paused = paused;
        if (this.pause.pausedThisFrame) this.onPauseStart();
        if (wasPaused && !paused) this.onPauseEnd();
        if (wasPaused !== paused) this.refreshHeader();
        this.updateGuide();
    };

    /** The first-move guide pulses while playing and disappears after its duration or when the round ends. */
    private updateGuide(): void {
        if (this.guideRing === undefined) return;
        if (this.mode !== 'playing' || this.clock.nowMs >= this.guideDeadlineMs) {
            this.clearGuide();
            return;
        }
        this.setGuideAlpha(guideAlpha(this.clock.nowMs - this.guideStartMs));
    }

    /** The veil: a dark layer with the title and the resume badge, fixed to the logical screen. */
    private createPauseLayer(): void {
        const width = this.scale.width;
        const height = this.scale.height;
        this.pauseLayer = createPauseOverlay(this, {
            width,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: {
                x: width / 2,
                y: height / 2 + PAUSE_TITLE_OFFSET_Y,
                text: PAUSE_TITLE,
                style: { fontFamily: FONT, fontSize: `${PAUSE_TITLE_SIZE}px`, color: PAUSE_TITLE_COLOR, align: 'center' as const },
            },
            hint: {
                x: width / 2,
                y: height / 2 + PAUSE_RESUME_OFFSET_Y,
                text: '',
                style: { fontFamily: FONT, fontSize: '1px', color: '#aaaaaa', align: 'center' as const },
            },
        });
        const badge = drawResumeBadge(this, PAUSE_RESUME_ICON_SIZE, PAUSE_RESUME_COLOR);
        badge.setPosition(width / 2, height / 2 + PAUSE_RESUME_OFFSET_Y);
        this.pauseLayer.add(badge);
    }

    /**
     * Stops the time-based effects: the status pop is paused on its own (pausing the whole TweenManager
     * freezes its wall clock, so the pop would jump ahead by the paused time on resume) and the result
     * flash/shake is cut.
     */
    private onPauseStart(): void {
        this.statusPop?.pause();
        this.cameras.main.flashEffect.reset();
        this.cameras.main.shakeEffect.reset();
    }

    private onPauseEnd(): void {
        this.statusPop?.resume();
    }

    private startRound(showGuide = false): void {
        this.stopTimer();
        this.clearTable();
        this.clearActionButtons();
        this.clearGuide();

        this.mode = 'playing';
        this.roundWon = false;
        this.swallowNextResultClick = false;
        this.shortestPath = [];
        this.hintMove = null;
        this.roundLevel = this.level;

        const problem = generateProblem(this.level);
        this.initialValue = problem.initialValue;
        this.targetValue = problem.targetValue;
        this.slots = problem.slots;
        this.shortestPath = problem.shortestPath;

        this.progress = evaluateProgress(this.initialValue, this.targetValue, this.slots);
        this.roundDeadline = this.clock.nowMs + ROUND_TIME_MS;
        this.timerEvent = this.time.addEvent({
            delay: 50,
            callback: () => this.tickTimer(),
            loop: true,
        });

        this.createHintButton();
        this.refreshHeader();
        this.renderTable();
        this.statusText.setFontSize(22).setText('').setColor(C.TEXT);
        this.scoreText.setText('');
        this.statusBulb.container.setVisible(false);
        this.hintUsedIcon.container.setVisible(false);
        this.statusPlay.container.setVisible(false);
        this.continuePlay.container.setVisible(false);
        if (showGuide) this.startGuide();
    }

    /** Shows the first-move guide on the button of the first operation (or skip) of the shortest solution. */
    private startGuide(): void {
        const spot = firstMoveGuide(this.slots, this.shortestPath);
        if (spot === null) return;
        const metrics = tableMetrics('play');
        const x = metrics.buttonCenters[spot.optionIndex];
        if (x === undefined) return;
        const y = rowCenterY(spot.turn);
        this.guideRing = this.add.rectangle(x, y, metrics.buttonWidth + 8, BUTTON_HEIGHT + 8)
            .setFillStyle(0x000000, 0)
            .setStrokeStyle(4, C.HINT)
            .setDepth(GUIDE_RING_DEPTH);
        const pointer = drawIcon(this, 'pointer', POINTER_ICON_SIZE, C.HINT);
        pointer.container.setPosition(x, y - BUTTON_HEIGHT / 2 - 16).setDepth(GUIDE_POINTER_DEPTH);
        this.guidePointer = pointer.container;
        this.guideStartMs = this.clock.nowMs;
        this.guideDeadlineMs = this.clock.nowMs + GUIDE_DURATION_MS;
        this.setGuideAlpha(guideAlpha(0));
    }

    private setGuideAlpha(alpha: number): void {
        this.guideRing?.setAlpha(alpha);
        this.guidePointer?.setAlpha(alpha);
    }

    private clearGuide(): void {
        this.guideRing?.destroy();
        this.guidePointer?.destroy();
        this.guideRing = undefined;
        this.guidePointer = undefined;
    }

    private createHintButton(): void {
        const tap = hintTapArea(window.innerWidth, window.innerHeight, this.fitScale());
        const expanded = tap.x !== HINT_BUTTON_X || tap.y !== RESULT_BUTTON_Y
            || tap.width !== HINT_BUTTON_WIDTH || tap.height !== RESULT_BUTTON_HEIGHT;
        this.hintButton = this.createActionButton(
            HINT_BUTTON_X,
            RESULT_BUTTON_Y,
            HINT_BUTTON_WIDTH,
            RESULT_BUTTON_HEIGHT,
            '-10',
            () => this.onHint(),
            expanded ? tap : undefined,
            'hint',
        );
        this.hintButton.txt.setAlign('center');
        this.actionButtons.push(this.hintButton);
    }

    /**
     * CSS px per logical px of the canvas as Phaser actually lays it out. It differs from the window
     * ratio with safe-area padding, or when the logical height fixed at startup no longer matches a rotation.
     */
    private fitScale(): number | undefined {
        const { x, y } = this.scale.displayScale;
        if (!(x > 0) || !(y > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
        return Math.min(1 / x, 1 / y);
    }

    /** Dims the hint button once it cannot be used (already used, or too little time left). */
    private refreshHintButton(restMs: number): void {
        const used = this.hintMove !== null;
        if (!this.hintButton || canUseHint(restMs, used)) return;
        // Reset the hand cursor only after a press: an automatic dimming must not clear it over another button.
        this.hintButton.bg.setFillStyle(C.DISABLED);
        this.hintButton.hit.disableInteractive(used);
        this.hintButton.txt.setColor(DISABLED_TEXT);
        this.hintButton.icon?.setColor(DISABLED_ICON);
        this.hintButton = undefined;
    }

    private onHint(): void {
        if (this.mode !== 'playing' || this.pause.isPaused) return;
        const nowMs = this.clock.nowMs;
        const hint = takeHint({
            nowMs,
            deadlineMs: this.roundDeadline,
            used: this.hintMove !== null,
            initial: this.initialValue,
            target: this.targetValue,
            slots: this.slots,
        });
        if (!hint) return;

        this.hintMove = hint.move;
        this.roundDeadline = hint.deadlineMs;
        this.statusText.setFontSize(25).setText(hintMessage(hint.move));
        this.statusBulb.container
            .setPosition(240 - this.statusText.width / 2 - 16, statusY(this.scale.height))
            .setVisible(true);
        this.refreshHeader();
        this.renderTable();
    }

    private refreshHeader(): void {
        const shownLevel = this.mode === 'result' ? this.roundLevel : this.level;
        const restMs = Math.max(0, this.roundDeadline - this.clock.nowMs);
        const hud = gameHud({
            level: shownLevel,
            target: this.targetValue,
            initial: this.initialValue,
            current: this.progress.currentValue,
            restMs,
        });
        this.levelText.setText(hud.level);
        this.targetChip.text.setText(hud.chips[0].text);
        this.startChip.text.setText(hud.chips[1].text);
        this.currentChip.text.setText(hud.chips[2].text);
        layoutChipRow([this.targetChip, this.startChip, this.currentChip], HEADER_TEXT_X, HEADER_TEXT_Y, TOP_TEXT_SIZE);
        this.timerChip.text.setText(hud.time.text).setColor(hud.warn ? C.TIMER_WARN : C.TIMER_OK);
        this.timerChip.icon.setColor(timeMarkerColor(hud.warn));
        placeRightChip(this.timerChip, TIMER_TEXT_RIGHT_X, TOP_TEXT_Y, TOP_TEXT_SIZE, { maxWidth: 140 });

        if (import.meta.env.DEV) {
            // QA only: the time left in the round (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Game', mode: this.mode, level: this.level, stage: this.level, restMs, paused: this.pause.isPaused,
                guideVisible: this.guideRing !== undefined,
                // Read-only: the buttons of the shortest solution, so a QA scenario can reach the clear result.
                solution: solutionClicks(this.slots, this.shortestPath),
                gotoStage: (n: unknown) => {
                    const level = resolveStage(n, DEV_MAX_LEVEL);
                    if (level !== null) this.scene.restart({ level });
                },
            };
        }
        this.refreshHintButton(restMs);
    }

    private tickTimer(): void {
        if (this.mode !== 'playing' || this.pause.isPaused) return;
        this.refreshHeader();

        if (!isRoundOpen(this.clock.nowMs, this.roundDeadline)) {
            this.finalizeRound(false);
        }
    }

    private onSelect(turnIndex: number, selected: Operation | null): void {
        if (this.mode !== 'playing' || this.pause.isPaused) return;
        if (!isRoundOpen(this.clock.nowMs, this.roundDeadline)) return;
        this.clearGuide();

        this.slots[turnIndex].selected = selected;
        this.progress = evaluateProgress(this.initialValue, this.targetValue, this.slots);
        this.refreshHeader();
        this.renderTable();

        if (this.progress.won) {
            this.finalizeRound(true);
        }
    }

    private finalizeRound(triggeredByPointer: boolean): void {
        if (this.mode !== 'playing') return;
        this.stopTimer();
        this.clearGuide();
        this.swallowNextResultClick = triggeredByPointer;

        this.progress = evaluateProgress(this.initialValue, this.targetValue, this.slots);
        this.roundWon = this.progress.won;
        this.statusText.setFontSize(22);
        this.statusBulb.container.setVisible(false);
        this.hintUsedIcon.container.setVisible(this.hintMove !== null);

        if (this.roundWon) {
            this.level = levelAfterClear(this.level);
            this.reachedLevel = nextReachedLevel(this.reachedLevel, this.level);
            saveReachedLevel(progressStore, this.roundLevel);
            this.statusText.setText(resultStatus(true)).setColor(C.WIN);
            this.scoreText.setText(this.clearScoreLine());
            this.statusPlay.container
                .setPosition(240 + this.statusText.width / 2 + 18, statusY(this.scale.height))
                .setVisible(true);
            this.continuePlay.container.setVisible(false);
        } else {
            this.statusText.setText(resultStatus(false)).setColor(C.LOSE);
            this.scoreText.setText(RESULT_CONTINUE);
            this.continuePlay.container
                .setPosition(240 - this.scoreText.width / 2 - 18, scoreY(this.scale.height))
                .setVisible(true);
            this.statusPlay.container.setVisible(false);
        }

        this.mode = 'result';
        this.clearActionButtons();
        this.renderTable();
        this.actionButtons.push(
            this.createActionButton(
                RESULT_BUTTON_X,
                RESULT_BUTTON_Y,
                RESULT_BUTTON_WIDTH,
                RESULT_BUTTON_HEIGHT,
                RESULT_TITLE_BUTTON,
                () => this.goToTitleFromResult(),
            ),
        );
        this.playResultEffect(this.roundWon);
        this.refreshHeader();
    }

    /** Score of this clear and the best, computed at the moment of the win (docs/spec.md: スコア条件). */
    private clearScoreLine(): string {
        const usedMoves = countUsedMoves(this.slots, this.progress.wonAtTurn ?? this.slots.length);
        const storage = browserStorage();
        const { score, shownBest } = clearResult({
            remainingMs: this.roundDeadline - this.clock.nowMs,
            maxMoves: this.slots.length,
            usedMoves,
            clearedLevel: this.roundLevel,
            stored: loadBest(storage),
            save: (best) => saveBest(best, storage),
        });
        return formatScoreLine(score, shownBest);
    }

    private playResultEffect(won: boolean): void {
        const rgb = won ? { r: 34, g: 197, b: 94 } : { r: 239, g: 68, b: 68 };
        this.cameras.main.flash(220, rgb.r, rgb.g, rgb.b, false);
        this.cameras.main.shake(won ? 140 : 220, won ? 0.0025 : 0.0055, false);

        this.statusPop = this.tweens.add({
            targets: this.statusText,
            scaleX: { from: 1, to: 1.08 },
            scaleY: { from: 1, to: 1.08 },
            duration: 140,
            yoyo: true,
            repeat: 2,
            onComplete: () => {
                this.statusPop = undefined;
            },
        });
    }

    private createActionButton(
        x: number,
        y: number,
        w: number,
        h: number,
        label: string,
        onClick: () => void,
        tap?: HintTapArea,
        icon?: IconKind,
    ): RowButton {
        const bg = this.add.rectangle(x, y, w, h, C.BTN).setDepth(5000);
        const txt = this.add.text(x, icon === undefined ? y : y + 17, label, {
            fontFamily: FONT,
            fontSize: icon === undefined ? '22px' : '21px',
            color: '#f8fafc',
        }).setOrigin(0.5).setDepth(5001);
        const iconObject = icon === undefined ? undefined : drawIcon(this, icon, HINT_ICON_SIZE, MARKER_COLORS.hint);
        iconObject?.container.setPosition(x, y - 14).setDepth(5001);
        const hit: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Zone = tap
            ? this.add.zone(tap.x, tap.y, tap.width, tap.height).setDepth(4999)
            : bg;
        hit.setInteractive({ useHandCursor: true }).on('pointerdown', (_p: Phaser.Input.Pointer, _lx: number, _ly: number, e: Phaser.Types.Input.EventData) => {
            e.stopPropagation();
            if (!this.pause.acceptPointerDown()) return;
            onClick();
        });
        return iconObject === undefined ? { bg, txt, hit } : { bg, txt, hit, icon: iconObject };
    }

    private renderTable(): void {
        this.clearTable();
        // Portrait layout: keep each row single-line for readability.
        const showShortest = this.mode === 'result';
        const metrics = tableMetrics(showShortest ? 'result' : 'play');
        const btnCenters = metrics.buttonCenters;
        const btnW = metrics.buttonWidth;
        const btnH = BUTTON_HEIGHT;
        const historyX = metrics.valueX;

        const panelH = this.slots.length * ROW_HEIGHT;
        this.tableObjects.push(this.add.rectangle(240, TABLE_TOP + panelH / 2, 476, panelH, C.PANEL));

        this.slots.forEach((slot, i) => {
            const y = rowCenterY(i);
            const bgColor = i % 2 === 0 ? C.PANEL_ALT : C.PANEL;
            this.tableObjects.push(this.add.rectangle(240, y, 472, ROW_HEIGHT - 2, bgColor));

            const rowProgress = this.progress.rows[i];
            const interactive = this.mode === 'playing' && !rowProgress.isAutoSkip;
            const optionsWithSkip: Array<Operation | null> = [...slot.options, null];
            const shortestEntry = showShortest ? (this.shortestPath[i] ?? null) : null;
            const shortestValue = shortestEntry ? String(shortestEntry.resultValue) : '—';

            optionsWithSkip.forEach((op, idx) => {
                const x = btnCenters[idx];
                const selected = slot.selected?.label === op?.label || (slot.selected === null && op === null);
                const isShortestPick = showShortest && shortestEntry !== null
                    && ((shortestEntry.operation === null && op === null)
                        || shortestEntry.operation?.label === op?.label);
                const baseColor = op === null ? C.SKIP : C.UNSELECTED;
                let fill: number = selected ? C.SELECTED : baseColor;
                if (isShortestPick) {
                    fill = C.SHORTEST;
                }
                if (rowProgress.isAutoSkip && this.mode === 'playing') {
                    fill = C.DISABLED;
                }

                const bg = this.add.rectangle(x, y, btnW, btnH, fill);
                this.tableObjects.push(bg);
                const isHint = this.hintMove?.turnIndex === i && this.hintMove.operation?.label === op?.label;
                if (this.mode === 'playing' && isHint) {
                    bg.setStrokeStyle(4, C.HINT);
                }

                const txt = this.add.text(x, y, op?.label ?? '-', {
                    fontFamily: FONT,
                    fontSize: '25px',
                    color: (rowProgress.isAutoSkip && this.mode === 'playing') ? DISABLED_TEXT : '#f8fafc',
                }).setOrigin(0.5);
                this.tableObjects.push(txt);

                if (interactive) {
                    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
                        if (!this.pause.acceptPointerDown()) return;
                        this.onSelect(i, op);
                    });
                }
            });

            const historyText = this.add.text(historyX, y, `${rowProgress.value}`, {
                fontFamily: FONT,
                fontSize: '28px',
                color: C.TEXT,
            }).setOrigin(0, 0.5);
            this.tableObjects.push(historyText);
            if (showShortest) {
                const shortestText = this.add.text(0, y, `${shortestValue}`, {
                    fontFamily: FONT,
                    fontSize: '30px',
                    color: '#16a34a',
                }).setOrigin(0, 0.5);
                // Shrink both values by the same factor only when the pair is wider than the column.
                const scale = valuePairScale(historyText.width, shortestText.width);
                historyText.setScale(scale);
                shortestText.setScale(scale).setX(historyX + historyText.width * scale + VALUE_PAIR_GAP);
                this.tableObjects.push(shortestText);
            } else {
                // A single large value (e.g. a six-digit square) must stay inside the row (docs/spec.md: 盤面の幾何).
                historyText.setScale(valueFitScale(historyText.width, metrics.valueRight - historyX));
            }
        });
    }

    private clearTable(): void {
        this.tableObjects.forEach((obj) => obj.destroy());
        this.tableObjects = [];
    }

    private clearActionButtons(): void {
        this.actionButtons.forEach((btn) => {
            btn.bg.destroy();
            btn.txt.destroy();
            btn.icon?.container.destroy();
            if (btn.hit !== btn.bg) btn.hit.destroy();
        });
        this.actionButtons = [];
        this.hintButton = undefined;
    }

    private stopTimer(): void {
        this.timerEvent?.remove();
        this.timerEvent = undefined;
    }

    /** Back to `Title` from a result screen. A loss restarts from Lv.1. */
    private goToTitleFromResult(): void {
        if (this.mode !== 'result') return;
        if (!this.roundWon) {
            this.level = handleLossLevelChoice(this.level, 'restart');
        }
        this.mode = 'leaving';
        this.stopTimer();
        this.scene.start('Title');
    }

    /** Input listeners are registered once here and released on shutdown (AGENTS.md 4.2). */
    private setupInputHandlers(): void {
        const keyboard = this.input.keyboard;
        this.input.on('pointerdown', this.onResultPointerDown);
        keyboard?.on('keydown', this.onGameKeyDown);
        this.events.once('shutdown', () => {
            this.events.off(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
            this.input.off('pointerdown', this.onResultPointerDown);
            keyboard?.off('keydown', this.onGameKeyDown);
            // The shapes were destroyed with the Scene; forget them so the next start does not touch them.
            this.tableObjects = [];
            this.actionButtons = [];
            this.hintButton = undefined;
            this.timerEvent = undefined;
            this.statusPop = undefined;
            this.clearGuide();
        });
        bindPauseTriggers(this, this.pause);
    }

    /** A key starts or resumes only through the pause check; `T` returns to Title from a result screen. */
    private readonly onGameKeyDown = (event: KeyboardEvent): void => {
        if (!this.pause.acceptKeyDown(event.keyCode, event.repeat)) return;
        if (event.keyCode === Input.Keyboard.KeyCodes.T) this.goToTitleFromResult();
    };

    private readonly onResultPointerDown = (): void => {
        if (!this.pause.acceptPointerDown()) return;
        if (this.mode !== 'result') return;
        if (this.swallowNextResultClick) {
            this.swallowNextResultClick = false;
            return;
        }

        if (this.roundWon) {
            this.startRound();
            return;
        }

        this.level = handleLossLevelChoice(this.reachedLevel, 'continue');
        this.startRound();
    };
}
