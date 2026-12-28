import { Scene } from 'phaser';
import type { GameObjects, Types } from 'phaser';
import { PARAMS as P } from './params';
import { blockBottom, createState, record, step, type State } from './logic';
import { TouchControls } from './touch';

const ROW_COLORS = [0xe57373, 0xffb74d, 0xfff176, 0x81c784, 0x4fc3f7, 0x7986cb, 0xba68c8, 0x90a4ae];
const FIXED_STEP = 1 / 120;
const RETRY_DELAY = 0.6;
// A tap slightly before landing still jumps.
const JUMP_BUFFER = 0.12;

export class ProtoScene extends Scene
{
    private state!: State;
    private graphics!: GameObjects.Graphics;
    private hud!: GameObjects.Text;
    private message!: GameObjects.Text;
    private cursors!: Types.Input.Keyboard.CursorKeys;
    private pending = 0;
    private touch!: TouchControls;
    private jumpBuffer = 0;
    private deadFor = 0;
    private best: number | null = null;

    constructor ()
    {
        super('Proto');
    }

    create ()
    {
        this.state = createState();
        this.graphics = this.add.graphics();
        this.hud = this.add.text(12, 14, '', { fontSize: '24px', color: '#ffffff' });
        this.message = this.add.text(P.width / 2, 320, '', { fontSize: '30px', color: '#ffffff', align: 'center' }).setOrigin(0.5);
        this.add.text(P.width / 2, 925, 'ドラッグで移動 / タップ・上スワイプでジャンプ', { fontSize: '20px', color: '#cccccc' })
            .setOrigin(0.5).setDepth(1);
        if (import.meta.env.DEV) {
            const state = () => this.state;
            (window as unknown as { __qa: unknown }).__qa = { get state () { return state(); } };
        }
        this.input.addPointer(2);
        this.touch = new TouchControls(this, () => { this.jumpBuffer = JUMP_BUFFER; });
        const keyboard = this.input.keyboard!;
        this.cursors = keyboard.createCursorKeys();
        keyboard.on('keydown-SPACE', () => this.retry());
        keyboard.on('keydown-ENTER', () => this.retry());
        this.input.on('pointerdown', () => this.retry());
    }

    update (_time: number, delta: number)
    {
        const input = this.readInput();
        this.pending += Math.min(delta / 1000, 0.1);
        while (this.pending >= FIXED_STEP) {
            this.pending -= FIXED_STEP;
            if (this.state.result) {
                this.deadFor += FIXED_STEP;
                continue;
            }
            const jump = input.jump || this.jumpBuffer > 0;
            this.jumpBuffer -= FIXED_STEP;
            for (const event of step(this.state, { ...input, jump }, FIXED_STEP, Math.random)) {
                if (event === 'jump') this.jumpBuffer = 0;
                if (event === 'stomp') this.popup('踏んだ！', '#ffffff');
                if (event === 'stepOver') this.popup(`またぎ -${P.stepOverBonus} 秒`, '#ffeb3b');
            }
        }
        if (this.state.result === 'clear') this.best = Math.min(this.best ?? Infinity, record(this.state));
        this.draw();
    }

    private popup (label: string, color: string)
    {
        const { x, y } = this.state.player;
        const text = this.add.text(x, y - 40, label, { fontSize: '28px', color }).setOrigin(0.5);
        this.tweens.add({ targets: text, y: y - 100, alpha: 0, duration: 700, onComplete: () => text.destroy() });
    }

    private readInput ()
    {
        const direction = this.touch.direction();
        return {
            left: this.cursors.left.isDown || direction < 0,
            right: this.cursors.right.isDown || direction > 0,
            jump: this.cursors.space.isDown || this.cursors.up.isDown,
        };
    }

    private retry ()
    {
        if (!this.state.result || this.deadFor < RETRY_DELAY) return;
        this.state = createState();
        this.deadFor = 0;
        this.pending = 0;
        this.jumpBuffer = 0;
        this.touch.reset();
    }

    private draw ()
    {
        const { state, graphics } = this;
        graphics.clear();
        graphics.fillStyle(0x3b0d0d).fillRect(0, blockBottom, P.width, P.height - blockBottom);
        state.blocks.forEach((line, row) => line.forEach((alive, col) => {
            if (!alive) return;
            graphics.fillStyle(ROW_COLORS[row]).fillRect(col * P.blockW + 1, P.blockTop + row * P.blockH + 1, P.blockW - 2, P.blockH - 2);
        }));
        graphics.fillStyle(0xffffff).fillRect(state.paddleX - P.paddleWidth / 2, P.paddleY - P.paddleHeight / 2, P.paddleWidth, P.paddleHeight);
        for (const ball of state.balls) {
            if (ball.wait <= 0) graphics.fillStyle(0xffeb3b).fillCircle(ball.x, ball.y, P.ballRadius);
            else graphics.lineStyle(2, 0xffeb3b).strokeCircle(state.paddleX, P.paddleY + 20, P.ballRadius);
        }
        const { x, y } = state.player;
        graphics.fillStyle(0x00e5ff).fillRect(x - P.playerW / 2, y - P.playerH / 2, P.playerW, P.playerH);
        const best = this.best === null ? '-' : this.best.toFixed(1);
        this.hud.setText(`タイム ${state.time.toFixed(1)}  ボーナス -${state.bonus}  ベスト ${best}`);
        const summary = `タイム ${state.time.toFixed(1)} 秒 - ボーナス ${state.bonus} 秒`;
        this.message.setText(state.result === null
            ? ''
            : state.result === 'clear'
                ? `脱出成功！\n${summary}\n記録 ${record(state).toFixed(1)} 秒\n\nタップ / Space で再挑戦`
                : `球に当たった\n\nタップ / Space で再挑戦`);
    }
}
