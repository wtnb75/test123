import { type GameObjects, type Input as PhaserInput, Scale, Scene } from 'phaser';
import type { Cell, Piece } from '../logic/board';
import { chooseMove } from '../logic/cpu';
import { dangerOverlay, DANGER_HINT_KEY, isDangerHintKey, parseDangerHint } from '../logic/danger';
import { popTargets } from '../logic/effects';
import { acceptsBoardInput, type Flow, flowAfter, moveCursor, showCursor } from '../logic/flow';
import { IDLE, type Input, type Interaction, step, stoneEnabled } from '../logic/interaction';
import { type GameLayout, cellAt, cellOrigin, gameLayout, rectCenter, rectContains, type Rect } from '../logic/layout';
import { CPU_LEVEL_KEY, parseLevel } from '../logic/level';
import { endMessage, hudLines, stoneButtonLabel } from '../logic/messages';
import {
    hasPromoteChoice,
    hintAfterMove,
    hintEnabled,
    type HintState,
    isMoveHintKey,
    NO_HINT,
    toggleHint,
    visibleHint,
} from '../logic/moveHint';
import { type Move, movesOf } from '../logic/moves';
import { applyMove, type GameState, newGame } from '../logic/rules';
import {
    BOARD_SIZE,
    CELL,
    CPU_THINK_MS,
    FLIP_FLASH_MS,
    FONT_BUTTON,
    FONT_MAIN,
    FONT_PIECE,
    FONT_SUB,
    PIECE_SIZE,
    POP_MS,
    RESULT_DELAY_MS,
    STONE_BORDER,
} from '../params';
import { addLabel, applyScreenSize, COLOR, onKeyDown, RotateGuard, SceneExit, screenSizeChanged, UI_FONT } from './ui';

const KANJI: Record<string, readonly [string, string]> = {
    K: ['王', '王'],
    R: ['飛', '竜'],
    B: ['角', '馬'],
    G: ['金', '金'],
    S: ['銀', '全'],
    N: ['桂', '圭'],
    L: ['香', '杏'],
    P: ['歩', 'と'],
};

const PIECE_HALF = PIECE_SIZE / 2;
// A stone's outer size (border included) is PIECE_SIZE, like a piece's picture.
const STONE_RADIUS = PIECE_SIZE / 2 - STONE_BORDER / 2;

/** The most recent move, kept for the frame around it and the flip flash. */
interface LastMove {
    from: Cell | null;
    to: Cell;
    flips: Cell[];
}

/** What a rebuild of the Scene (a new logical size mid-game) carries over. */
interface Snapshot {
    state: GameState;
    last: LastMove | null;
    ix: Interaction;
    cursor: Cell | null;
    keyboardUsed: boolean;
    promoteFocus: boolean;
    record: Move[];
    hint: HintState;
}

interface GameData {
    /** Present when the Scene is rebuilt at a new logical size mid-game. */
    resume?: Snapshot;
}

// The pop sits above the pieces and their kanji, below the last-move frames (docs/spec.md "描画の重なり").
// The hint frames sit above the cursor, below the danger marks ([ヒント](spec/move-hint.md)).
const DEPTH = { board: 0, kanji: 1, pop: 1.5, frames: 2, flash: 3, top: 4, hint: 4.25, hintBadge: 4.3, danger: 4.5, hud: 5 } as const;

/** One reusable picture of a piece (or a stone) that scales for the pop. */
interface PopSprite {
    box: GameObjects.Container;
    g: GameObjects.Graphics;
    label: GameObjects.Text;
}

export class Game extends Scene {
    private state!: GameState;
    private last: LastMove | null = null;
    /** Every move played so far, in order: the record that Result writes out (it is not part of GameState). */
    private record: Move[] = [];
    private ix: Interaction = IDLE;
    /** The keyboard cursor on the board; null until an arrow key moves it (and again after a pointer press). */
    private cursor: Cell | null = null;
    /** Whether the last input was a key (the focus ring on the promotion buttons is for a keyboard player). */
    private keyboardUsed = false;
    /** Keyboard focus among the two promotion buttons: true = 成る. */
    private promoteFocus = true;
    /** Whose move it is now, or that the game has ended (board input is only taken on `idle`). */
    private flow: Flow = 'idle';
    /** The danger hint's ON/OFF, kept for the lifetime of the page (default off). */
    private dangerOn = false;
    /** The move hint (recommended move) shown on the board, or null. */
    private hint: HintState = NO_HINT;

    private layout!: GameLayout;
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private board!: GameObjects.Graphics;
    private frames!: GameObjects.Graphics;
    private flash!: GameObjects.Graphics;
    private top!: GameObjects.Graphics;
    private hintLayer!: GameObjects.Graphics;
    private danger!: GameObjects.Graphics;
    private actions!: GameObjects.Graphics;
    private kanji: GameObjects.Text[][] = [];
    private pops: PopSprite[] = [];
    private hud: GameObjects.Text[] = [];
    private stoneLabel!: GameObjects.Text;
    private promoteLabel!: GameObjects.Text;
    private keepLabel!: GameObjects.Text;
    private endLabel!: GameObjects.Text;
    private dangerLabel!: GameObjects.Text;
    private hintLabel!: GameObjects.Text;
    private hintBadge!: GameObjects.Text;

    constructor() {
        super('Game');
    }

    init(data: GameData) {
        this.state = data.resume?.state ?? newGame();
        this.last = data.resume?.last ?? null;
        this.record = data.resume?.record ?? [];
        this.ix = data.resume?.ix ?? IDLE;
        this.cursor = data.resume?.cursor ?? null;
        this.keyboardUsed = data.resume?.keyboardUsed ?? false;
        this.promoteFocus = data.resume?.promoteFocus ?? true;
        this.hint = data.resume?.hint ?? NO_HINT;
        this.flow = 'idle';
    }

    create() {
        const { height } = applyScreenSize(this);
        this.dangerOn = parseDangerHint(this.registry.get(DANGER_HINT_KEY));
        this.layout = gameLayout(height);
        this.createObjects();
        this.guard = new RotateGuard(this, () => this.render());
        this.exit = new SceneExit(this);
        this.input.on('pointerdown', this.onPointer, this);
        this.events.once('shutdown', () => this.input.off('pointerdown', this.onPointer, this));
        onKeyDown(this, (key) => this.onKey(key));
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));
        this.render();
        this.afterMove();

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Game' },
                phase: { get: () => (this.flow === 'idle' ? this.ix.phase : this.flow) },
                plies: { get: () => this.state.plies },
                recorded: { get: () => this.record.length },
                turn: { get: () => this.state.turn },
                outcome: { get: () => this.state.outcome },
                stock: { get: () => this.state.stock },
                guard: { get: () => this.guard.active },
                level: { get: () => parseLevel(this.registry.get(CPU_LEVEL_KEY)) },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                cellCenter: {
                    value: (x: number, y: number) => {
                        const o = cellOrigin(this.layout, { x, y });
                        return { x: o.x + CELL / 2, y: o.y + CELL / 2 };
                    },
                },
                stoneButton: { get: () => rectCenter(this.layout.stone) },
                stoneLabel: {
                    get: () => ({
                        text: this.stoneLabel.text,
                        width: this.stoneLabel.width,
                        left: this.stoneLabel.x - this.stoneLabel.width / 2,
                        right: this.stoneLabel.x + this.stoneLabel.width / 2,
                        buttonLeft: this.layout.stone.x,
                        buttonRight: this.layout.stone.x + this.layout.stone.w,
                    }),
                },
                promoteButtons: { get: () => ({ yes: rectCenter(this.layout.promote), no: rectCenter(this.layout.keep) }) },
                dangerHint: { get: () => this.dangerOn },
                dangerButton: { get: () => rectCenter(this.layout.danger) },
                dangerMarks: { get: () => dangerOverlay(this.state, this.ix, this.dangerOn) },
                hint: { get: () => visibleHint(this.hint, this.state, this.ix) },
                hintButton: { get: () => rectCenter(this.layout.hint) },
                // How many pieces are popping now, and the largest scale among them (1 when none).
                popping: { get: () => this.pops.filter((s) => s.box.visible).length },
                popScale: { get: () => Math.max(1, ...this.pops.filter((s) => s.box.visible).map((s) => s.box.scale)) },
                moves: {
                    // Read-only: the legal moves of the piece at (x, y), so a QA script can pick a move to play.
                    value: (x: number, y: number) =>
                        movesOf(this.state.board, x, y).map((m) => ({ x: m.to.x, y: m.to.y, promote: m.promote })),
                },
                piece: {
                    value: (x: number, y: number) => {
                        const p = this.state.board[y][x];
                        return p ? { kind: p.kind, promoted: p.promoted, owner: p.owner } : null;
                    },
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    // --- objects -------------------------------------------------------------------------------------------

    private createObjects() {
        const l = this.layout;
        this.board = this.add.graphics().setDepth(DEPTH.board);
        this.frames = this.add.graphics().setDepth(DEPTH.frames);
        this.flash = this.add.graphics().setDepth(DEPTH.flash);
        this.top = this.add.graphics().setDepth(DEPTH.top);
        this.hintLayer = this.add.graphics().setDepth(DEPTH.hint);
        this.danger = this.add.graphics().setDepth(DEPTH.danger);
        this.actions = this.add.graphics().setDepth(DEPTH.hud);
        this.kanji = [];
        this.pops = [];
        for (let y = 0; y < BOARD_SIZE; y++) {
            const row: GameObjects.Text[] = [];
            for (let x = 0; x < BOARD_SIZE; x++) {
                const o = cellOrigin(l, { x, y });
                row.push(
                    this.add
                        .text(o.x + CELL / 2, o.y + CELL / 2, '', { fontFamily: UI_FONT, fontSize: `${FONT_PIECE}px` })
                        .setOrigin(0.5)
                        .setDepth(DEPTH.kanji)
                        .setVisible(false),
                );
            }
            this.kanji.push(row);
        }
        const cx = l.boardX + (CELL * BOARD_SIZE) / 2;
        this.hud = l.hudY.map((y, i) => addLabel(this, cx, y, '', FONT_MAIN, i === 0 ? COLOR.text : COLOR.sub).setDepth(DEPTH.hud));
        const stone = rectCenter(l.stone);
        this.stoneLabel = addLabel(this, stone.x, stone.y, '', FONT_BUTTON).setDepth(DEPTH.hud);
        const yes = rectCenter(l.promote);
        const no = rectCenter(l.keep);
        this.promoteLabel = addLabel(this, yes.x, yes.y, '成る', FONT_BUTTON).setDepth(DEPTH.hud);
        this.keepLabel = addLabel(this, no.x, no.y, '成らない', FONT_BUTTON).setDepth(DEPTH.hud);
        this.endLabel = addLabel(this, cx, stone.y, '', FONT_BUTTON, COLOR.accent).setDepth(DEPTH.hud);
        const danger = rectCenter(l.danger);
        this.dangerLabel = addLabel(this, danger.x, danger.y, '危険表示', FONT_BUTTON).setDepth(DEPTH.hud);
        const hint = rectCenter(l.hint);
        this.hintLabel = addLabel(this, hint.x, hint.y, 'ヒント', FONT_BUTTON).setDepth(DEPTH.hud);
        this.hintBadge = addLabel(this, 0, 0, '', FONT_SUB).setDepth(DEPTH.hintBadge).setVisible(false);
    }

    // --- input ---------------------------------------------------------------------------------------------

    private accepting(): boolean {
        return acceptsBoardInput(this.flow, this.guard.active);
    }

    private view() {
        return { board: this.state.board, stock: this.state.stock[0] };
    }

    private onPointer(p: PhaserInput.Pointer) {
        if (!p.wasTouch && !p.leftButtonDown()) return; // only the left mouse button or a touch plays
        const l = this.layout;
        if (
            !this.guard.active &&
            this.flow !== 'ended' &&
            this.ix.phase !== 'promote' &&
            rectContains(l.danger, p.x, p.y)
        ) {
            this.cursor = null;
            this.keyboardUsed = false;
            this.toggleDanger();
            return;
        }
        if (this.accepting() && this.ix.phase !== 'promote' && rectContains(l.hint, p.x, p.y)) {
            this.cursor = null;
            this.keyboardUsed = false;
            this.pressHint();
            return;
        }
        if (!this.accepting()) return;
        this.cursor = null;
        this.keyboardUsed = false;
        if (this.ix.phase === 'promote') {
            if (rectContains(l.promote, p.x, p.y)) this.apply({ kind: 'choose', promote: true });
            else if (rectContains(l.keep, p.x, p.y)) this.apply({ kind: 'choose', promote: false });
            else this.apply({ kind: 'away' });
            return;
        }
        if (rectContains(l.stone, p.x, p.y)) {
            this.apply({ kind: 'stone' });
            return;
        }
        const cell = cellAt(l, p.x, p.y);
        this.apply(cell ? { kind: 'cell', cell } : { kind: 'away' });
    }

    private onKey(key: string) {
        if (!this.guard.active && this.flow !== 'ended' && this.ix.phase !== 'promote' && isDangerHintKey(key)) {
            this.keyboardUsed = true;
            this.toggleDanger();
            return;
        }
        if (!this.guard.active && this.flow === 'idle' && this.ix.phase !== 'promote' && isMoveHintKey(key)) {
            this.keyboardUsed = true;
            this.pressHint();
            return;
        }
        if (!this.accepting()) return;
        this.keyboardUsed = true;
        const arrows: Record<string, readonly [number, number]> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
        };
        const dir = arrows[key];
        if (dir) {
            if (this.ix.phase === 'promote') {
                if (dir[0] !== 0) this.promoteFocus = !this.promoteFocus;
            } else {
                this.cursor = moveCursor(this.cursor, dir[0], dir[1]);
            }
            this.render();
        } else if (key === 'Enter' || key === ' ') {
            if (this.ix.phase === 'promote') {
                this.apply({ kind: 'choose', promote: this.promoteFocus });
            } else if (this.cursor === null) {
                // Like the first arrow key: only show the cursor, select nothing yet.
                this.cursor = showCursor();
                this.render();
            } else {
                this.apply({ kind: 'cell', cell: this.cursor });
            }
        } else if (key === 'Escape') {
            this.apply({ kind: 'cancel' });
        } else if (key === 's' || key === 'S') {
            this.apply({ kind: 'stone' });
        }
    }

    private toggleDanger() {
        this.dangerOn = !this.dangerOn;
        this.registry.set(DANGER_HINT_KEY, this.dangerOn);
        this.render();
    }

    private pressHint() {
        this.hint = toggleHint(this.hint, this.state, this.ix);
        this.render();
    }

    private apply(input: Input) {
        const { next, commit } = step(this.ix, input, this.view());
        this.ix = next;
        this.promoteFocus = true;
        if (commit) this.play(commit);
        else this.render();
    }

    private onResize() {
        // Rebuild at the new logical size, keeping the game in progress.
        if (screenSizeChanged(this)) {
            const { state, last, ix, cursor, keyboardUsed, promoteFocus, record, hint } = this;
            this.exit.to('Game', { resume: { state, last, ix, cursor, keyboardUsed, promoteFocus, record, hint } });
        }
    }

    // --- game flow -----------------------------------------------------------------------------------------

    private play(move: Move) {
        const result = applyMove(this.state, move);
        this.state = result.state;
        this.record.push(move);
        this.last = { from: move.from, to: move.to, flips: result.flips };
        this.ix = IDLE;
        this.hint = hintAfterMove(this.hint);
        this.render();
        this.startFlash(result.flips);
        this.startPop(move.to, result.flips);
        this.afterMove();
    }

    /** Decides what comes next: the end, the CPU's move, or the player's turn. */
    private afterMove() {
        this.flow = flowAfter(this.state);
        this.render();
        if (this.flow === 'ended') {
            this.time.delayedCall(RESULT_DELAY_MS, () => this.exit.to('Result', { state: this.state, record: this.record }));
        } else if (this.flow === 'cpu') {
            this.time.delayedCall(CPU_THINK_MS, () => this.cpuTurn());
        }
    }

    private cpuTurn() {
        const move = chooseMove(this.state, Math.random, parseLevel(this.registry.get(CPU_LEVEL_KEY)));
        if (move) this.play(move);
    }

    private startFlash(cells: Cell[]) {
        this.tweens.killTweensOf(this.flash);
        this.flash.clear();
        if (cells.length === 0) return;
        this.flash.fillStyle(0xffffff, 0.6);
        for (const c of cells) {
            const o = cellOrigin(this.layout, c);
            this.flash.fillRect(o.x, o.y, CELL - 1, CELL - 1);
        }
        this.flash.setAlpha(1);
        this.tweens.add({
            targets: this.flash,
            alpha: 0,
            duration: FLIP_FLASH_MS,
            onComplete: () => this.flash.clear(),
        });
    }

    /** The pop of the moved piece and every flipped piece: out to the peak and back over POP_MS. */
    private startPop(to: Cell, flips: Cell[]) {
        // A new move cuts the previous pop short.
        for (const s of this.pops) {
            this.tweens.killTweensOf(s.box);
            s.box.setVisible(false);
        }
        popTargets(to, flips).forEach((target, i) => {
            const sprite = this.popSprite(i);
            const piece = this.state.board[target.cell.y][target.cell.x];
            if (!piece) return;
            const o = cellOrigin(this.layout, target.cell);
            sprite.g.clear();
            this.paintPiece(sprite.g, sprite.label, piece, 0, 0);
            sprite.box.setPosition(o.x + CELL / 2, o.y + CELL / 2).setScale(1).setVisible(true);
            this.tweens.add({
                targets: sprite.box,
                scale: target.scale,
                duration: POP_MS / 2,
                yoyo: true,
                ease: 'Sine.easeOut',
                onComplete: () => sprite.box.setVisible(false),
            });
        });
    }

    /** The i-th pop picture, created the first time it is needed and reused after that. */
    private popSprite(i: number): PopSprite {
        let sprite = this.pops[i];
        if (!sprite) {
            const g = this.add.graphics();
            const label = this.add.text(0, 0, '', { fontFamily: UI_FONT, fontSize: `${FONT_PIECE}px` }).setOrigin(0.5);
            const box = this.add.container(0, 0, [g, label]).setDepth(DEPTH.pop).setVisible(false);
            sprite = { box, g, label };
            this.pops[i] = sprite;
        }
        return sprite;
    }

    // --- drawing -------------------------------------------------------------------------------------------

    private render() {
        this.drawBoard();
        this.drawFrames();
        this.drawHint();
        this.drawDanger();
        this.drawHud();
        this.drawActions();
    }

    /** The recommended move: purple frames on the origin and destination (or the drop cell) and a promote badge. */
    private drawHint() {
        const g = this.hintLayer;
        g.clear();
        this.hintBadge.setVisible(false);
        const move = visibleHint(this.hint, this.state, this.ix);
        if (!move) return;
        if (move.from) this.hintFrame(move.from);
        this.hintFrame(move.to);
        if (!hasPromoteChoice(this.state, move)) return;
        const o = cellOrigin(this.layout, move.to);
        const w = move.promote ? 24 : 42;
        const h = 24;
        g.fillStyle(COLOR.hintButton, 1);
        g.fillRoundedRect(o.x + 4, o.y + 4, w, h, 5);
        g.lineStyle(2, COLOR.hintFrame, 1);
        g.strokeRoundedRect(o.x + 4, o.y + 4, w, h, 5);
        this.hintBadge
            .setText(move.promote ? '成' : '不成')
            .setPosition(o.x + 4 + w / 2, o.y + 4 + h / 2)
            .setVisible(true);
    }

    private hintFrame(c: Cell) {
        const o = cellOrigin(this.layout, c);
        this.hintLayer.lineStyle(4, COLOR.hintMark, 1);
        this.hintLayer.strokeRect(o.x + 2, o.y + 2, CELL - 5, CELL - 5);
    }

    private drawBoard() {
        const g = this.board;
        g.clear();
        const ix = this.ix;
        const highlights = new Set<number>();
        for (const m of ix.targets) highlights.add(m.to.y * BOARD_SIZE + m.to.x);
        if (ix.phase === 'promote') highlights.add(ix.pending[0].to.y * BOARD_SIZE + ix.pending[0].to.x);
        for (let y = 0; y < BOARD_SIZE; y++) {
            for (let x = 0; x < BOARD_SIZE; x++) {
                const o = cellOrigin(this.layout, { x, y });
                const isFrom = ix.from !== null && ix.from.x === x && ix.from.y === y;
                const color = isFrom ? COLOR.selected : highlights.has(y * BOARD_SIZE + x) ? COLOR.target : COLOR.board;
                g.fillStyle(color, 1);
                g.fillRect(o.x, o.y, CELL - 1, CELL - 1);
                const piece = this.state.board[y][x];
                if (piece) this.paintPiece(g, this.kanji[y][x], piece, o.x + CELL / 2, o.y + CELL / 2);
                else this.kanji[y][x].setVisible(false);
            }
        }
    }

    /** Draws a piece (or a stone) centred at (cx, cy) on `g`; its kanji goes on `label`. */
    private paintPiece(g: GameObjects.Graphics, label: GameObjects.Text, p: Piece, cx: number, cy: number) {
        g.fillStyle(p.owner === 0 ? COLOR.player : COLOR.cpu, 1);
        if (p.kind === 'O') {
            g.fillCircle(cx, cy, STONE_RADIUS);
            g.lineStyle(STONE_BORDER, 0xffffff, 1);
            g.strokeCircle(cx, cy, STONE_RADIUS);
            label.setVisible(false);
            return;
        }
        g.fillRoundedRect(cx - PIECE_HALF, cy - PIECE_HALF, PIECE_HALF * 2, PIECE_HALF * 2, 6);
        label
            .setText(KANJI[p.kind][p.promoted ? 1 : 0])
            .setColor(p.promoted ? '#ffd0d0' : '#ffffff')
            .setAngle(p.owner === 0 ? 0 : 180)
            .setVisible(true);
    }

    private frameCell(g: GameObjects.Graphics, c: Cell, color: number, width: number) {
        const o = cellOrigin(this.layout, c);
        g.lineStyle(width, color, 1);
        g.strokeRect(o.x + 1, o.y + 1, CELL - 3, CELL - 3);
    }

    private drawFrames() {
        this.frames.clear();
        this.top.clear();
        if (this.last) {
            if (this.last.from) this.frameCell(this.frames, this.last.from, COLOR.lastMove, 3);
            this.frameCell(this.frames, this.last.to, COLOR.lastMove, 3);
        }
        const king = this.state.outcome?.kingCell;
        if (king) this.frameCell(this.top, king, COLOR.kingFrame, 4);
        if (this.cursor && this.accepting()) this.frameCell(this.top, this.cursor, COLOR.cursor, 3);
    }

    private drawDanger() {
        const g = this.danger;
        g.clear();
        const overlay = dangerOverlay(this.state, this.ix, this.dangerOn);
        for (const d of overlay.cells) this.drawDangerMark(g, d.cell, d.king);
        for (const w of overlay.destinations) this.drawDangerMark(g, w.to, w.king);
    }

    /** A badge in the top-right corner of `cell`: a red cross for the king, an amber triangle for a piece. */
    private drawDangerMark(g: GameObjects.Graphics, cell: Cell, king: boolean) {
        const o = cellOrigin(this.layout, cell);
        const cx = o.x + CELL - 14;
        const cy = o.y + 14;
        if (king) {
            const r = 8;
            g.lineStyle(7, 0xffffff, 1);
            g.lineBetween(cx - r, cy - r, cx + r, cy + r);
            g.lineBetween(cx - r, cy + r, cx + r, cy - r);
            g.lineStyle(4, COLOR.dangerKing, 1);
            g.lineBetween(cx - r, cy - r, cx + r, cy + r);
            g.lineBetween(cx - r, cy + r, cx + r, cy - r);
            return;
        }
        g.fillStyle(0xffffff, 1);
        g.fillTriangle(cx, cy - 10, cx - 10, cy + 8, cx + 10, cy + 8);
        g.fillStyle(COLOR.dangerPiece, 1);
        g.lineStyle(2, COLOR.dangerEdge, 1);
        g.fillTriangle(cx, cy - 6, cx - 7, cy + 6, cx + 7, cy + 6);
        g.strokeTriangle(cx, cy - 6, cx - 7, cy + 6, cx + 7, cy + 6);
    }

    private drawHud() {
        const lines = hudLines(this.state);
        this.hud[0].setText(lines.pieces);
        this.hud[1].setText(lines.turn).setColor(lines.turnHighlight ? COLOR.accent : COLOR.sub);
        this.hud[2].setText(lines.stones);
    }

    private drawActions() {
        const g = this.actions;
        g.clear();
        const ended = this.state.outcome !== null;
        const promoting = !ended && this.ix.phase === 'promote';
        this.endLabel.setVisible(ended);
        this.promoteLabel.setVisible(promoting);
        this.keepLabel.setVisible(promoting);
        this.stoneLabel.setVisible(!ended && !promoting);
        this.dangerLabel.setVisible(!ended && !promoting);
        this.hintLabel.setVisible(!ended && !promoting);
        if (ended) {
            this.endLabel.setText(endMessage(this.state.outcome!));
        } else if (promoting) {
            this.drawButton(g, this.layout.promote, COLOR.button, this.promoteFocus && this.cursorFocus());
            this.drawButton(g, this.layout.keep, COLOR.button, !this.promoteFocus && this.cursorFocus());
        } else {
            const enabled = this.accepting() && stoneEnabled(this.view());
            this.drawButton(g, this.layout.stone, enabled ? COLOR.button : COLOR.buttonDim, false);
            this.stoneLabel
                .setText(stoneButtonLabel(this.state.stock[0], this.ix.phase === 'stone'))
                .setColor(enabled ? COLOR.text : COLOR.dim);
            this.drawDangerButton(g);
            this.drawHintButton(g);
        }
    }

    /** The recommended-move toggle: purple with a bright frame while shown, dim when it cannot be pressed. */
    private drawHintButton(g: GameObjects.Graphics) {
        const r = this.layout.hint;
        const enabled = hintEnabled(this.state, this.ix) && !this.guard.active;
        const on = enabled && this.hint !== NO_HINT;
        g.fillStyle(on ? COLOR.hintButton : COLOR.buttonDim, 1);
        g.fillRect(r.x, r.y, r.w, r.h);
        g.lineStyle(on ? 4 : 3, on ? COLOR.hintFrame : enabled ? 0xffffff : COLOR.disabled, 1);
        g.strokeRect(r.x, r.y, r.w, r.h);
        this.hintLabel.setColor(on ? COLOR.text : enabled ? COLOR.sub : COLOR.dim);
    }

    /** The danger hint toggle: dark with a white frame while off, blue with a yellow frame while on. */
    private drawDangerButton(g: GameObjects.Graphics) {
        const r = this.layout.danger;
        const on = this.dangerOn;
        g.fillStyle(on ? COLOR.button : COLOR.buttonDim, 1);
        g.fillRect(r.x, r.y, r.w, r.h);
        g.lineStyle(on ? 4 : 3, on ? COLOR.accentFrame : 0xffffff, 1);
        g.strokeRect(r.x, r.y, r.w, r.h);
        this.dangerLabel.setColor(on ? COLOR.text : COLOR.sub);
    }

    /** The focus ring on the promotion buttons only matters to a keyboard player. */
    private cursorFocus(): boolean {
        return this.keyboardUsed;
    }

    private drawButton(g: GameObjects.Graphics, r: Rect, fill: number, focused: boolean) {
        g.fillStyle(fill, 1);
        g.fillRect(r.x, r.y, r.w, r.h);
        g.lineStyle(focused ? 5 : 3, focused ? COLOR.cursor : 0xffffff, 1);
        g.strokeRect(r.x, r.y, r.w, r.h);
    }
}
