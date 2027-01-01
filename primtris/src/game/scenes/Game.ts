import { onKeyDown } from 'input';
import { Input, Scenes, Scene, type GameObjects } from 'phaser';
import { bindPauseTriggers, createPauseOverlay } from 'pause';

import {
    BOX_ORDER,
    advanceQueue,
    boxCapacityFor,
    createDistributionState,
    createEmptyBoxes,
    createQueue,
    getBoxOrder,
    resolvePlacement,
    resolveTimeout,
    stackDigits,
    type BoxKey,
    type PlacementResult,
    type DistributionState,
    type Difficulty,
    type QueueState
} from '../logic/primtris';
import {
    LOG_FONT_PX,
    LOG_LIMIT,
    LOG_LINE_SPACING,
    NEXT_FONT_PX,
    countFittingItems,
    logBottomLimit,
    logTop
} from '../logic/logLayout';
import { playGuideKind, playGuideShapes } from '../logic/guide';
import { applyDrop, comboLabel, createScoreTally, totalScore, type ScoreTally } from '../logic/scoring';
import {
    HOLD_FONT_PX,
    createHoldState,
    holdButtonLabel,
    holdButtonRect,
    recordHoldPlacement,
    useHold,
    type HoldState
} from '../logic/hold';
import { remainingSeconds, stepWait, waitMs } from '../logic/timer';
import {
    createGrabState,
    createPause,
    grabDown,
    grabHoldsWait,
    grabUp,
    isGrabbing,
    keyAction,
    PAUSE_DIM_ALPHA,
    PAUSE_HINT,
    PAUSE_HINT_COLOR,
    PAUSE_HINT_OFFSET_Y,
    PAUSE_HINT_SIZE,
    PAUSE_LAYER_DEPTH,
    PAUSE_TITLE,
    PAUSE_TITLE_COLOR,
    PAUSE_TITLE_OFFSET_Y,
    PAUSE_TITLE_SIZE,
    pauseGrab,
    acceptPointerDown,
    type GameAction,
    type GrabState
} from '../logic/pause';
import { ENTRY_FALL_SPEED, READY_Y } from '../logic/screen';
import { BoxesView, type BoxesViewStyle } from './boxesView';
import { drawGuideShapes } from './guideView';

const DEFAULT_DIFFICULTY: Difficulty = {
    digitCount: 2,
    boxCapacity: boxCapacityFor(2)
};

const ENTRY_START_Y = -120;
const BOX_REGION_HEIGHT = 180;
const GAME_BOX_STYLE: Omit<BoxesViewStyle, 'top'> = {
    height: BOX_REGION_HEIGHT,
    labelOffset: 18,
    labelFont: 22,
    digitsOffset: 62,
    digitsFont: 20,
    digitsLineSpacing: 2,
    capacityOffset: BOX_REGION_HEIGHT - 34,
    capacityFont: 18
};
const FACTOR_POPUP_DURATION_MS = 2000;
const NORMAL_DROP_COMMIT_MS = 140;
const GAME_OVER_DROP_COMMIT_MS = 520;
const GAME_OVER_SLOW_MOTION_SCALE = 0.35;
const GAME_OVER_SLOW_MOTION_DELAY_MS = 560;
const WAIT_BAR_WIDTH = 200;
const WAIT_BAR_HEIGHT = 12;
const WAIT_BAR_TOP = 108;
/** COMBO label: right margin (x = width - 24 = 516, docs/spec.md `comboRight`), top in logical px, and its size (`comboFontPx`). */
const COMBO_MARGIN_RIGHT = 24;
const COMBO_TOP = 24;
const COMBO_FONT_PX = 26;
/** HOLD button fills and text colours (enabled = a charge is stored, docs/spec.md "hold"). */
const HOLD_ENABLED_FILL = 0xffd166;
const HOLD_ENABLED_TEXT = '#14213d';
const HOLD_DISABLED_FILL = 0x3a4a6b;
const HOLD_DISABLED_TEXT = '#d7e3fc';

interface GameInitData {
    digitCount?: number;
}

export class Game extends Scene
{
    private boxes = createEmptyBoxes();
    private boxesView!: BoxesView;
    private currentValueText!: GameObjects.Text;
    private currentX = 0;
    private currentY = 0;
    private currentValueTopText!: GameObjects.Text;
    private dropZoneTop = 0;
    private grab: GrabState = createGrabState();
    private difficulty: Difficulty = { ...DEFAULT_DIFFICULTY };
    private distributionState: DistributionState = createDistributionState();
    private isEntering = true;
    private isGameOver = false;
    private isResolving = false;
    private keyboardStep = 0;
    private logLines: string[] = [];
    private logText!: GameObjects.Text;
    /** Hidden text with the log's style, used to measure one item's rendered height. */
    private logMeasure!: GameObjects.Text;
    private logTop = 0;
    private logBottomLimit = 0;
    private nextText!: GameObjects.Text;
    private queue!: QueueState;
    private tally: ScoreTally = createScoreTally();
    private comboText!: GameObjects.Text;
    private scoreText!: GameObjects.Text;
    private activeBoxes: BoxKey[] = [...BOX_ORDER];
    /** Numbers dropped so far (manual, time-out and game-over drops alike); sets the next wait. */
    private placed = 0;
    /** Milliseconds left before the READY number falls on its own. */
    private waitLeftMs = 0;
    private waitText!: GameObjects.Text;
    /** The tenth of a second the wait text was last built for (-1: none shown). */
    private lastWaitTenths = -1;
    /** The bar's filled width in pixels last drawn (-1: none shown). */
    private lastWaitBarWidth = -1;
    /** The length of the current wait in ms: the bar's full length. */
    private waitTotalMs = 0;
    private waitBar!: GameObjects.Graphics;
    /** The hold skill's charges (docs/spec.md "hold"). */
    private hold: HoldState = createHoldState();
    /** The first-operation guide of the run (docs/spec.md "first-operation guide"). */
    private guideGfx!: GameObjects.Graphics;
    private guideClock = 0;
    private guideMoved = false;
    private guideDone = false;
    private holdButton!: GameObjects.Rectangle;
    private holdLabel!: GameObjects.Text;
    /** The HOLD label last drawn ('' before the first draw). */
    private holdLabelText = '';
    /** Shared auto-pause state, recreated on every play (docs/spec/pause.md). */
    private pause = createPause();
    /** Veil and texts shown over everything while auto-paused. */
    private pauseLayer!: GameObjects.Container;
    /** Whether the pause's freeze was applied to timers and tweens (compared on every frame). */
    private pauseApplied = false;
    /** Seconds to advance the game by this frame, set in `onPreUpdate` (0 while paused). */
    private frameDt = 0;

    constructor ()
    {
        super('Game');
    }

    init (data?: GameInitData)
    {
        const nextDigitCount = data?.digitCount ?? DEFAULT_DIFFICULTY.digitCount;
        this.difficulty = {
            digitCount: nextDigitCount,
            boxCapacity: boxCapacityFor(nextDigitCount)
        };
        this.activeBoxes = getBoxOrder(nextDigitCount);
    }

    create ()
    {
        const { width, height } = this.cameras.main;

        if (import.meta.env.DEV) {
            // QA only (read-only state): which Scene is running, with how many digits, the READY number and the score tally.
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Game',
                digitCount: this.difficulty.digitCount,
                boxes: [...this.activeBoxes],
                read: () => ({
                    number: this.queue.current,
                    x: this.currentX,
                    ready: !this.isEntering && !this.isResolving && !this.isGameOver,
                    next: [...this.queue.next],
                    hold: { ...this.hold },
                    waitLeftMs: this.waitLeftMs,
                    waitTotalMs: this.waitTotalMs,
                    tally: { ...this.tally },
                    paused: this.pause.isPaused,
                    guide: playGuideKind(this.guideDone, this.guideMoved)
                })
            };
        }

        this.cameras.main.setBackgroundColor('#1b263b');
        this.resetRuntimeState(width, height);
        this.queue = createQueue(this.difficulty, Math.random, this.distributionState);

        this.buildStaticUi(width, height);
        this.guideGfx = this.add.graphics().setDepth(15);
        this.buildInputHandlers(width);
        bindPauseTriggers(this, this.pause);
        this.events.on(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
        this.events.once('shutdown', () => {
            this.events.off(Scenes.Events.PRE_UPDATE, this.onPreUpdate);
        });
        this.syncCurrentValueDisplay();
        this.refreshUi();
    }

    /**
     * Runs before the Scene's Clock and Tween updates, so a pause applies on its first frame (no timer or
     * tween ticks while paused) and a resumed frame advances everything normally.
     */
    private onPreUpdate = (_time: number, delta: number) => {
        this.frameDt = this.pause.frame(delta);
        this.syncPause();
    };

    /** Shows the veil while paused and freezes timers and tweens with the game (docs/spec/pause.md). */
    private syncPause ()
    {
        const paused = this.pause.isPaused;

        this.pauseLayer.setVisible(paused);

        if (this.pause.pausedThisFrame) {
            this.grab = pauseGrab(this.grab);
        }

        if (paused === this.pauseApplied) {
            return;
        }

        this.pauseApplied = paused;
        this.time.paused = paused;
        for (const tween of this.tweens.getTweens()) {
            if (paused) {
                tween.pause();
            } else {
                tween.resume();
            }
        }

        if (paused) {
            // Cut a running game-over flash so the veil sits on a still frame.
            this.cameras.main.flashEffect.reset();
        }
    }

    private resetRuntimeState (width: number, height: number)
    {
        this.boxes = createEmptyBoxes();
        this.tally = createScoreTally();
        this.keyboardStep = width / this.activeBoxes.length;
        this.dropZoneTop = height - BOX_REGION_HEIGHT - 72;
        this.currentX = this.getColumnCenter(this.getDefaultColumnIndex());
        this.currentY = ENTRY_START_Y;
        this.grab = createGrabState();
        this.isEntering = true;
        this.isGameOver = false;
        this.isResolving = false;
        this.logLines = [];
        this.placed = 0;
        this.waitLeftMs = 0;
        this.waitTotalMs = 0;
        this.lastWaitTenths = -1;
        this.lastWaitBarWidth = -1;
        this.distributionState = createDistributionState();
        this.hold = createHoldState();
        this.holdLabelText = '';
        this.guideClock = 0;
        this.guideMoved = false;
        this.guideDone = false;
        this.pause = createPause();
        this.pauseApplied = false;
        this.frameDt = 0;
        this.time.paused = false;
        this.time.timeScale = 1;
        this.tweens.timeScale = 1;
    }

    update (_time: number, _delta: number)
    {
        if (this.pause.isPaused) {
            return; // time stands still; the last frame stays on screen
        }

        if (this.isGameOver) {
            return;
        }

        const deltaMs = this.frameDt * 1000;
        this.guideClock += deltaMs;

        if (this.isEntering) {
            this.currentY += ENTRY_FALL_SPEED * (deltaMs / 1000);

            if (this.currentY >= READY_Y) {
                this.currentY = READY_Y;
                this.isEntering = false;
                this.waitLeftMs = waitMs(this.placed);
                this.waitTotalMs = this.waitLeftMs;
            }
        } else if (!this.isResolving && this.waitLeftMs > 0 && !grabHoldsWait(this.grab)) {
            // the wait runs only while the number is at READY; holding it does not stop the wait. The frame it arrives in does not count.
            this.waitLeftMs = stepWait(this.waitLeftMs, deltaMs);

            if (this.waitLeftMs === 0) {
                this.confirmDrop(true);
            }
        }

        if (!this.isResolving) {
            this.currentValueText.setPosition(this.currentX, this.currentY);
        }

        this.refreshWaitText();
        this.updateHighlightedBox();
        this.drawGuide();
    }

    /** Draws the first-operation guide: move arrows until the player first moves, then a drop arrow until the first drop. */
    private drawGuide ()
    {
        const kind = playGuideKind(this.guideDone, this.guideMoved);
        if (kind === 'none' || this.isEntering) {
            // While the number is still entering, the guide stays hidden (it would cross the HUD at the top).
            this.guideGfx.clear();
            return;
        }

        const tileHeight = this.currentValueText.displayHeight || 0;
        const geometry = {
            centerX: this.currentX,
            centerY: this.currentY + Math.min(40, tileHeight / 2),
            bottomY: this.currentY + tileHeight,
            width: this.cameras.main.width
        };
        drawGuideShapes(this.guideGfx, playGuideShapes(kind, this.guideClock, geometry));
    }

    private buildStaticUi (width: number, height: number)
    {
        this.scoreText = this.add.text(24, 24, 'SCORE 0', {
            color: '#f1faee',
            fontFamily: 'sans-serif',
            fontSize: '28px',
            fontStyle: 'bold'
        });

        this.comboText = this.add.text(width - COMBO_MARGIN_RIGHT, COMBO_TOP, '', {
            color: '#ffd166',
            fontFamily: 'sans-serif',
            fontSize: `${COMBO_FONT_PX}px`,
            fontStyle: 'bold'
        }).setOrigin(1, 0);

        this.currentValueTopText = this.add.text(24, 72, 'CURRENT: 00', {
            color: '#ffd166',
            fontFamily: 'sans-serif',
            fontSize: '26px',
            fontStyle: 'bold'
        });

        this.nextText = this.add.text(24, 116, 'NEXT: -- --', {
            color: '#d7e3fc',
            fontFamily: 'sans-serif',
            fontSize: `${NEXT_FONT_PX}px`
        });

        this.currentValueText = this.add.text(width / 2, this.currentY, '', {
            align: 'center',
            color: '#f8f4e3',
            fontFamily: 'sans-serif',
            fontSize: '54px',
            fontStyle: 'bold',
            lineSpacing: 8
        }).setOrigin(0.5, 0).setInteractive({ useHandCursor: true });

        this.waitText = this.add.text(width - 24, 72, '', {
            color: '#ffd166',
            fontFamily: 'sans-serif',
            fontSize: '26px',
            fontStyle: 'bold'
        }).setOrigin(1, 0);

        this.waitBar = this.add.graphics();

        const logStyle = {
            color: '#d7e3fc',
            fontFamily: 'monospace',
            fontSize: `${LOG_FONT_PX}px`,
            lineSpacing: LOG_LINE_SPACING,
            wordWrap: { width: width - 48 }
        };
        // Behind the falling number and the factor popup (they stay at depth 0).
        this.logText = this.add.text(24, logTop(height), '', logStyle).setDepth(-1);
        this.logMeasure = this.add.text(0, 0, '', logStyle).setVisible(false);
        this.logTop = logTop(height);
        this.logBottomLimit = logBottomLimit(height, BOX_REGION_HEIGHT);

        this.boxesView = new BoxesView(
            this,
            this.activeBoxes,
            width,
            { ...GAME_BOX_STYLE, top: height - BOX_REGION_HEIGHT },
            this.difficulty.boxCapacity
        );

        // HOLD button: top right, below the wait bar and above the READY number (docs/spec.md "display and controls").
        const holdRect = holdButtonRect(width);
        this.holdButton = this.add.rectangle(holdRect.cx, holdRect.cy, holdRect.width, holdRect.height, HOLD_DISABLED_FILL)
            .setStrokeStyle(2, 0xedf2f4)
            .setInteractive({ useHandCursor: true });
        this.holdLabel = this.add.text(holdRect.cx, holdRect.cy, holdButtonLabel(this.hold), {
            align: 'center',
            color: HOLD_DISABLED_TEXT,
            fontFamily: 'sans-serif',
            fontSize: `${HOLD_FONT_PX}px`,
            fontStyle: 'bold'
        }).setOrigin(0.5);
        this.holdButton.on('pointerdown', () => {
            if (!acceptPointerDown(this.pause)) {
                return; // a resume tap neither holds nor drops
            }

            this.tryHold();
        });

        this.buildPauseLayer(width, height);
    }

    /** The veil: a dark layer with the title and the hint, fixed to the logical screen. */
    private buildPauseLayer (width: number, height: number)
    {
        const text = (offsetY: number, content: string, fontSize: number, color: string) => ({
            x: width / 2,
            y: height / 2 + offsetY,
            text: content,
            style: { fontFamily: 'sans-serif', fontSize: `${fontSize}px`, color, align: 'center' as const }
        });

        this.pauseLayer = createPauseOverlay(this, {
            width,
            height,
            dimAlpha: PAUSE_DIM_ALPHA,
            depth: PAUSE_LAYER_DEPTH,
            title: text(PAUSE_TITLE_OFFSET_Y, PAUSE_TITLE, PAUSE_TITLE_SIZE, PAUSE_TITLE_COLOR),
            hint: text(PAUSE_HINT_OFFSET_Y, PAUSE_HINT, PAUSE_HINT_SIZE, PAUSE_HINT_COLOR)
        });
    }

    private buildInputHandlers (width: number)
    {
        this.currentValueText.on('pointerdown', (pointer: Input.Pointer) => {
            if (!acceptPointerDown(this.pause)) {
                return; // a resume tap neither grabs nor drops
            }

            if (this.isGameOver || this.isEntering || this.isResolving) {
                return;
            }

            this.guideMoved = true;
            this.grab = grabDown();
            this.syncPointerX(pointer.x, width);
        });

        this.input.on('pointerdown', () => {
            acceptPointerDown(this.pause); // a tap anywhere resumes while paused
        });

        this.input.on('pointermove', (pointer: Input.Pointer) => {
            if (this.pause.takesInput || !isGrabbing(this.grab) || this.isResolving) {
                return;
            }

            this.syncPointerX(pointer.x, width);
        });

        this.input.on('pointerup', (pointer: Input.Pointer) => {
            if (this.pause.takesInput) {
                return; // input during a pause belongs to the pause
            }

            const outcome = grabUp(this.grab);
            // release the grab even while a drop is resolving, so that the next number is not left held
            this.grab = outcome.state;

            if (!outcome.drop || this.isResolving) {
                return;
            }

            this.syncPointerX(pointer.x, width);
            this.confirmDrop();
        });

        onKeyDown(this, (_key, event) => {
            const action = keyAction(this.pause, event.keyCode, event.repeat);

            if (action) {
                this.handleKeyAction(action);
            }
        }, { allowRepeat: true });
    }

    /** Runs a key's game action; the pause has already had first pick (docs/spec/pause.md). */
    private handleKeyAction (action: GameAction)
    {
        if (this.isGameOver || this.isEntering || this.isResolving) {
            return;
        }

        if (action === 'hold') {
            this.tryHold();
            return;
        }

        if (action === 'drop') {
            this.confirmDrop();
            return;
        }

        this.guideMoved = true;
        const currentIndex = this.getNearestColumnIndex(this.currentX);
        const nextIndex = action === 'left'
            ? Math.max(0, currentIndex - 1)
            : Math.min(this.activeBoxes.length - 1, currentIndex + 1);
        this.currentX = this.getColumnCenter(nextIndex);
    }

    /** Holds the current number when a charge is stored and the number is at READY; otherwise does nothing. */
    private tryHold ()
    {
        const outcome = useHold({
            queue: this.queue,
            hold: this.hold,
            placed: this.placed,
            ready: !this.isGameOver && !this.isEntering && !this.isResolving
        });

        if (!outcome) {
            return;
        }

        // The held number goes behind the two NEXT numbers; the new CURRENT enters from the top and starts a fresh wait.
        this.queue = outcome.queue;
        this.hold = outcome.hold;
        this.grab = createGrabState();
        this.currentX = this.getColumnCenter(this.getDefaultColumnIndex());
        this.currentY = ENTRY_START_Y;
        this.isEntering = true;
        this.refreshUi();
    }

    /** A manual drop, or (`timedOut`) the drop the timer makes at the lane the number is in: always a miss. */
    private confirmDrop (timedOut = false)
    {
        if (this.isResolving) {
            return;
        }

        const selectedBox = this.getBoxForX(this.currentX);
        const cap = this.difficulty.boxCapacity;
        const previewResult = timedOut
            ? resolveTimeout(this.queue.current, selectedBox, this.boxes, cap)
            : resolvePlacement(this.queue.current, selectedBox, this.boxes, cap);
        const dropDuration = previewResult.gameOver
            ? GAME_OVER_DROP_COMMIT_MS
            : NORMAL_DROP_COMMIT_MS;

        this.isResolving = true;
        this.pushLog(`${timedOut ? 'TIMEOUT' : 'DROP'} -> ${selectedBox}`);

        this.tweens.add({
            targets: this.currentValueText,
            y: this.dropZoneTop - 24,
            duration: dropDuration,
            ease: 'Quad.easeIn',
            onComplete: () => {
                this.commitDrop(selectedBox, previewResult, timedOut);
            }
        });
    }

    /** Applies the drop that `confirmDrop` previewed (`result`); `timedOut` only changes the log label. */
    private commitDrop (box: BoxKey, result: PlacementResult, timedOut: boolean)
    {
        this.guideDone = true;
        const value = this.queue.current;
        const factorExpression = this.createFactorExpression(value);

        this.playFactorizationEffect(box, result.isCorrect, factorExpression);

        this.boxes = result.boxes;
        this.tally = applyDrop(this.tally, result.isCorrect, result.clearedDigits.length);
        this.placed += 1;
        this.hold = recordHoldPlacement(this.hold);

        const eventLabel = timedOut ? 'TIMEOUT' : (result.isCorrect ? 'HIT' : 'MISS');
        const collateral = result.clearedDigits.length > 0 ? ` collateral: [${result.clearedDigits.join(',')}]` : '';
        this.pushLog(`${value} -> ${box} ${eventLabel} (${factorExpression})${collateral}`);

        if (result.gameOver) {
            this.isGameOver = true;
            this.refreshUi();
            const finalExpression = factorExpression;

            this.playGameOverSlowMotion(() => {
                this.scene.start('Result', {
                    score: totalScore(this.tally),
                    placed: this.tally.placed,
                    collateral: this.tally.collateral,
                    streakBonus: this.tally.streakBonus,
                    digitCount: this.difficulty.digitCount,
                    finalExpression
                });
            });

            return;
        }

        this.queue = advanceQueue(this.queue, this.difficulty, Math.random, this.distributionState);
        this.grab = createGrabState();
        this.currentX = this.getColumnCenter(this.getDefaultColumnIndex());
        this.currentY = ENTRY_START_Y;
        this.isEntering = true;
        this.isResolving = false;
        this.refreshUi();
    }

    private playGameOverSlowMotion (onComplete: () => void)
    {
        const previousTweenScale = this.tweens.timeScale;
        const previousTimeScale = this.time.timeScale;

        this.tweens.timeScale = GAME_OVER_SLOW_MOTION_SCALE;
        this.time.timeScale = GAME_OVER_SLOW_MOTION_SCALE;

        this.cameras.main.flash(320, 255, 110, 110, false);

        this.tweens.add({
            targets: this.currentValueText,
            scale: 1.15,
            yoyo: true,
            duration: 420,
            ease: 'Sine.easeInOut'
        });

        this.time.delayedCall(GAME_OVER_SLOW_MOTION_DELAY_MS, () => {
            this.tweens.timeScale = previousTweenScale;
            this.time.timeScale = previousTimeScale;
            onComplete();
        });
    }

    private playFactorizationEffect (box: BoxKey, isCorrect: boolean, expression: string)
    {
        const centerX = this.getColumnCenter(this.activeBoxes.indexOf(box));
        const startY = this.dropZoneTop - 36;
        const color = isCorrect ? '#80ed99' : '#ffadad';

        const popup = this.add.text(centerX, startY, expression, {
            align: 'center',
            color,
            fontFamily: 'monospace',
            fontSize: '18px',
            fontStyle: 'bold',
            stroke: '#14213d',
            strokeThickness: 4
        }).setOrigin(0.5).setDepth(20);

        this.tweens.add({
            targets: popup,
            y: startY - 36,
            alpha: 0,
            duration: FACTOR_POPUP_DURATION_MS,
            ease: 'Sine.easeOut',
            onComplete: () => {
                popup.destroy();
            }
        });
    }

    private createFactorExpression (value: number): string
    {
        if (value < 2) {
            return `${value} = ${value}`;
        }

        const factors: number[] = [];
        let target = value;
        let divisor = 2;

        while (divisor * divisor <= target) {
            while (target % divisor === 0) {
                factors.push(divisor);
                target /= divisor;
            }
            divisor += divisor === 2 ? 1 : 2;
        }

        if (target > 1) {
            factors.push(target);
        }

        if (factors.length === 1) {
            return `${value} = prime`;
        }

        return `${value} = ${factors.join('×')}`;
    }

    private getColumnCenter (index: number): number
    {
        return (index * this.keyboardStep) + (this.keyboardStep / 2);
    }

    private getDefaultColumnIndex (): number
    {
        return Math.floor((this.activeBoxes.length - 1) / 2);
    }

    private getNearestColumnIndex (x: number): number
    {
        const rawIndex = Math.round((x - (this.keyboardStep / 2)) / this.keyboardStep);

        return Math.min(this.activeBoxes.length - 1, Math.max(0, rawIndex));
    }

    private getBoxForX (x: number): BoxKey
    {
        const boxWidth = this.cameras.main.width / this.activeBoxes.length;
        const index = Math.min(this.activeBoxes.length - 1, Math.max(0, Math.floor(x / boxWidth)));

        return this.activeBoxes[index];
    }

    private pushLog (line: string)
    {
        this.logLines.unshift(line);
        this.logLines = this.logLines.slice(0, LOG_LIMIT);

        const heights = this.logLines.map((item) => this.logMeasure.setText(item).height);
        const shown = countFittingItems(heights, LOG_LINE_SPACING, this.logTop, this.logBottomLimit);
        this.logText.setText(this.logLines.slice(0, shown).join('\n'));
    }

    private refreshUi ()
    {
        this.scoreText.setText(`SCORE ${totalScore(this.tally)}`);
        this.comboText.setText(comboLabel(this.tally.streak));
        this.currentValueTopText.setText(`CURRENT: ${this.queue.current}`);
        this.nextText.setText(`NEXT: [ ${this.queue.next[0]} ] [ ${this.queue.next[1]} ]`);
        this.syncCurrentValueDisplay();
        this.refreshWaitText();
        this.refreshHoldButton();

        this.boxesView.update(this.boxes);
    }

    /** The HOLD button's label and colours: bright when a charge is stored, dim when none is. */
    private refreshHoldButton ()
    {
        const label = holdButtonLabel(this.hold);

        if (label === this.holdLabelText) {
            return;
        }

        this.holdLabelText = label;
        const enabled = this.hold.charges > 0;
        this.holdButton.setFillStyle(enabled ? HOLD_ENABLED_FILL : HOLD_DISABLED_FILL);
        this.holdLabel.setColor(enabled ? HOLD_ENABLED_TEXT : HOLD_DISABLED_TEXT);
        this.holdLabel.setText(label);
    }

    /** The wait's remaining seconds and bar, shown while a number is at READY (also while held); empty otherwise. */
    private refreshWaitText ()
    {
        const waiting = !this.isEntering && !this.isResolving && !this.isGameOver;
        // the text changes ten times a second: rebuild it only when the tenth changes
        const tenths = waiting ? Math.floor(this.waitLeftMs / 100) : -1;

        if (tenths !== this.lastWaitTenths) {
            this.lastWaitTenths = tenths;
            this.waitText.setText(waiting ? remainingSeconds(this.waitLeftMs).toFixed(1) : '');
        }

        // the bar is redrawn only when its width in pixels changes
        const barWidth = waiting ? Math.round(WAIT_BAR_WIDTH * this.waitLeftMs / this.waitTotalMs) : -1;

        if (barWidth !== this.lastWaitBarWidth) {
            this.lastWaitBarWidth = barWidth;
            this.drawWaitBar(barWidth);
        }
    }

    /** Draws the wait bar with `filledWidth` pixels lit; a negative width clears it. */
    private drawWaitBar (filledWidth: number)
    {
        const left = this.cameras.main.width - 24 - WAIT_BAR_WIDTH;

        this.waitBar.clear();

        if (filledWidth < 0) {
            return;
        }

        this.waitBar.fillStyle(0x415a77);
        this.waitBar.fillRect(left, WAIT_BAR_TOP, WAIT_BAR_WIDTH, WAIT_BAR_HEIGHT);
        this.waitBar.fillStyle(0xffd166);
        this.waitBar.fillRect(left, WAIT_BAR_TOP, filledWidth, WAIT_BAR_HEIGHT);
    }

    private syncCurrentValueDisplay ()
    {
        this.currentValueText.setText(stackDigits(this.queue.current));
        this.currentValueText.setPosition(this.currentX, this.currentY);
    }

    private syncPointerX (pointerX: number, width: number)
    {
        this.currentX = Math.min(width - this.keyboardStep / 2, Math.max(this.keyboardStep / 2, pointerX));
        this.currentValueText.setPosition(this.currentX, this.currentY);
        this.updateHighlightedBox();
    }

    private updateHighlightedBox ()
    {
        const activeBox = this.getBoxForX(this.currentX);

        this.boxesView.setHighlight(activeBox);
    }
}
