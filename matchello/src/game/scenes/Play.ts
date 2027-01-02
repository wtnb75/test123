import { onKeyDown } from 'input';
import { GameObjects, Input, Scene, Tweens } from 'phaser';
import { SceneExit } from 'scene';
import { isBoardSize, readBoardSize } from '../logic/boardSize';
import { chooseCpuMove } from '../logic/cpu';
import { isCpuLevel, readCpuLevel } from '../logic/cpuLevel';
import { acceptsInput, cpuToMove, fingerFor, fingerTiming, Guided, resolveRelease } from '../logic/interaction';
import {
    BOARD_LEFT, BOARD_PIXELS, cellAt, cellCenter, cellScaleOf, cellSizeOf, COUNT_BUMP_SCALE, FINGER_LIFT, HINTS, HUD, PASS, PLAYERS, playLayout,
    PULSE_SCALE, PlayLayout, RESULT, TURN_RING, USED_MARK_INSET, USED_SLASH,
} from '../logic/layout';
import { resultFor } from '../logic/result';
import {
    applyMove, BLACK, Board, changedCounts, Color, count, EMPTY, initialState, legalMoves, Move, Outcome, State, WHITE,
} from '../logic/rules';
import { readTwoPlayers } from '../logic/twoPlayers';
import {
    type BoardSize, COUNT_BUMP_MS, CPU_DELAY_MS, type CpuLevel, FINGER_MS, FINGER_REPEAT_DELAY_MS, FLIP_MS, MOVE_MS, PASS_FADE_MS,
    PASS_HOLD_MS, PULSE_MS, RESULT_FADE_MS, RETRY_KEY_GUARD_MS, SCREEN_WIDTH, STONE_POP_MS,
} from '../params';
import {
    ACCENT, addButton, addFinger, addLabel, addRotateOverlay, addStone, applyScreenSize, drawArrows, drawChip,
    drawPerson, Overlay,
    STONE_COLORS,
} from './ui';

const STONE_RADIUS_RATIO = 0.4;
const DEPTH = { stone: 1, used: 2, hint: 3, finger: 4, pass: 5 };

export class Play extends Scene {
    private state!: State;
    private size!: BoardSize;
    private level!: CpuLevel;
    private twoPlayers = false;
    private cellSize = 0;
    private cellScale = 1;
    private moves: Move[] = [];
    private layout!: PlayLayout;
    private overlay!: Overlay;
    private exit!: SceneExit;
    private guided!: Guided;
    private busy = false;
    private selected: number | null = null;
    private press: { pointer: Input.Pointer; cell: number | null } | null = null;
    private stones: GameObjects.Arc[] = [];
    private icons!: Record<Color, GameObjects.Arc>;
    private counts!: Record<Color, GameObjects.Text>;
    private usedFloor!: GameObjects.Graphics;
    private usedMarks!: GameObjects.Graphics;
    private turnRing!: GameObjects.Graphics;
    private shownBoard: Board | null = null;
    private hints!: GameObjects.Graphics;
    private finger: GameObjects.Graphics | null = null;
    private pass: GameObjects.Container | null = null;

    constructor() {
        super('Play');
    }

    create(data: { size?: unknown; level?: unknown; two?: unknown } = {}) {
        const screen = applyScreenSize(this);
        this.layout = playLayout(screen.height);
        this.size = isBoardSize(data.size) ? data.size : readBoardSize();
        this.level = isCpuLevel(data.level) ? data.level : readCpuLevel();
        this.twoPlayers = typeof data.two === 'boolean' ? data.two : readTwoPlayers();
        this.cellSize = cellSizeOf(this.size);
        this.cellScale = cellScaleOf(this.size);
        this.state = initialState(this.size);
        this.exit = new SceneExit(this);
        this.guided = { swap: false, place: false };
        this.busy = false;
        this.selected = null;
        this.press = null;
        this.finger = null;
        this.pass = null;
        this.shownBoard = null;

        this.createHud();
        this.createBoard();
        this.overlay = addRotateOverlay(this, screen);

        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointerup', this.onUp, this);
        this.input.on('pointerupoutside', this.onUpOutside, this);
        this.events.once('shutdown', () => {
            this.input.off('pointerdown', this.onDown, this);
            this.input.off('pointerup', this.onUp, this);
            this.input.off('pointerupoutside', this.onUpOutside, this);
        });
        this.proceed();

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Play' },
                state: { get: () => this.state },
                busy: { get: () => this.busy },
                moves: { get: () => this.moves },
                cells: { get: () => this.state.board.map((_, i) => cellCenter(this.layout, i, this.size)) },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private createHud() {
        const y = this.layout.hudY;
        this.turnRing = this.add.graphics();
        const players = this.add.graphics();
        drawPerson(players, PLAYERS.personX, y, PLAYERS.size);
        if (this.twoPlayers) drawPerson(players, PLAYERS.cpuX, y, PLAYERS.size);
        else drawChip(players, PLAYERS.cpuX, y, PLAYERS.size);
        this.icons = {
            [BLACK]: addStone(this, HUD.blackIconX, y, HUD.iconRadius, BLACK),
            [WHITE]: addStone(this, HUD.whiteIconX, y, HUD.iconRadius, WHITE),
        };
        this.counts = {
            [BLACK]: addLabel(this, HUD.blackCountX, y, '', HUD.countFont).setOrigin(0, 0.5),
            [WHITE]: addLabel(this, HUD.whiteCountX, y, '', HUD.countFont).setOrigin(1, 0.5),
        };
    }

    private createBoard() {
        const top = this.layout.boardTop;
        this.add.rectangle(SCREEN_WIDTH / 2, top + BOARD_PIXELS / 2, BOARD_PIXELS, BOARD_PIXELS, 0x1f7a4d);
        const grid = this.add.graphics().lineStyle(2, 0x145235);
        for (let i = 0; i <= this.size; i++) {
            const offset = i * this.cellSize;
            grid.lineBetween(BOARD_LEFT + offset, top, BOARD_LEFT + offset, top + BOARD_PIXELS);
            grid.lineBetween(BOARD_LEFT, top + offset, BOARD_LEFT + BOARD_PIXELS, top + offset);
        }
        // Added after the grid and below the stones.
        this.usedFloor = this.add.graphics();
        this.stones = this.state.board.map((_, i) => {
            const { x, y } = cellCenter(this.layout, i, this.size);
            return addStone(this, x, y, this.cellSize * STONE_RADIUS_RATIO, BLACK).setDepth(DEPTH.stone);
        });
        this.usedMarks = this.add.graphics().setDepth(DEPTH.used);
        this.hints = this.add.graphics().setDepth(DEPTH.hint);
    }

    private canAct() {
        return acceptsInput(this.state, this.busy, this.overlay.visible, this.twoPlayers);
    }

    private onDown(pointer: Input.Pointer) {
        // Other pointers are ignored while one is held.
        if (this.press && this.press.pointer !== pointer && this.press.pointer.isDown) return;
        const accepted = this.canAct() && pointer.button === 0;
        this.press = accepted ? { pointer, cell: cellAt(this.layout, pointer.x, pointer.y, this.size) } : null;
    }

    private onUp(pointer: Input.Pointer) {
        const press = this.press;
        if (!press || press.pointer !== pointer) return;
        this.press = null;
        if (!this.canAct() || pointer.wasCanceled) return;
        const released = cellAt(this.layout, pointer.x, pointer.y, this.size);
        const { selected, move } = resolveRelease(this.moves, this.selected, press.cell, released);
        this.selected = selected;
        if (move) this.play(move);
        else this.drawHints();
    }

    private onUpOutside(pointer: Input.Pointer) {
        if (this.press?.pointer === pointer) this.press = null;
    }

    /** Shows the current state and lets the side to move act. */
    private proceed() {
        const { board, turn, used, result, passed } = this.state;
        this.busy = false;
        this.paint(board);
        const changed = this.shownBoard ? changedCounts(this.shownBoard, board) : [];
        this.shownBoard = board;
        this.moves = result ? [] : legalMoves(board, turn, used);
        this.counts[BLACK].setText(String(count(board, BLACK)));
        this.counts[WHITE].setText(String(count(board, WHITE)));
        changed.forEach((color) => this.bump(this.counts[color]));
        this.drawUsedMarks();
        this.pulse(result ? null : turn);
        if (result) {
            this.removePass();
            this.showResult(result);
            return;
        }
        if (passed) this.showPass(passed);
        if (cpuToMove(turn, this.twoPlayers)) {
            this.busy = true;
            this.time.delayedCall(CPU_DELAY_MS, () => this.play(chooseCpuMove(this.state, Math.random, this.level)));
        } else {
            this.drawHints();
            this.showFinger();
        }
    }

    private play(move: Move) {
        this.busy = true;
        this.selected = null;
        this.press = null;
        this.hints.clear();
        this.removeFinger();
        const outcome = applyMove(this.state, move);

        if (move.type === 'place') {
            this.flip(outcome);
            this.popIn(this.stones[move.at]);
            return;
        }
        const a = this.stones[move.from];
        const b = this.stones[move.to];
        const from = cellCenter(this.layout, move.from, this.size);
        const to = cellCenter(this.layout, move.to, this.size);
        this.tweens.add({ targets: a, x: to.x, y: to.y, duration: MOVE_MS });
        this.tweens.add({
            targets: b,
            x: from.x,
            y: from.y,
            duration: MOVE_MS,
            onComplete: () => {
                a.setPosition(from.x, from.y);
                b.setPosition(to.x, to.y);
                this.flip(outcome);
            },
        });
    }

    private flip({ state, moved, flips }: Outcome) {
        this.paint(moved);
        this.tweens.add({
            targets: flips.map((i) => this.stones[i]),
            scaleX: 0,
            duration: FLIP_MS / 2,
            yoyo: true,
            onYoyo: (_tween: Tweens.Tween, stone: GameObjects.Arc) => {
                this.colour(stone, state.board[this.stones.indexOf(stone)] as Color);
            },
            onComplete: () => {
                this.state = state;
                this.proceed();
            },
        });
    }

    private popIn(stone: GameObjects.Arc) {
        this.tweens.add({ targets: stone.setScale(0), scale: 1, duration: STONE_POP_MS });
    }

    private bump(label: GameObjects.Text) {
        this.tweens.killTweensOf(label);
        this.tweens.add({ targets: label.setScale(COUNT_BUMP_SCALE), scale: 1, duration: COUNT_BUMP_MS });
    }

    private colour(stone: GameObjects.Arc, color: Color) {
        stone.setFillStyle(STONE_COLORS[color]);
        stone.isStroked = color === BLACK;
    }

    private paint(board: Board) {
        board.forEach((cell, i) => {
            const stone = this.stones[i].setVisible(cell !== EMPTY);
            if (cell !== EMPTY) this.colour(stone, cell);
        });
    }

    private pulse(turn: Color | null) {
        const icons = Object.values(this.icons);
        this.tweens.killTweensOf(icons);
        icons.forEach((icon) => icon.setScale(1));
        const ring = this.turnRing.clear();
        if (turn === null) return;
        const { x, y } = this.icons[turn];
        ring.lineStyle(TURN_RING.width, ACCENT, 1).strokeCircle(x, y, TURN_RING.radius);
        this.tweens.add({ targets: this.icons[turn], scale: PULSE_SCALE, duration: PULSE_MS, yoyo: true, repeat: -1 });
    }

    private drawHints() {
        const g = this.hints.clear();
        const s = this.cellScale;
        for (const move of this.moves) {
            if (move.type === 'place') {
                const { x, y } = cellCenter(this.layout, move.at, this.size);
                g.fillStyle(0xffffff, 0.7).fillCircle(x, y, HINTS.placeRadius * s);
                continue;
            }
            const a = cellCenter(this.layout, move.from, this.size);
            const b = cellCenter(this.layout, move.to, this.size);
            const x = (a.x + b.x) / 2;
            const y = (a.y + b.y) / 2;
            g.fillStyle(ACCENT, 1).fillCircle(x, y, HINTS.swapRadius * s);
            g.fillStyle(0x111111, 1);
            drawArrows(g, x, y, HINTS.arrowReach * s, a.x === b.x);
            if (this.selected === move.from || this.selected === move.to) {
                g.lineStyle(HINTS.selectWidth * s, ACCENT, 1);
                g.strokeCircle(a.x, a.y, this.cellSize * HINTS.selectRadiusRatio);
                g.strokeCircle(b.x, b.y, this.cellSize * HINTS.selectRadiusRatio);
            }
        }
    }

    /** A darkened floor and a red slash on every cell that can no longer be swapped. */
    private drawUsedMarks() {
        const floor = this.usedFloor.clear().fillStyle(0x10241c, 1);
        const g = this.usedMarks.clear();
        const s = this.cellScale;
        const half = (USED_SLASH.size * s) / 2;
        for (const cell of this.state.used) {
            const center = cellCenter(this.layout, cell, this.size);
            const left = center.x - this.cellSize / 2;
            const top = center.y - this.cellSize / 2;
            // Inside the grid lines.
            floor.fillRect(left + 1, top + 1, this.cellSize - 2, this.cellSize - 2);
            const x = left + USED_MARK_INSET * s;
            const y = top + USED_MARK_INSET * s;
            g.lineStyle((USED_SLASH.width + 4) * s, 0x111111, 1)
                .lineBetween(x - half - s, y + half + s, x + half + s, y - half - s);
            g.lineStyle(USED_SLASH.width * s, 0xff5a4f, 1).lineBetween(x - half, y + half, x + half, y - half);
        }
    }

    private showFinger() {
        const hint = fingerFor(this.moves, this.guided);
        if (!hint) return;
        this.guided[hint.type] = true;
        const start = cellCenter(this.layout, hint.type === 'swap' ? hint.from : hint.at, this.size);
        const end = hint.type === 'swap' ? cellCenter(this.layout, hint.to, this.size) : start;
        const lift = hint.type === 'swap' ? 0 : FINGER_LIFT * this.cellScale;
        this.finger = addFinger(this, start.x, start.y + lift).setDepth(DEPTH.finger);
        this.tweens.add({
            targets: this.finger,
            x: end.x,
            y: end.y,
            duration: FINGER_MS,
            repeat: -1,
            ...fingerTiming(hint.type, FINGER_REPEAT_DELAY_MS),
        });
    }

    private removeFinger() {
        if (!this.finger) return;
        this.tweens.killTweensOf(this.finger);
        this.finger.destroy();
        this.finger = null;
    }

    private showPass(side: Color) {
        this.removePass();
        const { panelWidth: w, panelHeight: h } = PASS;
        // A panel behind the notice, so that its stone is not taken for one on the board.
        const panel = this.add.graphics()
            .fillStyle(0x0d0f14, 0.85).fillRoundedRect(-w / 2, -h / 2, w, h, 18)
            .lineStyle(3, ACCENT, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 18);
        const icon = addStone(this, PASS.iconX, 0, PASS.iconRadius, side);
        const text = addLabel(this, PASS.textX, 0, 'PASS', PASS.font, '#ffc933').setStroke('#000000', 8);
        const y = this.layout.boardTop + BOARD_PIXELS / 2;
        this.pass = this.add.container(SCREEN_WIDTH / 2, y, [panel, icon, text]).setDepth(DEPTH.pass);
        this.tweens.add({
            targets: this.pass,
            alpha: 0,
            delay: PASS_HOLD_MS,
            duration: PASS_FADE_MS,
            onComplete: () => this.removePass(),
        });
    }

    private removePass() {
        if (!this.pass) return;
        this.tweens.killTweensOf(this.pass);
        this.pass.destroy();
        this.pass = null;
    }

    private showResult(result: Color | 'draw') {
        const y = this.layout.resultY;
        const shown = resultFor(result, this.twoPlayers);
        const label = shown.kind === 'stone'
            ? [
                addStone(this, RESULT.stoneX, y, RESULT.stoneRadius, shown.color),
                this.add.graphics().lineStyle(RESULT.ringWidth, ACCENT, 1)
                    .strokeCircle(RESULT.stoneX, y, RESULT.ringRadius),
                addLabel(this, RESULT.winX, y, shown.text, RESULT.font, '#ffc933'),
            ]
            : [addLabel(this, RESULT.labelRight, y, shown.text, RESULT.font).setOrigin(1, 0.5)];
        const shownAt = this.time.now;
        const retry = () => this.exit.to('Play', { size: this.size, level: this.level, two: this.twoPlayers });
        const toTitle = () => this.exit.to('Title');
        const button = { width: RESULT.buttonWidth, height: RESULT.buttonHeight, font: RESULT.font };
        const targets = [
            ...label,
            ...addButton(this, RESULT.titleX, y, button, 'TITLE', toTitle),
            ...addButton(this, RESULT.retryX, y, button, 'RETRY', retry),
        ];
        // Not 0: Phaser ignores input on a fully transparent object, and both buttons work from the start.
        targets.forEach((target) => (target as GameObjects.Text).setAlpha(0.01));
        this.tweens.add({ targets, alpha: 1, duration: RESULT_FADE_MS });
        onKeyDown(this, (key) => {
            const ready = !this.overlay.visible && this.time.now - shownAt >= RETRY_KEY_GUARD_MS;
            if (ready && (key === ' ' || key === 'Enter')) retry();
        });
    }
}
