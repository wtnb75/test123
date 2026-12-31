import { Scene, type GameObjects, type Input, type Time, type Tweens } from 'phaser';
import { resolveStage } from 'dev-stage';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import {
    CELL,
    CLEAR_MS,
    COLS,
    FALL_MS_PER_CELL,
    FONT_HUD_GOAL,
    FONT_HUD_LABEL,
    FONT_HUD_VALUE,
    FONT_NOTICE,
    FONT_POP,
    HINT_DELAY_MS,
    HINT_HALF_MS,
    HINT_SCALE,
    PANEL_PAD,
    PANEL_RADIUS,
    POP_MS,
    POP_RISE,
    RESULT_DELAY_MS,
    ROWS,
    SCORE_BUMP_MS,
    SCORE_BUMP_SCALE,
    SHUFFLE_NOTICE_MS,
    STAGE_CLEAR_MS,
    STAGE_START_MS,
    SWAP_MS,
} from '../params';
import {
    isDiagonalRule,
    isKnightRule,
    oppositeSlide,
    slideDest,
    type Kind,
    type Pos,
    type SlideDir,
} from '../logic/board';
import { findHint, findSlideHint } from '../logic/hint';
import {
    cellAt,
    dragMarkers,
    initialInput,
    isBoardKey,
    pressKey,
    pressSlideKey,
    releasePress,
    swipe,
    swipeFrom,
    swipeSlide,
    tapSlideStone,
    touchOutside,
} from '../logic/input';
import { createDailyRound, dailyDateKey, modeOf, pageDailyBest, type Mode } from '../logic/daily';
import { boardRect, cellCenter, hudLayout, type HudLayout, type Rect } from '../logic/layout';
import { Round, type NextState, type Step } from '../logic/round';
import { STAGES } from '../logic/stages';
import { centerOf, clampPopup, hudBest, movesWarning, popupLines, popupScale } from '../logic/score';
import { gemKey } from '../logic/special';
import {
    applyScreenSize,
    bestStore,
    BG_COLOR,
    COLOR,
    DEPTH,
    RotateGuard,
    setClockPaused,
    STYLE,
    UI_FONT,
} from './ui';
import { makeGemTextures } from './gemTextures';

/** The notice's background colour as `r, g, b` (from COLOR.noticeBg), for the Text style's CSS colour. */
const NOTICE_RGB = [COLOR.noticeBg >> 16, (COLOR.noticeBg >> 8) & 0xff, COLOR.noticeBg & 0xff].join(', ');

type Phase = 'idle' | 'swapping' | 'resolving' | 'shuffling' | 'staging' | 'ending';
type Gem = GameObjects.Image;

/** Dev-only QA flag (`?qashuffle`); constant false in the production bundle. */
let qaForceShuffle = import.meta.env.DEV && new URLSearchParams(window.location.search).has('qashuffle');

export class Game extends Scene {
    private round!: Round;
    /** The mode of this play (docs/spec/daily-board.md); `daily` keeps its round date. */
    private mode: Mode = 'stage';
    private dailyDate: string | null = null;
    private phase: Phase = 'idle';
    private rect!: Rect;
    private hud!: HudLayout;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private gems: (Gem | null)[][] = [];
    private inp = initialInput();
    /** The press in progress (one pointer at a time), or null when none counts. */
    private down: { id: number; pos: Pos; x: number; y: number; framed?: boolean } | null = null;
    private hintTimer: Time.TimerEvent | null = null;
    private hintGems: Gem[] = [];
    private scoreBump: Tweens.Tween | null = null;
    private shownScore = 0;
    private shownMoves = 0;
    private savedBest = bestStore.load();
    private scoreText!: GameObjects.Text;
    private movesText!: GameObjects.Text;
    private bestText!: GameObjects.Text;
    private stageText!: GameObjects.Text;
    private goalText!: GameObjects.Text;
    private selection!: GameObjects.Rectangle;
    private cursor!: GameObjects.Rectangle;
    private notice!: GameObjects.Text;

    constructor() {
        super('Game');
    }

    /** The stone textures are drawn once here (no files to load), so `create` only builds the scene. */
    preload() {
        makeGemTextures(this);
    }

    create(data: { stage?: number; mode?: unknown } = {}) {
        const { width, height } = applyScreenSize(this);
        this.rect = boardRect(height);
        this.hud = hudLayout(height);
        this.cameras.main.setBackgroundColor(BG_COLOR);

        this.mode = modeOf(data);
        this.dailyDate = this.mode === 'daily' ? dailyDateKey(new Date()) : null;
        if (this.mode === 'daily') {
            this.round = createDailyRound(this.dailyDate as string);
        } else {
            let index = 0;
            if (import.meta.env.DEV && data.stage !== undefined) {
                const stage = resolveStage(data.stage, STAGES.length);
                if (stage !== null) index = stage - 1;
            }
            this.round = new Round(Math.random, { index });
        }
        if (import.meta.env.DEV) {
            // Dev-only QA aid: `?qamoves=<n>` starts with n moves so the ending can be reached quickly.
            const n = Number(new URLSearchParams(window.location.search).get('qamoves'));
            if (n > 0) this.round.moves = n;
        }
        this.phase = 'idle';
        this.inp = initialInput();
        this.down = null;
        this.hintTimer = null;
        this.hintGems = [];
        this.savedBest = this.dailyDate !== null ? pageDailyBest(this.dailyDate).load() : bestStore.load();
        this.shownScore = 0;
        this.shownMoves = this.round.moves;

        this.gems = [];
        this.scoreBump = null;
        this.buildPanel();
        this.buildGems();
        // Refilled stones fall in from above the board: this cover (the HUD's background) hides them above the plate.
        this.add
            .rectangle(0, 0, width, this.rect.y - PANEL_PAD, BG_COLOR)
            .setOrigin(0, 0)
            .setDepth(DEPTH.cover);
        this.buildHud();
        this.cursor = this.add
            .rectangle(0, 0, CELL - STYLE.cursorInset, CELL - STYLE.cursorInset)
            .setStrokeStyle(STYLE.cursorWidth, COLOR.cursor)
            .setVisible(false)
            .setDepth(DEPTH.cursor);
        this.selection = this.add
            .rectangle(0, 0, CELL, CELL)
            .setStrokeStyle(STYLE.selectionWidth, COLOR.selection)
            .setVisible(false)
            .setDepth(DEPTH.selection);
        this.notice = this.add
            .text(width / 2, this.rect.y + this.rect.h / 2, '', {
                fontFamily: UI_FONT,
                fontSize: `${FONT_NOTICE}px`,
                color: COLOR.text,
                align: 'center',
                backgroundColor: `rgba(${NOTICE_RGB}, ${STYLE.noticeBgAlpha})`,
                padding: { x: STYLE.noticePadX, y: STYLE.noticePadY },
            })
            .setOrigin(0.5)
            .setDepth(DEPTH.notice)
            .setVisible(false);

        // The notice first: it freezes the clock (tweens and timers) while it shows.
        this.guard = new RotateGuard(this, (active) => {
            setClockPaused(this, active);
            if (active) this.dropPress();
        });
        this.exit = new SceneExit(this);

        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointermove', this.onMove, this);
        this.input.on('pointerup', this.onUp, this);
        this.input.on('pointerupoutside', this.cancelDown, this);
        this.input.on('gameout', this.onGameOut, this);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onDown, this);
            this.input.off('pointermove', this.onMove, this);
            this.input.off('pointerup', this.onUp, this);
            this.input.off('pointerupoutside', this.cancelDown, this);
            this.input.off('gameout', this.onGameOut, this);
        });
        onKeyDown(this, (key) => this.onKey(key));

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Game' },
                mode: { get: () => this.mode },
                phase: { get: () => this.phase },
                moves: { get: () => this.shownMoves },
                stage: { get: () => this.round.stageNumber },
                score: { get: () => this.shownScore },
                board: { get: () => this.round.board.map((row) => [...row]) },
                kinds: { get: () => this.round.kinds.map((row) => [...row]) },
                // Replaces the board (and the kinds, normal when omitted) so QA can set up a hand-made position.
                load: {
                    value: (rows: number[][], kinds?: Kind[][]) => {
                        rows.forEach((row, r) =>
                            row.forEach((v, c) => {
                                this.round.board[r][c] = v;
                                this.round.kinds[r][c] = kinds?.[r][c] ?? 'normal';
                            }),
                        );
                        this.clearHint();
                        this.buildGems();
                        this.scheduleHint();
                    },
                },
                rect: { get: () => ({ ...this.rect }) },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                guard: { get: () => this.guard.active },
                hinting: { get: () => this.hintGems.length > 0 },
                move: {
                    get: () =>
                        this.round.isSlide
                            ? findSlideHint(this.round.board, this.round.kinds)
                            : findHint(this.round.board, this.round.kinds, this.round.partners),
                },
                // Restart Game on another stage (dev QA only; invalid values are ignored).
                gotoStage: {
                    value: (n: unknown) => {
                        const stage = resolveStage(n, STAGES.length);
                        if (stage !== null) this.scene.restart({ stage });
                    },
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
            if (new URLSearchParams(window.location.search).has('qapopups')) {
                // Dev-only QA aid: `?qapopups` shows the biggest pop-up (chain 6, three lines) at the four corners.
                for (const [r, c] of [[0, 0], [0, 7], [7, 0], [7, 7]]) {
                    const cleared = Array.from({ length: 5 }, () => ({ r, c }));
                    this.popup({ chain: 6, gain: 270, cleared, spawned: [], count: cleared.length, falls: [], added: [] });
                }
            }
        }
        this.scheduleHint();
    }

    // ---- building --------------------------------------------------------------------------------------

    /** The plate behind the board: it shows where the board is. */
    private buildPanel() {
        const r = this.rect;
        this.add
            .graphics()
            .fillStyle(COLOR.panel, 1)
            .fillRoundedRect(r.x - PANEL_PAD, r.y - PANEL_PAD, r.w + 2 * PANEL_PAD, r.h + 2 * PANEL_PAD, PANEL_RADIUS)
            .setDepth(DEPTH.panel);
    }

    private buildGems() {
        this.gems.flat().forEach((g) => g?.destroy());
        this.gems = this.round.board.map((row, r) =>
            row.map((color, c) => this.spawn(r, c, color as number, this.round.kinds[r][c])),
        );
    }

    /** A stone of `color` in column `c`, drawn at the height of `row` (a row above the board for refills). */
    private spawn(row: number, c: number, color: number, kind: Kind = 'normal'): Gem {
        const at = cellCenter(this.rect, { r: row, c });
        return this.add.image(at.x, at.y, gemKey(color, kind)).setDepth(DEPTH.gems);
    }

    private buildHud() {
        const h = this.hud;
        const label = (x: number, text: string, originX: number) =>
            this.add
                .text(x, h.labelY, text, { fontFamily: UI_FONT, fontSize: `${FONT_HUD_LABEL}px`, color: COLOR.muted })
                .setOrigin(originX, 0.5)
                .setDepth(DEPTH.hud);
        const value = (x: number, originX: number) =>
            this.add
                .text(x, h.valueY, '', { fontFamily: UI_FONT, fontSize: `${FONT_HUD_VALUE}px`, color: COLOR.text })
                .setOrigin(originX, 0.5)
                .setDepth(DEPTH.hud);
        label(h.leftX, 'SCORE', 0);
        label(h.rightX, 'MOVES', 1);
        this.stageText = this.add
            .text(h.centerX, h.labelY, '', { fontFamily: UI_FONT, fontSize: `${FONT_HUD_LABEL}px`, color: COLOR.muted })
            .setOrigin(0.5)
            .setDepth(DEPTH.hud);
        this.goalText = this.add
            .text(h.centerX, h.valueY, '', { fontFamily: UI_FONT, fontSize: `${FONT_HUD_GOAL}px`, color: COLOR.text })
            .setOrigin(0.5)
            .setDepth(DEPTH.hud);
        this.scoreText = value(h.leftX, 0);
        this.movesText = value(h.rightX, 1);
        this.bestText = this.add
            .text(h.centerX, h.bestY, '', { fontFamily: UI_FONT, fontSize: `${FONT_HUD_LABEL}px`, color: COLOR.muted })
            .setOrigin(0.5)
            .setDepth(DEPTH.hud);
        this.refreshHud();
    }

    private refreshHud() {
        if (this.mode === 'daily') {
            // The daily board has no goal: the centre shows the mode and the round's date instead.
            this.stageText.setText('DAILY');
            this.stageText.setColor(COLOR.accent);
            this.goalText.setText(this.dailyDate ?? '');
        } else {
            // The stage line also says when the move rule is diagonal, knight or slide, for the whole stage.
            const slide = this.round.isSlide;
            const diagonal = !slide && isDiagonalRule(this.round.partners);
            const knight = !slide && isKnightRule(this.round.partners);
            const tag = slide ? ' スライド' : diagonal ? ' ナナメ' : knight ? ' 桂馬' : '';
            this.stageText.setText(`STAGE ${this.round.stageNumber} / ${STAGES.length}${tag}`);
            this.stageText.setColor(slide || diagonal || knight ? COLOR.accent : COLOR.muted);
            this.goalText.setText(`GOAL ${this.round.goal}`);
        }
        this.scoreText.setText(String(this.shownScore));
        this.movesText.setText(String(this.shownMoves));
        this.movesText.setColor(movesWarning(this.shownMoves) ? COLOR.warn : COLOR.text);
        this.bestText.setText(hudBest(this.savedBest, this.shownScore));
    }

    // ---- input -----------------------------------------------------------------------------------------

    /** Input is ignored under the rotate notice and while anything is animating. */
    private blocked(): boolean {
        return this.guard.active || this.phase !== 'idle';
    }

    private syncMarkers() {
        const { selected, cursor, cursorVisible } = this.inp;
        this.selection.setVisible(selected !== null);
        if (selected) {
            const at = cellCenter(this.rect, selected);
            this.selection.setPosition(at.x, at.y);
        }
        this.cursor.setVisible(cursorVisible);
        if (cursorVisible) {
            const at = cellCenter(this.rect, cursor);
            this.cursor.setPosition(at.x, at.y);
        }
    }

    /** Forgets the press in progress and puts the frames back to the input state. */
    private dropPress() {
        if (!this.down) return;
        this.down = null;
        this.syncMarkers();
    }

    /** On a knight stage, frames the dragged stone and the partner under the pointer. */
    private showDrag(d: { pos: Pos; x: number; y: number; framed?: boolean }, p: Input.Pointer) {
        if (!isKnightRule(this.round.partners)) return;
        const over = cellAt(p.x, p.y, this.rect);
        const marks = dragMarkers(d.pos, over, p.x - d.x, p.y - d.y, this.round.partners);
        d.framed = marks !== null;
        if (!marks) {
            this.syncMarkers();
            return;
        }
        const from = cellCenter(this.rect, marks.from);
        this.selection.setPosition(from.x, from.y).setVisible(true);
        this.cursor.setVisible(marks.target !== null);
        if (marks.target) {
            const to = cellCenter(this.rect, marks.target);
            this.cursor.setPosition(to.x, to.y);
        }
    }

    /** Moves outside the canvas are not reported: a drag that left it has no target any more. */
    private onGameOut() {
        if (this.down?.framed) this.cursor.setVisible(false);
    }

    private onDown(p: Input.Pointer) {
        // A press that starts while input is refused never acts, not even when released after input returns.
        if (this.blocked()) {
            this.dropPress();
            return;
        }
        // The same pointer pressing again with the left button only: its release was lost, so start over.
        if (this.down?.id === p.id && p.buttons === 1 && isKnightRule(this.round.partners)) this.dropPress();
        if (this.down) return; // one finger at a time
        this.clearHint();
        const pos = cellAt(p.x, p.y, this.rect);
        if (!pos) {
            this.inp = touchOutside(this.inp);
            this.syncMarkers();
            this.scheduleHint(); // a press off the board still counts as the last input
            return;
        }
        this.down = { id: p.id, pos, x: p.x, y: p.y };
    }

    private onMove(p: Input.Pointer) {
        const d = this.down;
        if (!d || p.id !== d.id) return;
        if (p.noButtonDown() && isKnightRule(this.round.partners)) {
            // The release never arrived (e.g. a context menu took it): the press is over.
            this.dropPress();
            this.scheduleHint();
            return;
        }
        if (!p.isDown || this.blocked()) return;
        if (this.round.isSlide) {
            const s = swipeSlide(d.pos, p.x - d.x, p.y - d.y);
            if (s === 'pending') return;
            this.down = null;
            this.inp = swipeFrom(this.inp, d.pos);
            this.syncMarkers();
            void this.attemptSlide(s.from, s.dir);
            return;
        }
        const s = swipe(d.pos, p.x - d.x, p.y - d.y, this.round.partners);
        if (s === 'pending') {
            this.showDrag(d, p);
            return;
        }
        this.down = null;
        this.inp = swipeFrom(this.inp, d.pos);
        this.syncMarkers();
        if (s.to) void this.attempt(d.pos, s.to);
        else this.scheduleHint();
    }

    private onUp(p: Input.Pointer) {
        const d = this.down;
        if (!d || p.id !== d.id) return;
        // Phaser reports any button's release: on a knight stage wait until no button is held.
        if (p.isDown && isKnightRule(this.round.partners)) return;
        this.dropPress();
        if (p.wasCanceled || this.blocked()) {
            this.scheduleHint();
            return;
        }
        if (this.round.isSlide) {
            const out = tapSlideStone(this.inp, d.pos);
            this.inp = out.state;
            this.syncMarkers();
            if (out.slide) void this.attemptSlide(out.slide.from, out.slide.dir);
            else this.scheduleHint();
            return;
        }
        const over = cellAt(p.x, p.y, this.rect);
        const out = releasePress(this.inp, d.pos, over, p.x - d.x, p.y - d.y, this.round.partners);
        this.inp = out.state;
        this.syncMarkers();
        if (out.swap) void this.attempt(out.swap[0], out.swap[1]);
        else this.scheduleHint();
    }

    /** The pointer was released outside the canvas: the press is dropped. */
    private cancelDown(p: Input.Pointer) {
        // Same as onUp: another button is still held, so the press goes on.
        if (p.isDown && isKnightRule(this.round.partners)) return;
        if (this.down && p.id === this.down.id) {
            this.dropPress();
            this.scheduleHint();
        }
    }

    private onKey(key: string) {
        if (this.blocked() || !isBoardKey(key)) return;
        if (!this.round.isSlide && isKnightRule(this.round.partners)) this.dropPress(); // a key drops the press without acting on it
        this.clearHint();
        if (this.round.isSlide) {
            const out = pressSlideKey(this.inp, key);
            this.inp = out.state;
            this.syncMarkers();
            if (out.slide) void this.attemptSlide(out.slide.from, out.slide.dir);
            else this.scheduleHint();
            return;
        }
        const out = pressKey(this.inp, key, this.round.partners);
        this.inp = out.state;
        this.syncMarkers();
        if (out.swap) void this.attempt(out.swap[0], out.swap[1]);
        else this.scheduleHint();
    }

    // ---- hint ------------------------------------------------------------------------------------------

    private scheduleHint() {
        this.clearHint();
        if (this.phase !== 'idle') return;
        this.hintTimer = this.time.delayedCall(HINT_DELAY_MS, () => this.showHint());
    }

    private clearHint() {
        this.hintTimer?.remove();
        this.hintTimer = null;
        for (const g of this.hintGems) {
            this.tweens.killTweensOf(g);
            g.setScale(1);
        }
        this.hintGems = [];
    }

    /** Pulses the two stones of the hint's move (the lowest, biggest clear) until the player acts. */
    private showHint() {
        this.hintTimer = null;
        if (this.phase !== 'idle') return;
        const cells = this.round.isSlide
            ? (() => {
                  const move = findSlideHint(this.round.board, this.round.kinds);
                  return move ? [move.from, slideDest(move.from, move.dir, ROWS, COLS)] : null;
              })()
            : findHint(this.round.board, this.round.kinds, this.round.partners);
        if (!cells) return;
        this.hintGems = cells.map((p) => this.gems[p.r][p.c] as Gem);
        this.tweens.add({ targets: this.hintGems, scale: HINT_SCALE, duration: HINT_HALF_MS, yoyo: true, repeat: -1 });
    }

    // ---- a turn ----------------------------------------------------------------------------------------

    private tween(targets: object | object[], props: object, duration: number): Promise<void> {
        return new Promise((resolve) => {
            this.tweens.add({ targets, ...props, duration, onComplete: () => resolve() });
        });
    }

    private wait(ms: number): Promise<void> {
        return new Promise((resolve) => {
            this.time.delayedCall(ms, () => resolve());
        });
    }

    private async attempt(from: Pos, to: Pos) {
        if (this.phase !== 'idle') return;
        this.phase = 'swapping';
        this.clearHint();
        const outcome = this.round.swap(from, to);
        await this.animateSwap(from, to);
        if (!outcome.accepted) {
            await this.animateSwap(from, to); // no match: it goes back and costs nothing
            this.goIdle();
            return;
        }
        this.shownMoves = this.round.moves;
        this.refreshHud();
        this.phase = 'resolving';
        for (const step of outcome.steps) await this.playStep(step);
        await this.finishTurn(outcome.next);
    }

    /** Swaps the two stones on screen (calling it again undoes it). */
    private async animateSwap(a: Pos, b: Pos) {
        const ga = this.gems[a.r][a.c] as Gem;
        const gb = this.gems[b.r][b.c] as Gem;
        this.gems[a.r][a.c] = gb;
        this.gems[b.r][b.c] = ga;
        const toB = cellCenter(this.rect, b);
        const toA = cellCenter(this.rect, a);
        await Promise.all([this.tween(ga, toB, SWAP_MS), this.tween(gb, toA, SWAP_MS)]);
    }

    /** Slides a row or column on a slide stage; calling it again with the opposite direction undoes it. */
    private async attemptSlide(from: Pos, dir: SlideDir) {
        if (this.phase !== 'idle') return;
        this.phase = 'swapping';
        this.clearHint();
        const outcome = this.round.slide(from, dir);
        await this.animateSlide(from, dir);
        if (!outcome.accepted) {
            await this.animateSlide(from, oppositeSlide(dir)); // no match: it goes back and costs nothing
            this.goIdle();
            return;
        }
        this.shownMoves = this.round.moves;
        this.refreshHud();
        this.phase = 'resolving';
        for (const step of outcome.steps) await this.playStep(step);
        await this.finishTurn(outcome.next);
    }

    /** Slides the line on screen, the wrapping stone leaving one edge and coming back in at the other. */
    private async animateSlide(from: Pos, dir: SlideDir) {
        const horizontal = dir === 'left' || dir === 'right';
        const line: Pos[] = horizontal
            ? Array.from({ length: COLS }, (_, c) => ({ r: from.r, c }))
            : Array.from({ length: ROWS }, (_, r) => ({ r, c: from.c }));
        const items = line.map((p) => ({
            p,
            gem: this.gems[p.r][p.c] as Gem,
            dest: slideDest(p, dir, ROWS, COLS),
        }));
        for (const it of items) this.gems[it.dest.r][it.dest.c] = it.gem;
        const delta =
            dir === 'right'
                ? { dr: 0, dc: 1 }
                : dir === 'left'
                  ? { dr: 0, dc: -1 }
                  : dir === 'down'
                    ? { dr: 1, dc: 0 }
                    : { dr: -1, dc: 0 };
        // Stones slipping below the board during a vertical slide are hidden until they come back in at the top.
        const bottom = this.rect.y + this.rect.h;
        const bottomCover = horizontal
            ? null
            : this.add
                  .rectangle(0, bottom, this.scale.gameSize.width, this.scale.gameSize.height - bottom, BG_COLOR)
                  .setOrigin(0, 0)
                  .setDepth(DEPTH.cover);
        const jobs: Promise<void>[] = [];
        for (const it of items) {
            const wraps = it.dest.r !== it.p.r + delta.dr || it.dest.c !== it.p.c + delta.dc;
            if (!wraps) {
                const to = cellCenter(this.rect, it.dest);
                jobs.push(this.tween(it.gem, { x: to.x, y: to.y }, SWAP_MS));
                continue;
            }
            const exit = cellCenter(this.rect, { r: it.p.r + delta.dr, c: it.p.c + delta.dc });
            const enter = cellCenter(this.rect, { r: it.dest.r - delta.dr, c: it.dest.c - delta.dc });
            const to = cellCenter(this.rect, it.dest);
            jobs.push(
                (async () => {
                    await this.tween(it.gem, { x: exit.x, y: exit.y }, SWAP_MS / 2);
                    it.gem.setPosition(enter.x, enter.y);
                    await this.tween(it.gem, { x: to.x, y: to.y }, SWAP_MS / 2);
                })(),
            );
        }
        await Promise.all(jobs);
        bottomCover?.destroy();
    }

    /** The SCORE number swells and settles (a new gain restarts it from the normal size). */
    private bumpScore() {
        this.scoreBump?.remove();
        this.scoreText.setScale(1);
        this.scoreBump = this.tweens.add({
            targets: this.scoreText,
            scale: SCORE_BUMP_SCALE,
            duration: SCORE_BUMP_MS / 2,
            yoyo: true,
            onComplete: () => {
                this.scoreBump = null; // a finished tween is destroyed: don't keep its handle
            },
        });
    }

    private async playStep(step: Step) {
        this.shownScore += step.gain;
        this.refreshHud();
        this.bumpScore();
        this.popup(step);
        // The stones that turn into special stones stay; they change their look at the moment the others shrink.
        for (const s of step.spawned) (this.gems[s.r][s.c] as Gem).setTexture(gemKey(s.color, s.kind));
        const dying = step.cleared.map((p) => this.gems[p.r][p.c] as Gem);
        step.cleared.forEach((p) => (this.gems[p.r][p.c] = null));
        await this.tween(dying, { scale: 0, alpha: 0 }, CLEAR_MS);
        dying.forEach((g) => g.destroy());

        const jobs: Promise<void>[] = [];
        for (const f of step.falls) {
            const g = this.gems[f.from][f.c] as Gem;
            this.gems[f.from][f.c] = null;
            this.gems[f.to][f.c] = g;
            const y = cellCenter(this.rect, { r: f.to, c: f.c }).y;
            jobs.push(this.tween(g, { y, ease: 'Quad.easeIn' }, FALL_MS_PER_CELL * (f.to - f.from)));
        }
        const perColumn = new Array<number>(this.round.board[0].length).fill(0);
        step.added.forEach((a) => perColumn[a.c]++);
        for (const a of step.added) {
            const g = this.spawn(a.r - perColumn[a.c], a.c, a.color);
            this.gems[a.r][a.c] = g;
            const y = cellCenter(this.rect, a).y;
            jobs.push(this.tween(g, { y, ease: 'Quad.easeIn' }, FALL_MS_PER_CELL * perColumn[a.c]));
        }
        await Promise.all(jobs);
    }

    /** `CHAIN xn` / `BONUS` / `+points` floating up from the middle of the cleared stones. */
    private popup(step: Step) {
        const mid = centerOf([...step.cleared, ...step.spawned].map((p) => cellCenter(this.rect, p)));
        const size = popupScale(step.chain);
        const at = clampPopup(mid.x, mid.y, this.rect.y, this.rect.y + this.rect.h, size);
        const text = this.add
            .text(at.x, at.y, popupLines(step.count, step.chain, step.gain).join('\n'), {
                fontFamily: UI_FONT,
                fontSize: `${Math.round(FONT_POP * size)}px`,
                color: step.chain >= 2 ? COLOR.accent : COLOR.text,
                stroke: COLOR.popStroke,
                strokeThickness: STYLE.popStrokeWidth,
                align: 'center',
            })
            .setOrigin(0.5)
            .setDepth(DEPTH.pop);
        this.tweens.add({
            targets: text,
            y: at.y - POP_RISE,
            alpha: 0,
            duration: POP_MS,
            onComplete: () => text.destroy(),
        });
    }

    private async finishTurn(resolved: NextState) {
        let next = resolved;
        if (import.meta.env.DEV && qaForceShuffle && next === 'idle') {
            // Dev-only QA aid: `?qashuffle` sends the first idle turn through the stuck-board path.
            qaForceShuffle = false;
            next = 'shuffle';
        }
        if (next === 'ending' || next === 'allClear') {
            this.phase = 'ending';
            if (this.mode === 'daily') {
                this.showNotice('FINISH');
                await this.wait(RESULT_DELAY_MS);
                this.exit.to('Result', { score: this.round.score, mode: 'daily', date: this.dailyDate ?? undefined });
                return;
            }
            this.showNotice(next === 'allClear' ? 'ALL CLEAR!' : 'FINISH');
            await this.wait(RESULT_DELAY_MS);
            this.exit.to('Result', { score: this.round.score, stage: this.round.stageNumber, cleared: next === 'allClear' });
            return;
        }
        if (next === 'stageClear') {
            await this.nextStage();
            return;
        }
        if (next === 'shuffle') {
            this.phase = 'shuffling';
            this.round.reshuffle();
            this.buildGems();
            this.showNotice('NO MOVES\nSHUFFLE');
            await this.wait(SHUFFLE_NOTICE_MS);
            this.notice.setVisible(false);
        }
        this.goIdle();
    }

    /** `STAGE n CLEAR!`, then a new board for the next stage (the score is carried over), then `idle`. */
    private async nextStage() {
        this.phase = 'staging';
        this.showNotice(`STAGE ${this.round.stageNumber} CLEAR!`);
        await this.wait(STAGE_CLEAR_MS);
        this.round = new Round(Math.random, {
            index: this.round.stageNumber,
            score: this.round.score,
            carry: { board: this.round.board, kinds: this.round.kinds },
        });
        this.shownMoves = this.round.moves;
        this.inp = initialInput();
        // A press held over from the previous stage must not drag or slide on a knight / slide stage's new board.
        if (this.round.isSlide || isKnightRule(this.round.partners)) this.down = null;
        this.syncMarkers();
        this.buildGems();
        this.refreshHud();
        const rule = this.round.isSlide
            ? '\nスライドで交換'
            : isDiagonalRule(this.round.partners)
              ? '\nナナメの隣と交換'
              : isKnightRule(this.round.partners)
                ? '\n桂馬の位置と交換'
                : '';
        this.showNotice(`STAGE ${this.round.stageNumber}\nGOAL ${this.round.goal}${rule}`);
        await this.wait(STAGE_START_MS);
        this.notice.setVisible(false);
        this.goIdle();
    }

    private showNotice(text: string) {
        this.notice.setText(text).setVisible(true);
    }

    private goIdle() {
        this.phase = 'idle';
        this.scheduleHint();
    }
}
