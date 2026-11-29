import { Scene, GameObjects } from 'phaser';
import { PARAMS } from './params';
import { applyMove, chooseCpuMove, countPieces, dropsOf, movesOf, newGame, type GameState, type Move, type Piece } from './logic';

const KANJI: Record<string, [string, string]> = {
    K: ['王', '玉'],
    R: ['飛', '竜'],
    B: ['角', '馬'],
    G: ['金', '金'],
    S: ['銀', '全'],
    N: ['桂', '圭'],
    L: ['香', '杏'],
    P: ['歩', 'と'],
};

const COLOR = { player: 0x2f6fb5, cpu: 0xb5452f, empty: 0xe8c98a, hint: 0x6fcf6f, sel: 0xf5e04a };

export class ProtoScene extends Scene {
    private state!: GameState;
    private selected: { x: number; y: number } | null = null;
    private targets: Move[] = [];
    private pendingPromote: Move[] | null = null;
    private dropMode = false;
    private layer!: GameObjects.Container;
    private busy = false;

    constructor() {
        super('Proto');
    }

    create(): void {
        this.cameras.main.setBackgroundColor('#2b2b2b');
        this.layer = this.add.container(0, 0);
        this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p.x, p.y));
        this.input.keyboard?.on('keydown-R', () => this.restart());
        this.input.keyboard?.on('keydown-ESC', () => this.clearSelection());
        this.restart();
    }

    private restart(): void {
        this.state = newGame();
        this.busy = false;
        this.clearSelection();
    }

    private clearSelection(): void {
        this.selected = null;
        this.targets = [];
        this.pendingPromote = null;
        this.dropMode = false;
        this.render();
    }

    private toggleDropMode(): void {
        this.selected = null;
        this.dropMode = !this.dropMode;
        this.targets = this.dropMode ? dropsOf(this.state.board, 0) : [];
        this.render();
    }

    private onPointer(px: number, py: number): void {
        if (this.state.winner !== null) {
            this.restart();
            return;
        }
        if (this.busy || this.state.turn !== 0) return;
        if (this.pendingPromote) {
            this.choosePromotion(px, py);
            return;
        }
        const x = Math.floor((px - PARAMS.boardX) / PARAMS.cell);
        const y = Math.floor((py - PARAMS.boardY) / PARAMS.cell);
        if (py > PARAMS.boardY + PARAMS.boardSize * PARAMS.cell) {
            if (this.state.stock[0] > 0) this.toggleDropMode();
            return;
        }
        if (x < 0 || y < 0 || x >= PARAMS.boardSize || y >= PARAMS.boardSize) return;
        const hit = this.targets.filter((m) => m.tx === x && m.ty === y);
        if (hit.length > 0) {
            if (hit.length === 1) this.play(hit[0]);
            else {
                this.pendingPromote = hit;
                this.render();
            }
            return;
        }
        if (this.dropMode) {
            this.clearSelection();
            return;
        }
        const piece = this.state.board[y][x];
        if (piece?.owner === 0 && piece.t !== 'O') {
            this.selected = { x, y };
            this.targets = movesOf(this.state.board, x, y);
        } else {
            this.selected = null;
            this.targets = [];
        }
        this.render();
    }

    private choosePromotion(px: number, py: number): void {
        const yes = this.pendingPromote!.find((m) => m.promote)!;
        const no = this.pendingPromote!.find((m) => !m.promote)!;
        const left = px < PARAMS.width / 2;
        if (py > PARAMS.boardY + PARAMS.boardSize * PARAMS.cell + 10) this.play(left ? yes : no);
        else this.clearSelection();
    }

    private play(m: Move): void {
        this.state = applyMove(this.state, m);
        this.selected = null;
        this.targets = [];
        this.pendingPromote = null;
        this.dropMode = false;
        this.render();
        if (this.state.winner === null && this.state.turn === 1) {
            this.busy = true;
            this.time.delayedCall(PARAMS.cpuThinkMs, () => this.cpuMove());
        }
    }

    private cpuMove(): void {
        const m = chooseCpuMove(this.state, Math.random);
        this.busy = false;
        if (m) this.play(m);
    }

    private text(x: number, y: number, s: string, size: number, color = '#ffffff', angle = 0): void {
        const t = this.add.text(x, y, s, { fontSize: `${size}px`, color, fontFamily: 'sans-serif' }).setOrigin(0.5);
        t.setAngle(angle);
        this.layer.add(t);
    }

    private drawPiece(p: Piece, cx: number, cy: number, g: GameObjects.Graphics): void {
        g.fillStyle(p.owner === 0 ? COLOR.player : COLOR.cpu, 1);
        if (p.t === 'O') {
            g.fillCircle(cx, cy, 22);
            g.lineStyle(3, 0xffffff, 1);
            g.strokeCircle(cx, cy, 22);
            return;
        }
        g.fillRoundedRect(cx - 24, cy - 24, 48, 48, 6);
        this.text(cx, cy, KANJI[p.t][p.promoted ? 1 : 0], 30, p.promoted ? '#ffd0d0' : '#ffffff', p.owner === 0 ? 0 : 180);
    }

    private render(): void {
        this.layer.removeAll(true);
        const g = this.add.graphics();
        this.layer.add(g);
        const { cell, boardX, boardY, boardSize } = PARAMS;
        const s = this.state;
        for (let y = 0; y < boardSize; y++) {
            for (let x = 0; x < boardSize; x++) {
                g.fillStyle(COLOR.empty, 1);
                g.fillRect(boardX + x * cell, boardY + y * cell, cell - 1, cell - 1);
            }
        }
        for (const m of this.targets) {
            g.fillStyle(COLOR.hint, 0.6);
            g.fillRect(boardX + m.tx * cell, boardY + m.ty * cell, cell - 1, cell - 1);
        }
        if (this.selected) {
            g.fillStyle(COLOR.sel, 0.8);
            g.fillRect(boardX + this.selected.x * cell, boardY + this.selected.y * cell, cell - 1, cell - 1);
        }
        for (let y = 0; y < boardSize; y++) {
            for (let x = 0; x < boardSize; x++) {
                const p = s.board[y][x];
                if (p) this.drawPiece(p, boardX + x * cell + cell / 2, boardY + y * cell + cell / 2, g);
            }
        }
        const mine = countPieces(s.board, 0);
        const theirs = countPieces(s.board, 1);
        this.text(PARAMS.width / 2, 24, `あなた ${mine}  vs  CPU ${theirs}`, 22);
        this.text(PARAMS.width / 2, 56, `${s.plies}/${PARAMS.moveLimit} 手  ${s.turn === 0 ? 'あなたの番' : 'CPU の番'}`, 18, '#cccccc');
        const by = boardY + boardSize * cell + 40;
        this.text(PARAMS.width / 2, 88, `石の残り  あなた ${s.stock[0]} / CPU ${s.stock[1]}`, 15, '#cccccc');
        if (s.winner === null && !this.pendingPromote) {
            const label = this.dropMode ? '石を打つ: マスをタップ（もう一度押すと取消）' : `石を打つ（残り ${s.stock[0]}）`;
            this.text(PARAMS.width / 2, by, label, 22, s.stock[0] > 0 ? '#9fe09f' : '#777777');
        }
        if (s.winner !== null) {
            const who = s.winner === 'draw' ? '引き分け' : s.winner === 0 ? 'あなたの勝ち' : 'CPU の勝ち';
            this.text(PARAMS.width / 2, by, `${who}（${s.reason}）`, 22, '#ffe066');
            this.text(PARAMS.width / 2, by + 34, 'タップで再戦', 18, '#cccccc');
        } else if (this.pendingPromote) {
            this.text(PARAMS.width / 4, by, '成る', 28, '#ffe066');
            this.text((PARAMS.width * 3) / 4, by, '成らない', 28, '#ffffff');
        }
    }
}
