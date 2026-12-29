import { showGameListLink } from 'game-list-link';
import { Scale, Scene } from 'phaser';
import { onKeyDown } from 'input';
import { SceneExit } from 'scene';
import type { CpuLevel } from '../logic/cpu';
import { rectCenter, titleLayout } from '../logic/layout';
import { CPU_LEVEL_KEY, levelAfterKey, parseLevel } from '../logic/level';
import { FONT_SUB, FONT_TITLE, MOVE_LIMIT } from '../params';
import { addButton, addChoice, addLabel, applyScreenSize, COLOR, RotateGuard, screenSizeChanged } from './ui';

const HELP_LINES = [
    '将棋の駒を動かして、相手の駒を取ろう',
    '取った駒は石になって、持ち石が増える',
    '挟むと寝返る。寝返るマスには石も打てる',
    `王を取るか寝返らせたら勝ち（${MOVE_LIMIT} 手で駒数勝負）`,
];

export class Title extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private showLevel!: (level: CpuLevel) => void;
    /** Whether the Scene takes input now: not behind the rotate notice, and not already leaving. */
    private accepting!: () => boolean;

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
        this.accepting = () => !this.guard.active && !this.exit.leaving;
        const accepting = this.accepting;
        const showWeak = addChoice(this, layout.weak, 'CPU よわい', () => this.choose('weak'), accepting);
        const showNormal = addChoice(this, layout.normal, 'CPU ふつう', () => this.choose('normal'), accepting);
        const showStrong = addChoice(this, layout.strong, 'CPU つよい', () => this.choose('strong'), accepting);
        this.showLevel = (level) => {
            showWeak(level === 'weak');
            showNormal(level === 'normal');
            showStrong(level === 'strong');
        };
        this.showLevel(parseLevel(this.registry.get(CPU_LEVEL_KEY)));
        addButton(this, layout.button, 'START', () => this.start(), accepting);
        addButton(this, layout.lessons, '練習問題', () => this.openLessons(), accepting);
        onKeyDown(this, (key) => {
            if (key === ' ' || key === 'Enter') this.start();
            else if (this.accepting()) {
                const current = parseLevel(this.registry.get(CPU_LEVEL_KEY));
                const next = levelAfterKey(current, key);
                if (next !== current) this.choose(next);
            }
        }, { raw: true });
        // Rotating the device on Title re-decides the logical size (the Scene is rebuilt at the new size).
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Title' },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                guard: { get: () => this.guard.active },
                level: { get: () => parseLevel(this.registry.get(CPU_LEVEL_KEY)) },
                buttons: {
                    get: () => ({
                        weak: rectCenter(layout.weak),
                        normal: rectCenter(layout.normal),
                        strong: rectCenter(layout.strong),
                        start: rectCenter(layout.button),
                        lessons: rectCenter(layout.lessons),
                    }),
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    /** Keeps the chosen strength for the lifetime of the page (not saved anywhere else). */
    private choose(level: CpuLevel) {
        this.registry.set(CPU_LEVEL_KEY, level);
        this.showLevel(level);
    }

    private onResize() {
        if (screenSizeChanged(this)) this.exit.to('Title');
    }

    private start() {
        if (!this.guard.active) this.exit.to('Game');
    }

    private openLessons() {
        if (!this.guard.active) this.exit.to('Lessons');
    }
}
