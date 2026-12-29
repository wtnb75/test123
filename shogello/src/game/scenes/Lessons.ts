// Practice lesson menu (docs/spec/lessons.md): choose one of the three lessons, or go back to Title.
import { Scale, Scene } from 'phaser';
import { SceneExit } from 'scene';
import { lessonsLayout, rectCenter } from '../logic/layout';
import { LESSONS } from '../logic/lessons';
import { FONT_SUB, FONT_TITLE } from '../params';
import { addButton, addLabel, applyScreenSize, COLOR, RotateGuard, screenSizeChanged } from './ui';

export class Lessons extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;

    constructor() {
        super('Lessons');
    }

    create() {
        const { width, height } = applyScreenSize(this);
        const layout = lessonsLayout(height);
        const cx = width / 2;
        addLabel(this, cx, layout.headingY, '練習問題', FONT_TITLE);
        addLabel(this, cx, layout.introY, '1 手を指して、正解かどうかを試そう', FONT_SUB, COLOR.sub);
        this.guard = new RotateGuard(this);
        this.exit = new SceneExit(this);
        const accepting = () => !this.guard.active && !this.exit.leaving;
        LESSONS.forEach((lesson, i) => {
            const item = layout.items[i];
            addButton(this, item.button, lesson.title, () => this.exit.to('Lesson', { id: lesson.id }), accepting);
            addLabel(this, cx, item.blurbY, lesson.blurb, FONT_SUB, COLOR.sub);
        });
        addButton(this, layout.title, 'タイトルへ', () => this.exit.to('Title'), accepting);
        this.scale.on(Scale.Events.RESIZE, this.onResize, this);
        this.events.once('shutdown', () => this.scale.off(Scale.Events.RESIZE, this.onResize, this));

        if (import.meta.env.DEV) {
            const qa = {};
            Object.defineProperties(qa, {
                scene: { get: () => 'Lessons' },
                guard: { get: () => this.guard.active },
                size: { get: () => ({ w: this.scale.gameSize.width, h: this.scale.gameSize.height }) },
                buttons: {
                    get: () => ({
                        flip: rectCenter(layout.items[0].button),
                        stone: rectCenter(layout.items[1].button),
                        guard: rectCenter(layout.items[2].button),
                        title: rectCenter(layout.title),
                    }),
                },
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    private onResize() {
        // Rebuild at the new logical size; the menu itself has no state to keep.
        if (screenSizeChanged(this)) this.exit.to('Lessons');
    }
}
