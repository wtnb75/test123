import { GameObjects, type Scene } from 'phaser';
import { P, WIDTH, HEIGHT } from '../params';
import { boardDangerArt, drawShapes } from '../logic/art';
import { createGestureGuideView, type GestureGuide, type GestureGuideView } from 'gesture-guide';
import { crumbleBlink, flashAlpha } from '../logic/effects';
import { GUIDE, createGuide } from '../logic/guide';
import type { StickView } from '../logic/input';
import type { Round, RoundEvent } from '../logic/round';
import { shapeCells, type Cell } from '../logic/pieces';
import { riseMarker } from '../logic/rising';
import { dropFrameView, frameView, telegraphView } from '../logic/telegraph';
import { fitFontSize, hudText, tetrisScoreText } from '../logic/stage';

const COLORS = [0x00d0d0, 0xf0d000, 0xa000d0, 0x00c040, 0xd02020, 0x2040e0, 0xf08000];
// The cells of a risen row (value RISE_CELL), told apart from the seven minos.
const RISE_COLOR = 0x6c7380;
const RISE_MARK_COLOR = 0xff6a3d;
const BACKGROUND = 0x10131c;
const GOAL_LINE = 0xffe040;
const PLAYER = 0xffffff;
const FLASH = 0xffffff;
const GOAL_LINE_THICKNESS = 4;
const HUD_FONT = {
    fontFamily: 'sans-serif', fontSize: '18px', color: '#ffffff', stroke: '#000000', strokeThickness: 3,
};
// The stacking side's tetris score, just under the HUD line (smaller, but still readable at 375 × 550).
const SCORE_FONT = {
    fontFamily: 'sans-serif', fontSize: '15px', color: '#ffffff', stroke: '#000000', strokeThickness: 3,
};
const LABEL_FONT = { fontFamily: 'sans-serif', fontSize: '12px', color: '#ffffff' };
const LOCK_FLASH_MAX_ALPHA = 0.7;
const CLEAR_FLASH_MAX_ALPHA = 0.8;
const CRUMBLE_MAX_ALPHA = 0.85;
const RISE_FLASH_MAX_ALPHA = 0.7;
const RISE_MARK_ALPHA = 0.9;
// The preview of the mino after the falling one: a steady, unfilled outline, inset more than the current frame (the current frame pulses and is filled).
const PREVIEW_ALPHA = 0.7;

interface Flash {
    kind: 'lock' | 'clear' | 'rise';
    /** Cells of a lock flash; empty for the others. */
    cells: Cell[];
    /** Row of a clear flash; unused by the others. */
    row: number;
    /** Hole column of a rise flash (its cell stays dark); unused by the others. */
    hole: number;
    /** Seconds since the flash started. */
    t: number;
}

const FLASH_TIME = { lock: P.LOCK_FLASH_TIME, clear: P.CLEAR_FLASH_TIME, rise: P.RISE_FLASH_TIME } as const;

export interface BoardViewOptions {
    /** The operation hints of the first seconds (not shown behind the Title). */
    hints: boolean;
    /** The stage shown in the HUD line; `null` (the demo behind the Title) shows the height only. */
    stage?: number | null;
}

/** Draws the field, the climber, the minos, the labels, the hints, the HUD and the touch stick. */
export class BoardView {
    private readonly board: GameObjects.Graphics;
    private readonly hud: GameObjects.Text;
    /** The tetris score under the HUD; null in the Demo behind the Title (no stage). */
    private readonly scoreText: GameObjects.Text | null;
    /** The first-operation guide's state (null in the Demo behind the Title). */
    private readonly guide: GestureGuide | null;
    /** The first-operation guide's drawing (null in the Demo behind the Title). */
    private readonly guideView: GestureGuideView | null;
    private readonly overlay: GameObjects.Graphics;
    private readonly flashes: Flash[] = [];

    private readonly stage: number | null;

    constructor(scene: Scene, options: BoardViewOptions = { hints: true }) {
        // The static layer never changes, so it is drawn once, below everything else.
        this.drawBackground(scene.add.graphics());
        this.board = scene.add.graphics();
        this.stage = options.stage ?? null;
        this.hud = scene.add.text(6, 4, '', HUD_FONT);
        this.fitHud();
        this.scoreText = this.stage === null
            ? null
            : scene.add.text(6, this.hud.y + this.hud.height + 2, '', SCORE_FONT);
        scene.add.text(WIDTH - 6, P.GOAL_ROW * P.CELL - 4, 'GOAL', { ...LABEL_FONT, color: '#ffe040' })
            .setOrigin(1, 1).setAlpha(0.9);
        this.guide = options.hints ? createGuide() : null;
        this.guideView = options.hints ? createGestureGuideView(scene, GUIDE) : null;
        this.overlay = scene.add.graphics();
    }

    /**
     * Draws one frame. `active` is true while the round is being played (not after it
     * ended): only then do hints and flashes run. `time` is the frame clock in ms (frozen by the caller
     * once the round ends so the landing frame stops pulsing), `dtMs` the frame time.
     */
    draw(round: Round, stick: StickView | null, time: number, dtMs: number, active: boolean): void {
        const g = this.board;
        const C = P.CELL;
        const dt = Math.min(dtMs / 1000, P.MAX_DT);
        g.clear();

        this.updateFlashes(round, dt, active);

        for (let r = 0; r < P.ROWS; r++) {
            for (let c = 0; c < P.COLS; c++) {
                const v = round.grid[r][c];
                if (v !== 0) {
                    const color = v === P.RISE_CELL ? RISE_COLOR : COLORS[v - 1];
                    g.fillStyle(color, 1).fillRect(c * C + 1, r * C + 1, C - 2, C - 2);
                }
            }
        }

        this.drawCrumble(round);
        this.drawRiseMarker(round);
        this.drawFlashes();
        this.drawFlow(round, time);

        const p = round.player;
        g.fillStyle(PLAYER, 1).fillRect(p.x * C, p.y * C, P.PLAYER_W * C, P.PLAYER_H * C);

        this.hud.setText(hudText(this.stage, round.height, P.ROWS - P.GOAL_ROW));
        if (this.scoreText) this.scoreText.setVisible(active).setText(tetrisScoreText(round.score));
        this.drawGuide(dt, active);
        this.drawStick(stick);
    }

    /** Drops the lights that are playing (the Title's curtain starts to close over the demo). */
    clearEffects(): void {
        this.flashes.length = 0;
    }

    /** A stage number so large that the HUD line would pass the canvas width shrinks the line to fit (docs/spec/stages.md). */
    private fitHud(): void {
        if (this.stage === null) return;
        const goal = P.ROWS - P.GOAL_ROW;
        this.hud.setText(hudText(this.stage, goal, goal));
        const base = parseInt(HUD_FONT.fontSize, 10);
        const size = fitFontSize((s) => {
            this.hud.setFontSize(s);
            return this.hud.width;
        }, WIDTH - 12, base, 8);
        this.hud.setFontSize(size);
    }

    private updateFlashes(round: Round, dt: number, active: boolean): void {
        if (!active) {
            // Nothing runs outside active play; whatever was left is cut off (clear, game over, retry).
            this.flashes.length = 0;
            return;
        }
        for (const flash of this.flashes) flash.t += dt;
        round.drainEvents(this.onRoundEvent);
        for (let i = this.flashes.length - 1; i >= 0; i--) {
            const f = this.flashes[i];
            if (f.t >= FLASH_TIME[f.kind]) this.flashes.splice(i, 1);
        }
    }

    /** The wall cell that is about to crumble blinks, faster the closer it is to vanishing. */
    private drawCrumble(round: Round): void {
        const target = round.crumble.target;
        if (target === null) return;
        const C = P.CELL;
        const a = CRUMBLE_MAX_ALPHA * crumbleBlink(target.t);
        this.board.fillStyle(FLASH, a).fillRect(target.c * C + 1, target.r * C + 1, C - 2, C - 2);
    }

    /** Small triangles on the bottom edge warn that a row is about to rise (stage 2 and later). */
    private drawRiseMarker(round: Round): void {
        if (!round.rising) return;
        const marker = riseMarker(round.riseElapsed);
        if (!marker.visible || !marker.on) return;
        const C = P.CELL;
        const w = P.RISE_MARK_W * C;
        const h = P.RISE_MARK_H * C;
        const base = P.ROWS * C;
        const g = this.board.fillStyle(RISE_MARK_COLOR, RISE_MARK_ALPHA);
        for (let c = 0; c < P.COLS; c++) {
            const cx = (c + 0.5) * C;
            g.fillTriangle(cx - w / 2, base, cx + w / 2, base, cx, base - h);
        }
    }

    private drawFlashes(): void {
        const g = this.board;
        const C = P.CELL;
        for (const f of this.flashes) {
            if (f.kind === 'clear') {
                const a = CLEAR_FLASH_MAX_ALPHA * flashAlpha(f.t, P.CLEAR_FLASH_TIME);
                g.fillStyle(FLASH, a).fillRect(0, f.row * C, WIDTH, C);
            } else if (f.kind === 'rise') {
                const a = RISE_FLASH_MAX_ALPHA * flashAlpha(f.t, P.RISE_FLASH_TIME);
                for (let c = 0; c < P.COLS; c++) {
                    if (c !== f.hole) g.fillStyle(FLASH, a).fillRect(c * C + 1, (P.ROWS - 1) * C + 1, C - 2, C - 2);
                }
            } else {
                const a = LOCK_FLASH_MAX_ALPHA * flashAlpha(f.t, P.LOCK_FLASH_TIME);
                for (const { c, r } of f.cells) g.fillStyle(FLASH, a).fillRect(c * C + 1, r * C + 1, C - 2, C - 2);
            }
        }
    }

    private readonly onRoundEvent = (event: RoundEvent): void => {
        if (event.kind === 'locked') this.flashes.push({ kind: 'lock', cells: event.cells, row: -1, hole: -1, t: 0 });
        else if (event.kind === 'risen') this.flashes.push({ kind: 'rise', cells: [], row: -1, hole: event.hole, t: 0 });
        else for (const row of event.rows) this.flashes.push({ kind: 'clear', cells: [], row, hole: -1, t: 0 });
    };

    /** The first-operation guide: a hand drags left and right, then taps with an up arrow (fades with HINT_TIME). */
    private drawGuide(dt: number, active: boolean): void {
        if (!this.guide || !this.guideView) return;
        this.guide.advance(dt * 1000, active);
        if (!active) {
            this.guideView.clear();
            return;
        }
        this.guideView.draw(this.guide, WIDTH / 2, HEIGHT - P.CELL * 3);
    }

    private drawBackground(g: GameObjects.Graphics): void {
        const C = P.CELL;
        g.fillStyle(BACKGROUND, 1).fillRect(0, 0, WIDTH, HEIGHT);
        drawShapes(g, boardDangerArt());
        g.fillStyle(GOAL_LINE, 1).fillRect(0, P.GOAL_ROW * C - GOAL_LINE_THICKNESS / 2, WIDTH, GOAL_LINE_THICKNESS);
    }

    private drawFlow(round: Round, time: number): void {
        const g = this.board;
        const C = P.CELL;
        const flow = round.flow;
        if (flow.kind === 'wait') return;

        this.drawPreview(round);

        // Landing frame: from the start of the telegraph until the mino is fixed.
        const { plan } = flow;
        const pulse = 0.5 + 0.4 * Math.sin(time / 1000 * 14);
        const color = COLORS[plan.kind];
        const frame = flow.kind === 'telegraph'
            ? frameView(round.grid, plan, flow.t)
            : dropFrameView(round.grid, flow.piece, plan);
        for (const { c, r } of frame.cells) {
            // A shape that cannot come to rest inside the field has its cells above the field left out.
            if (frame.row + r < 0) continue;
            const x = (frame.col + c) * C;
            const y = (frame.row + r) * C;
            g.fillStyle(color, 0.15 * pulse).fillRect(x + 2, y + 2, C - 4, C - 4);
            g.lineStyle(2, color, pulse).strokeRect(x + 2, y + 2, C - 4, C - 4);
        }

        if (flow.kind === 'telegraph') {
            const view = telegraphView(plan, flow.t);
            for (const { c, r } of view.cells) {
                g.fillStyle(color, 0.9).fillRect((view.col + c) * C + 1, r * C + 1, C - 2, C - 2);
            }
        } else {
            const piece = flow.piece;
            for (const { c, r } of piece.cells) {
                g.fillStyle(color, 0.95).fillRect((piece.col + c) * C + 1, (piece.y + r) * C + 1, C - 2, C - 2);
            }
        }
    }

    /** Where the mino after the falling one will land: only while a mino falls. */
    private drawPreview(round: Round): void {
        const next = round.next;
        if (round.flow.kind !== 'drop' || next === null) return;
        const C = P.CELL;
        const g = this.board.lineStyle(2, COLORS[next.kind], PREVIEW_ALPHA);
        for (const { c, r } of shapeCells(next.kind, next.rot)) {
            if (next.row + r < 0) continue;
            g.strokeRect((next.col + c) * C + 3, (next.row + r) * C + 3, C - 6, C - 6);
        }
    }

    private drawStick(stick: StickView | null): void {
        const g = this.overlay;
        g.clear();
        if (!stick) return;
        g.lineStyle(3, 0xffffff, 0.35).strokeCircle(stick.anchorX, stick.anchorY, P.STICK_RING_RADIUS);
        g.fillStyle(0xffffff, 0.5).fillCircle(stick.anchorX + stick.knobDx, stick.anchorY + stick.knobDy, P.STICK_KNOB_RADIUS);
    }
}
