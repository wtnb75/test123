import { showGameListLink } from 'game-list-link';
import { Scale, Scene } from 'phaser';
import { titleLayout } from '../logic/layout';
import { FONT_SUB, FONT_TITLE, MOVE_LIMIT } from '../params';
import { addButton, addLabel, applyScreenSize, COLOR, onKeyDown, RotateGuard, SceneExit, screenSizeChanged } from './ui';

const HELP_LINES = [
    '将棋の駒を動かして、相手の駒を取ろう',
    '取った駒は石になって、持ち石が増える',
    '挟むと寝返る。寝返るマスには石も打てる',
    `王を取るか寝返らせたら勝ち（${MOVE_LIMIT} 手で駒数勝負）`,
];

export class Title extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        const { width, height } = applyScreenSize(this);
        const layout = titleLayout(height);
        const cx = width / 2;
        addLabel(this, cx, layout.nameY, 'ショーゲロ', FONT_TITLE);
        HELP_LINES.forEach((line, i) => addLabel(this, cx, layout.helpY[i], line, FONT_SUB, COLOR.sub));
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        addButton(this, layout.button, 'START', () => this.start(), () => !this.guard.active);
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') this.start();
        });
        // Rotating the device on Title re-decides the logical size (the Scene is rebuilt at the new size).
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Title' },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                guard: { get: () => this.guard.active },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Title');
    }

    private start() {
        if (!this.guard.active) this.exit.to('Game');
    }
}
