import { GameObjects, Input, Scene } from 'phaser';
import {
    applyMove, chooseCpuMove, CPU, isSwappable, legalMoves, Move, newState, other, Outcome, Owner, PLAYER, State,
} from './logic';
import { BOARD_SIZE, CLEAR_ANIM_MS, CPU_DELAY_MS, GAME_WIDTH, TURN_LIMIT, WIN_SCORE } from './params';

const CELL = 160;
const BOARD_X = (GAME_WIDTH - CELL * BOARD_SIZE) / 2;
const BOARD_Y = 240;
const CPU_Y = 110;
const PLAYER_Y = 830;
const COLORS: Record<Owner, number> = { [PLAYER]: 0x38bdf8, [CPU]: 0xfb7185 };

const cellX = (i: number) => BOARD_X + (i % BOARD_SIZE) * CELL + CELL / 2;
const cellY = (i: number) => BOARD_Y + Math.floor(i / BOARD_SIZE) * CELL + CELL / 2;

export class Play extends Scene {
    private state!: State;
    private layer!: GameObjects.Container;
    private stones = new Map<number, GameObjects.Graphics>();
    private busy = false;
    private selected: number | null = null;
    private pressed: number | null = null;
    private hasSwapped = false;
    /** Turn on which the swap finger first appeared; it is shown on that turn only. */
    private swapHintTurn: number | null = null;

    private first: Owner = PLAYER;

    constructor() {
        super('Play');
    }

    init(data: { first?: Owner }) {
        this.first = data.first ?? PLAYER;
    }

    create() {
        this.state = newState(this.first);
        this.busy = false;
        this.selected = null;
        this.pressed = null;
        this.hasSwapped = false;
        this.swapHintTurn = null;
        this.layer = this.add.container();
        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointermove', this.onMove, this);
        this.input.on('pointerup', this.onUp, this);
        this.events.once('shutdown', () => this.input.removeAllListeners());
        // Draws the board and lets the CPU start when it moves first.
        this.next();
    }

    private cellAt(pointer: Input.Pointer): number | null {
        const x = Math.floor((pointer.worldX - BOARD_X) / CELL);
        const y = Math.floor((pointer.worldY - BOARD_Y) / CELL);
        if (x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) return null;
        return y * BOARD_SIZE + x;
    }

    private canAct() {
        return !this.busy && !this.state.result && this.state.turn === PLAYER;
    }

    private onDown(pointer: Input.Pointer) {
        if (!this.canAct()) return;
        this.pressed = this.cellAt(pointer);
    }

    private onMove(pointer: Input.Pointer) {
        if (!this.canAct() || this.pressed === null || !pointer.isDown) return;
        const stone = this.stones.get(this.pressed);
        if (!stone) return;
        stone.setPosition(pointer.worldX, pointer.worldY);
        this.layer.bringToTop(stone);
    }

    private onUp(pointer: Input.Pointer) {
        const from = this.pressed;
        this.pressed = null;
        if (!this.canAct() || from === null) return;
        const to = this.cellAt(pointer);

        if (to !== null && to !== from) {
            // Drag to a neighbor.
            this.selected = null;
            if (isSwappable(this.state, from, to)) this.play({ kind: 'swap', a: from, b: to });
            else this.draw();
            return;
        }
        if (to === null) {
            this.selected = null;
            this.draw();
            return;
        }
        if (this.selected !== null && isSwappable(this.state, this.selected, to)) {
            const a = this.selected;
            this.selected = null;
            this.play({ kind: 'swap', a, b: to });
        } else if (!this.state.board[to]) {
            this.selected = null;
            this.play({ kind: 'place', at: to });
        } else {
            this.selected = this.selected === to ? null : to;
            this.draw();
        }
    }

    private play(move: Move) {
        const before = this.state;
        const outcome = applyMove(before, move);
        if (move.kind === 'swap' && before.turn === PLAYER) this.hasSwapped = true;
        this.busy = true;
        this.state = outcome.state;

        if (move.kind === 'swap') {
            const a = this.stones.get(move.a)!;
            const b = this.stones.get(move.b)!;
            this.tweens.add({ targets: a, x: cellX(move.b), y: cellY(move.b), duration: 180 });
            this.tweens.add({ targets: b, x: cellX(move.a), y: cellY(move.a), duration: 180 });
            this.time.delayedCall(200, () => this.resolve(before, outcome));
        } else {
            const stone = this.makeStone(cellX(move.at), cellY(move.at), before.turn).setScale(1.6);
            this.tweens.add({ targets: stone, scale: 1, duration: 160, ease: 'Back.Out' });
            this.time.delayedCall(200, () => this.resolve(before, outcome));
        }
    }

    private resolve(before: State, outcome: Outcome) {
        if (outcome.lines.length === 0) {
            this.next();
            return;
        }
        // Show the board before removal, then strike the lines and fly points to the score.
        this.draw({ ...this.state, board: outcome.placed, scores: before.scores }, false);
        const given: Record<Owner, number> = { [PLAYER]: before.scores[PLAYER], [CPU]: before.scores[CPU] };
        for (const { owner, cells } of outcome.lines) {
            const first = cells[0];
            const last = cells[cells.length - 1];
            const strike = this.add.graphics().lineStyle(16, 0xfacc15, 1);
            strike.lineBetween(cellX(first), cellY(first), cellX(last), cellY(last));
            this.layer.add(strike);
            const slot = Math.min(given[owner]++, WIN_SCORE - 1);
            const orb = this.add.circle(cellX(cells[1]), cellY(cells[1]), 20, COLORS[owner]);
            this.layer.add(orb);
            this.tweens.add({
                targets: orb,
                x: this.pipX(slot),
                y: owner === PLAYER ? PLAYER_Y : CPU_Y,
                delay: CLEAR_ANIM_MS / 2,
                duration: CLEAR_ANIM_MS,
                ease: 'Cubic.In',
            });
        }
        this.time.delayedCall(CLEAR_ANIM_MS * 1.6, () => this.next());
    }

    private next() {
        this.busy = false;
        this.draw();
        if (this.state.result) {
            this.busy = true;
            this.time.delayedCall(300, () => this.showResult());
        } else if (this.state.turn === CPU) {
            this.busy = true;
            this.time.delayedCall(CPU_DELAY_MS, () => this.play(chooseCpuMove(this.state)));
        }
    }

    private pipX(slot: number) {
        return 260 + slot * 80;
    }

    private markShape(g: GameObjects.Graphics, owner: Owner, radius: number, color = COLORS[owner]) {
        g.lineStyle(radius * 0.32, color, 1);
        if (owner === PLAYER) {
            g.strokeCircle(0, 0, radius);
        } else {
            const d = radius * 0.85;
            g.lineBetween(-d, -d, d, d);
            g.lineBetween(-d, d, d, -d);
        }
    }

    private makeStone(x: number, y: number, owner: Owner, radius = 48) {
        const g = this.add.graphics({ x, y });
        this.markShape(g, owner, radius);
        this.layer.add(g);
        return g;
    }

    private drawScore(state: State, owner: Owner, y: number) {
        const active = state.turn === owner && !state.result;
        const mark = this.makeStone(110, y, owner, active ? 42 : 24).setAlpha(active ? 1 : 0.4);
        if (active) this.tweens.add({ targets: mark, scale: 1.2, duration: 450, yoyo: true, repeat: -1 });
        for (let i = 0; i < WIN_SCORE; i++) {
            const pip = this.add.circle(this.pipX(i), y, 24).setStrokeStyle(5, COLORS[owner]);
            if (i < state.scores[owner]) pip.setFillStyle(COLORS[owner]);
            this.layer.add(pip);
        }
    }

    private draw(state: State = this.state, hints = true) {
        this.tweens.killAll();
        this.layer.removeAll(true);
        this.stones.clear();

        this.drawScore(state, CPU, CPU_Y);
        this.drawScore(state, PLAYER, PLAYER_Y);
        if (state.lastChance && !state.result) {
            const last = this.add.text(GAME_WIDTH / 2, state.turn === PLAYER ? 760 : 180, 'LAST', {
                fontSize: '48px', color: '#facc15',
            }).setOrigin(0.5);
            this.layer.add(last);
            this.tweens.add({ targets: last, scale: 1.25, duration: 350, yoyo: true, repeat: -1 });
        }
        this.layer.add(this.add.text(GAME_WIDTH / 2, 925, `${state.turns} / ${TURN_LIMIT}`, {
            fontSize: '28px', color: '#94a3b8',
        }).setOrigin(0.5));

        const yourTurn = hints && state.turn === PLAYER && !state.result;
        const firstMove = state.turns === (state.first === PLAYER ? 0 : 1);
        state.board.forEach((owner, i) => {
            const tile = this.add.rectangle(cellX(i), cellY(i), CELL - 10, CELL - 10, 0x1e293b);
            this.layer.add(tile);
            // First move: pulse the empty cells.
            if (yourTurn && firstMove && !owner) {
                this.tweens.add({ targets: tile, alpha: 0.4, duration: 600, yoyo: true, repeat: -1 });
            }
            if (!owner) return;
            const stone = this.makeStone(cellX(i), cellY(i), owner);
            this.stones.set(i, stone);
        });

        if (this.selected !== null && yourTurn) this.drawSwapHints(state, this.selected);

        if (yourTurn && this.selected === null) {
            const open = state.board[4] ? state.board.indexOf(0) : 4;
            if (firstMove) this.drawFinger(open, open);
            else if (!this.hasSwapped && (this.swapHintTurn ?? state.turns) === state.turns) {
                // Never suggest a swap that hands the CPU a point.
                const swap = legalMoves(state).find(
                    (m) => m.kind === 'swap' && applyMove(state, m).state.scores[CPU] === state.scores[CPU],
                );
                if (swap && swap.kind === 'swap') {
                    this.swapHintTurn = state.turns;
                    this.drawFinger(swap.a, swap.b);
                }
            }
        }
    }

    private drawSwapHints(state: State, from: number) {
        this.stones.get(from)?.setScale(1.25);
        state.board.forEach((_, to) => {
            if (!isSwappable(state, from, to)) return;
            const angle = Math.atan2(cellY(to) - cellY(from), cellX(to) - cellX(from));
            const arrow = this.add.triangle(
                (cellX(from) + cellX(to)) / 2, (cellY(from) + cellY(to)) / 2,
                0, 0, 36, 18, 0, 36, 0xfacc15,
            ).setRotation(angle);
            this.layer.add(arrow);
        });
    }

    /** A virtual finger: taps when from === to, otherwise drags from one cell to the other. */
    private drawFinger(from: number, to: number) {
        const finger = this.add.circle(cellX(from) + 20, cellY(from) + 30, 26, 0xffffff, 0.75);
        this.layer.add(finger);
        if (from === to) {
            this.tweens.add({ targets: finger, scale: 0.65, duration: 450, yoyo: true, repeat: -1 });
        } else {
            this.tweens.add({
                targets: finger,
                x: cellX(to) + 20,
                y: cellY(to) + 30,
                duration: 800,
                hold: 250,
                repeatDelay: 400,
                repeat: -1,
            });
        }
    }

    private showResult() {
        const { result } = this.state;
        const cover = this.add.rectangle(270, 480, 540, 960, 0x020617, 0.8);
        this.layer.add(cover);
        const marks: Owner[] = result === 'draw' ? [PLAYER, CPU] : [result as Owner];
        marks.forEach((owner, i) => this.makeStone(270 + (i - (marks.length - 1) / 2) * 180, 320, owner, 70));
        const label = result === 'draw' ? 'DRAW' : result === PLAYER ? 'WIN' : 'LOSE';
        this.layer.add(this.add.text(270, 480, label, { fontSize: '80px', color: '#f8fafc' }).setOrigin(0.5));
        const button = this.add.rectangle(270, 660, 280, 110, 0xfacc15).setInteractive({ useHandCursor: true });
        const text = this.add.text(270, 660, 'RETRY', { fontSize: '44px', color: '#020617' }).setOrigin(0.5);
        this.layer.add([button, text]);
        // The other side moves first in the next game.
        button.once('pointerup', () => this.scene.restart({ first: other(this.first) }));
    }
}
