// Throwaway prototype scene: HUD, board, input, hints and the CPU turn.
import { GameObjects, Input, Scene } from 'phaser';
import {
    applyMove, BLACK, chooseCpuMove, count, EMPTY, initialState, legalMoves, moveStones,
    Move, State, WHITE,
} from './logic';
import { PARAMS } from './params';

const N = PARAMS.boardSize;
const SIZE = PARAMS.cellSize;
const LEFT = (PARAMS.width - N * SIZE) / 2;
const COLORS = { [BLACK]: 0x111111, [WHITE]: 0xf4f4f4 };

const cellX = (at: number) => LEFT + (at % N) * SIZE + SIZE / 2;
const cellY = (at: number) => PARAMS.boardTop + Math.floor(at / N) * SIZE + SIZE / 2;

export class ProtoScene extends Scene {
    private state!: State;
    private moves: Move[] = [];
    private busy = false;
    private selected = -1;
    private pressed = -1;
    private stones: GameObjects.Arc[] = [];
    private hints!: GameObjects.Graphics;
    private turnIcons!: GameObjects.Arc[];
    private counts!: GameObjects.Text[];
    private usedMarks!: GameObjects.Graphics;
    private finger?: GameObjects.Text;
    private placeShown = false;
    private swapShown = false;

    constructor() {
        super('Proto');
    }

    create() {
        this.state = initialState();
        this.busy = false;
        this.selected = -1;
        this.pressed = -1;
        this.placeShown = false;
        this.swapShown = false;
        this.finger = undefined;

        this.turnIcons = [this.add.circle(90, 60, 30, COLORS[BLACK]), this.add.circle(450, 60, 30, COLORS[WHITE])];
        this.turnIcons[0].setStrokeStyle(3, 0x888888);
        const style = { fontSize: '40px', color: '#ffffff', fontFamily: 'sans-serif' };
        this.counts = [
            this.add.text(140, 60, '', style).setOrigin(0, 0.5),
            this.add.text(400, 60, '', style).setOrigin(1, 0.5),
        ];

        this.add.rectangle(PARAMS.width / 2, PARAMS.boardTop + (N * SIZE) / 2, N * SIZE, N * SIZE, 0x1f7a4d);
        const grid = this.add.graphics().lineStyle(2, 0x145235);
        for (let i = 0; i <= N; i++) {
            grid.lineBetween(LEFT + i * SIZE, PARAMS.boardTop, LEFT + i * SIZE, PARAMS.boardTop + N * SIZE);
            grid.lineBetween(LEFT, PARAMS.boardTop + i * SIZE, LEFT + N * SIZE, PARAMS.boardTop + i * SIZE);
        }
        this.stones = this.state.board.map((_, at) => this.add.circle(cellX(at), cellY(at), SIZE * 0.4, 0));
        this.usedMarks = this.add.graphics().setDepth(1);
        this.hints = this.add.graphics().setDepth(2);

        this.input.on('pointerdown', (p: Input.Pointer) => {
            this.pressed = this.cellAt(p);
        });
        this.input.on('pointerup', (p: Input.Pointer) => this.release(this.cellAt(p)));
        this.refresh();
    }

    private cellAt(p: Input.Pointer): number {
        const x = Math.floor((p.worldX - LEFT) / SIZE);
        const y = Math.floor((p.worldY - PARAMS.boardTop) / SIZE);
        return x >= 0 && x < N && y >= 0 && y < N ? y * N + x : -1;
    }

    private swapBetween(a: number, b: number): Move | undefined {
        return this.moves.find((m) => m.type === 'swap'
            && ((m.from === a && m.to === b) || (m.from === b && m.to === a)));
    }

    private release(at: number) {
        const from = this.pressed;
        this.pressed = -1;
        if (this.busy || this.state.over || this.state.turn !== BLACK || at < 0 || from < 0) return;

        // Drag onto a neighbour, or a second tap on the partner stone.
        const swap = from !== at ? this.swapBetween(from, at) : this.swapBetween(this.selected, at);
        const place = from === at ? this.moves.find((m) => m.type === 'place' && m.at === at) : undefined;
        const move = swap ?? place;
        if (move) {
            this.play(move);
            return;
        }
        const selectable = this.moves.some((m) => m.type === 'swap' && (m.from === at || m.to === at));
        this.selected = selectable && this.selected !== at ? at : -1;
        this.drawHints();
    }

    private play(move: Move) {
        this.busy = true;
        this.selected = -1;
        this.hints.clear();
        this.stopFinger();
        const me = this.state.turn;
        const before = this.state.board;
        const moved = moveStones(before, move, me);
        const { state, flips } = applyMove(this.state, move);

        const flip = () => {
            this.paint(moved);
            const targets = flips.map((p) => this.stones[p]);
            this.tweens.add({
                targets,
                scaleX: 0,
                duration: PARAMS.flipMs / 2,
                yoyo: true,
                // Both colours can flip in one swap, so take each colour from the resulting board.
                onYoyo: () => this.paint(state.board),
                onComplete: () => {
                    this.state = state;
                    this.busy = false;
                    this.refresh();
                },
            });
        };

        if (move.type === 'place') {
            flip();
            return;
        }
        const a = this.stones[move.from];
        const b = this.stones[move.to];
        this.tweens.add({ targets: a, x: b.x, y: b.y, duration: PARAMS.flipMs });
        this.tweens.add({
            targets: b,
            x: a.x,
            y: a.y,
            duration: PARAMS.flipMs,
            onComplete: () => {
                a.setPosition(cellX(move.from), cellY(move.from));
                b.setPosition(cellX(move.to), cellY(move.to));
                flip();
            },
        });
    }

    private paint(board: State['board']) {
        board.forEach((cell, at) => {
            const stone = this.stones[at].setVisible(cell !== EMPTY);
            if (cell !== EMPTY) stone.setFillStyle(COLORS[cell]);
        });
    }

    private refresh() {
        const { board, turn, over, passed } = this.state;
        this.paint(board);
        this.moves = over ? [] : legalMoves(board, turn, this.state.used);
        this.drawUsedMarks();
        this.counts[0].setText(String(count(board, BLACK)));
        this.counts[1].setText(String(count(board, WHITE)));
        this.tweens.killTweensOf(this.turnIcons);
        this.turnIcons.forEach((icon) => icon.setScale(1));
        if (over) {
            this.showResult();
            return;
        }
        this.tweens.add({ targets: this.turnIcons[turn - 1], scale: 1.25, duration: 500, yoyo: true, repeat: -1 });
        if (passed) this.showPass();
        if (turn === WHITE) {
            this.busy = true;
            this.time.delayedCall(PARAMS.cpuDelayMs, () => this.play(chooseCpuMove(this.state)));
        } else {
            this.drawHints();
            this.showFinger();
        }
    }

    // A crossed-out swap arrow in the corner of every cell that can no longer be swapped.
    private drawUsedMarks() {
        const g = this.usedMarks.clear();
        for (const at of this.state.used) {
            const x = cellX(at) - SIZE / 2 + 11;
            const y = cellY(at) - SIZE / 2 + 11;
            g.fillStyle(0x555b66, 1).fillCircle(x, y, 10);
            g.fillStyle(0xd0d4dc, 1);
            g.fillTriangle(x - 8, y, x - 2, y - 4, x - 2, y + 4);
            g.fillTriangle(x + 8, y, x + 2, y - 4, x + 2, y + 4);
            g.lineStyle(3, 0xff5a4f, 1).lineBetween(x - 7, y + 7, x + 7, y - 7);
        }
    }

    private drawHints() {
        const g = this.hints.clear();
        if (this.state.turn !== BLACK || this.busy) return;
        for (const move of this.moves) {
            if (move.type === 'place') {
                g.fillStyle(0xffffff, 0.45).fillCircle(cellX(move.at), cellY(move.at), 7);
                continue;
            }
            const x = (cellX(move.from) + cellX(move.to)) / 2;
            const y = (cellY(move.from) + cellY(move.to)) / 2;
            const horizontal = cellY(move.from) === cellY(move.to);
            const ux = horizontal ? 1 : 0;
            const uy = horizontal ? 0 : 1;
            g.fillStyle(0xffc933, 1).fillCircle(x, y, 13);
            for (const s of [1, -1]) {
                g.fillStyle(0x222222, 1).fillTriangle(
                    x + s * ux * 11, y + s * uy * 11,
                    x + s * ux * 2 + uy * 6, y + s * uy * 2 + ux * 6,
                    x + s * ux * 2 - uy * 6, y + s * uy * 2 - ux * 6,
                );
            }
            const partner = move.from === this.selected ? move.to : move.to === this.selected ? move.from : -1;
            if (partner >= 0) {
                g.lineStyle(4, 0xffc933, 1);
                g.strokeCircle(cellX(partner), cellY(partner), SIZE * 0.45);
                g.strokeCircle(cellX(this.selected), cellY(this.selected), SIZE * 0.45);
            }
        }
    }

    // Shows a finger the first time a placement and the first time a swap is possible.
    private showFinger() {
        const swap = this.moves.find((m) => m.type === 'swap');
        const place = this.moves.find((m) => m.type === 'place');
        let from: number;
        let to: number;
        if (swap && !this.swapShown) {
            this.swapShown = true;
            [from, to] = [swap.from, swap.to];
        } else if (place && !this.placeShown) {
            this.placeShown = true;
            [from, to] = [place.at, place.at];
        } else {
            return;
        }
        this.finger = this.add.text(cellX(from), cellY(from), '👆', { fontSize: '44px' })
            .setOrigin(0.5, 0).setDepth(3);
        this.tweens.add({
            targets: this.finger,
            x: cellX(to),
            y: cellY(to) + (from === to ? 14 : 0),
            duration: 700,
            yoyo: from === to,
            repeat: -1,
            repeatDelay: 300,
        });
    }

    private stopFinger() {
        if (!this.finger) return;
        this.tweens.killTweensOf(this.finger);
        this.finger.destroy();
        this.finger = undefined;
    }

    private showPass() {
        const text = this.add.text(270, 386, 'PASS', { fontSize: '64px', color: '#ffc933', fontStyle: 'bold' })
            .setOrigin(0.5).setDepth(4).setStroke('#000000', 8);
        this.tweens.add({ targets: text, alpha: 0, delay: 600, duration: 300, onComplete: () => text.destroy() });
    }

    private showResult() {
        const black = count(this.state.board, BLACK);
        const white = count(this.state.board, WHITE);
        const title = black > white ? 'YOU WIN' : black < white ? 'YOU LOSE' : 'DRAW';
        this.add.text(270, 668, title, { fontSize: '32px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(1, 0.5);
        const button = this.add.text(320, 668, 'RETRY', {
            fontSize: '32px', color: '#111111', backgroundColor: '#ffc933', padding: { x: 20, y: 14 },
        }).setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
        button.on('pointerup', () => this.scene.restart());
    }
}
