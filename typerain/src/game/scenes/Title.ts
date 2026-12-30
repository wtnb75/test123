import { type GameObjects, Scale, Scene, type Time } from 'phaser';
import { TitleDemoRunner, type DemoEvent } from 'title-demo';
import { SceneExit } from 'scene';
import {
    CLEAR_POP_MS,
    CLEAR_POP_SCALE,
    DEMO_HEART_FONT,
    DEMO_HEART_GAIN_MS,
    DEMO_KEY_FONT,
    DEMO_POP_RISE,
    FLOOR_GLOW_MS,
    FONT_POP,
    FONT_RESULT,
    FONT_TITLE,
    FONT_WORD,
    GOLD_FRAME_ALPHA,
    GOLD_FRAME_WIDTH,
    GUIDE_KEY_PRESS,
    HEART_LOSE_MS,
    LAND_FLASH_MS,
    LIVES,
    SCORE_POP_MS,
    SCREEN_WIDTH,
    WORD_H,
} from '../params';
import { clampPopX, lockBandRect, popText } from '../logic/effects';
import { formatBest, loadBest } from '../logic/best';
import { titleLayout } from '../logic/layout';
import {
    createTitleDemoGame,
    demoFallProgress,
    demoLayout,
    demoWordX,
    demoWordY,
    TITLE_DEMO_OPTIONS,
    type DemoAction,
    type DemoDetail,
    type DemoLayout,
    type DemoWord,
    type TitleDemoState,
} from '../logic/titleDemo';
import {
    addButton,
    addLabel,
    bestStore,
    type ButtonHandle,
    COLOR,
    MONO_FONT,
    onEnter,
    RotateGuard,
} from './ui';
import { typingInput } from './typingInput';
import { addText, glyphHeight, logicalSize, RenderScaleSync, setGlyphOrigin } from './render';
import { showGameListLink } from 'game-list-link';

type Runner = TitleDemoRunner<TitleDemoState, DemoAction, DemoDetail>;

interface DemoWordView {
    base: GameObjects.Text;
    typed: GameObjects.Text;
    frame: GameObjects.Rectangle | null;
    text: string;
    typedCount: number;
    spawnedAt: number;
}

const KEY_PRESS_MS = 220;
const HEART_GAIN_POP_MS = 600;

export class Title extends Scene {
    private guard!: RotateGuard;
    private exit!: SceneExit;
    private button: ButtonHandle | null = null;
    private name!: GameObjects.Text;
    private best!: GameObjects.Text;

    // The Title demo (rebuilt in create: Phaser reuses Scene instances).
    private runner: Runner | null = null;
    private demoLayer: GameObjects.Container | null = null;
    private demoLayoutData!: DemoLayout;
    private floorLine!: GameObjects.Rectangle;
    private hearts: GameObjects.Text[] = [];
    private keyBg!: GameObjects.Graphics;
    private keyText!: GameObjects.Text;
    private keyPressed = false;
    private pressTimer: Time.TimerEvent | null = null;
    private glowTimer: Time.TimerEvent | null = null;
    private wordView: DemoWordView | null = null;
    private transients = new Set<GameObjects.GameObject>();

    constructor() {
        super('Title');
    }

    create() {
        showGameListLink(this);
        // Scene instances are reused: drop the previous run's (destroyed) button before the notice reports to it.
        this.button = null;
        this.runner = null;
        this.demoLayer = null;
        this.hearts = [];
        this.keyPressed = false;
        this.pressTimer = null;
        this.glowTimer = null;
        this.wordView = null;
        this.transients = new Set();
        new RenderScaleSync(this);

        this.demoLayer = this.add.container(0, 0, []);
        this.floorLine = this.add.rectangle(0, 0, 10, 2, COLOR.floor);
        this.demoLayer.add(this.floorLine);
        const heartStyle = { fontFamily: MONO_FONT, fontSize: `${DEMO_HEART_FONT}px`, color: COLOR.text };
        this.hearts = [0, 1, 2].map(() => addText(this, 0, 0, '♥', heartStyle, 0.5, 0.5));
        this.demoLayer.add(this.hearts);
        this.keyBg = this.add.graphics();
        this.demoLayer.add(this.keyBg);
        const keyStyle = { fontFamily: MONO_FONT, fontSize: `${DEMO_KEY_FONT}px`, color: COLOR.text };
        this.keyText = addText(this, 0, 0, '', keyStyle, 0.5, 0.5);
        this.demoLayer.add(this.keyText);

        const cx = SCREEN_WIDTH / 2;
        this.name = addLabel(this, cx, 0, 'TYPE RAIN', FONT_TITLE, COLOR.text, MONO_FONT).setDepth(1);
        this.best = addLabel(this, cx, 0, formatBest(loadBest(bestStore)), FONT_RESULT, COLOR.accent).setDepth(1);
        // The notice first: it reports to the button below when it appears or goes away.
        this.guard = new RotateGuard(this, () => this.button?.reset());
        this.exit = new SceneExit(this);
        this.button = addButton(this, cx, 0, 'START', () => this.start(), undefined, () => !this.guard.active);
        onEnter(this, () => this.start());
        this.runner = new TitleDemoRunner(createTitleDemoGame(), TITLE_DEMO_OPTIONS);
        this.layout();
        this.resetDemoView();
        // The keyboard opening or the device turning changes the logical height: lay out again.
        this.scale.on(Scale.Events.RESIZE, this.layout, this);
        this.events.once('shutdown', () => {
            this.scale.off(Scale.Events.RESIZE, this.layout, this);
        });

        if (import.meta.env.DEV) {
            // Enumerable getters: the shared Title QA scripts read a JSON copy of this object.
            const prop = (get: () => unknown) => ({ get, enumerable: true });
            const qa = {};
            Object.defineProperties(qa, {
                scene: prop(() => 'Title'),
                size: prop(() => { const s = logicalSize(this); return { w: s.width, h: s.height }; }),
                guard: prop(() => this.guard.active),
                demoVisible: prop(() => this.demoLayer !== null),
                demoPhase: prop(() => this.runner?.director.phase ?? null),
                demoRounds: prop(() => this.runner?.director.rounds ?? 0),
                demoBeat: prop(() => this.runner?.state.beat ?? 0),
                demoWord: prop(() => this.runner?.state.word?.text ?? null),
                demoGold: prop(() => this.runner?.state.word?.gold ?? false),
                demoTyped: prop(() => this.runner?.state.word?.typed ?? 0),
                demoLives: prop(() => this.runner?.state.lives ?? 0),
                demoScore: prop(() => this.runner?.state.score ?? 0),
            });
            (window as unknown as { __qa: unknown }).__qa = qa;
        }
    }

    update(_time: number, delta: number) {
        const runner = this.runner;
        if (!runner || runner.leaving) return;
        const event = runner.update(delta);
        this.demoLayer?.setAlpha(runner.opacity());
        // Place the word at this frame's clock before an event reads its position (the clear pop uses base.y).
        this.positionDemoWord();
        if (event) this.onDemoEvent(event);
    }

    private onDemoEvent(event: DemoEvent<DemoDetail>) {
        if (event.kind === 'fade-out') {
            this.clearDemoEffects();
            return;
        }
        if (event.kind === 'fade-in') {
            this.clearDemoEffects();
            this.resetDemoView();
            return;
        }
        if (event.kind === 'advance') return;
        this.onDemoAction(event.detail);
    }

    private onDemoAction(detail: DemoDetail) {
        const runner = this.runner;
        if (!runner) return;
        switch (detail.kind) {
            case 'spawn': {
                this.createDemoWord(detail.word, runner.clock);
                // The floor beat's word is shown falling untyped (no key to press).
                const first = detail.word.text[0] ?? '';
                this.setKeyLetter(runner.state.beat === 1 ? '' : first, false);
                break;
            }
            case 'key':
                this.updateWordTyped(detail.word);
                this.flashKey(detail.ch, detail.word.text[detail.word.typed] ?? '');
                break;
            case 'clear':
                this.updateWordTyped(detail.word);
                this.flashKey(detail.ch, '');
                this.playDemoClear(detail);
                break;
            case 'hold':
                break;
            case 'land':
                this.playDemoLand(detail);
                break;
        }
    }

    private layout() {
        const { height } = logicalSize(this);
        const l = titleLayout(height);
        const d = demoLayout(SCREEN_WIDTH, height);
        this.demoLayoutData = d;
        this.name.setY(l.nameY);
        this.best.setY(l.bestY);
        this.button?.moveTo(SCREEN_WIDTH / 2, l.buttonY);
        this.floorLine.setPosition(d.fieldCenterX, d.floorY).setSize(d.fieldWidth, 2);
        this.hearts.forEach((heart, i) => heart.setPosition(d.heartX[i] ?? 0, d.heartsY));
        this.drawKeycap();
        this.positionDemoWord();
    }

    private drawKeycap() {
        const d = this.demoLayoutData;
        if (!d) return;
        const dy = this.keyPressed ? GUIDE_KEY_PRESS : 0;
        this.keyBg.setPosition(d.keyX, d.keyY + dy);
        this.keyBg.clear();
        this.keyBg
            .fillStyle(this.keyPressed ? COLOR.buttonPressed : COLOR.button, 1)
            .fillRoundedRect(-d.keyW / 2, -d.keyH / 2, d.keyW, d.keyH, 6);
        this.keyBg.lineStyle(2, 0xffffff, 1).strokeRoundedRect(-d.keyW / 2, -d.keyH / 2, d.keyW, d.keyH, 6);
        this.keyText.setPosition(d.keyX, d.keyY + dy);
    }

    private setKeyLetter(letter: string, pressed: boolean) {
        if (this.keyText.text !== letter) this.keyText.setText(letter);
        if (this.keyPressed !== pressed) {
            this.keyPressed = pressed;
            this.drawKeycap();
        }
    }

    /** Flashes the pressed letter in the keycap, then shows `next` (the next letter, or empty). */
    private flashKey(pressedLetter: string, next: string) {
        this.pressTimer?.remove(false);
        this.setKeyLetter(pressedLetter, true);
        this.pressTimer = this.time.delayedCall(KEY_PRESS_MS, () => {
            this.pressTimer = null;
            this.setKeyLetter(next, false);
        });
    }

    private createDemoWord(word: DemoWord, spawnedAt: number) {
        this.destroyWordView();
        const d = this.demoLayoutData;
        const x = demoWordX(d, word.text.length);
        const style = { fontFamily: MONO_FONT, fontSize: `${FONT_WORD}px` };
        const baseColor = word.gold ? COLOR.gold : COLOR.word;
        const typedColor = word.gold ? COLOR.locked : COLOR.typed;
        const base = addText(this, x, 0, word.text, { ...style, color: baseColor });
        const typed = addText(this, x, 0, '', { ...style, color: typedColor });
        let frame: GameObjects.Rectangle | null = null;
        if (word.gold) {
            const band = lockBandRect(x, word.text.length);
            frame = this.add
                .rectangle(band.x, 0, band.width, WORD_H, COLOR.goldFrame, GOLD_FRAME_ALPHA)
                .setStrokeStyle(GOLD_FRAME_WIDTH, COLOR.goldFrame)
                .setOrigin(0);
        }
        const parts: GameObjects.GameObject[] = [];
        if (frame) parts.push(frame);
        parts.push(base, typed);
        this.demoLayer?.add(parts);
        this.wordView = { base, typed, frame, text: word.text, typedCount: 0, spawnedAt };
        this.positionDemoWord();
    }

    private updateWordTyped(word: DemoWord) {
        const v = this.wordView;
        if (!v) return;
        v.typedCount = word.typed;
        if (word.typed > 0) {
            // Like the Game: a locked word turns white (gold stays gold) and the typed prefix is yellow (white on gold).
            const baseColor = word.gold ? COLOR.gold : COLOR.locked;
            if (v.base.style.color !== baseColor) v.base.setColor(baseColor);
        }
        const prefix = word.text.slice(0, word.typed);
        if (v.typed.text !== prefix) v.typed.setText(prefix);
    }

    private positionDemoWord() {
        const v = this.wordView;
        const runner = this.runner;
        const d = this.demoLayoutData;
        if (!v || !runner || !d) return;
        const p = demoFallProgress(runner.clock - v.spawnedAt);
        const x = demoWordX(d, v.text.length);
        const y = demoWordY(d, p);
        v.base.setPosition(x, y);
        v.typed.setPosition(x, y);
        v.frame?.setPosition(lockBandRect(x, v.text.length).x, y);
    }

    private destroyWordView() {
        const v = this.wordView;
        if (!v) return;
        v.base.destroy();
        v.typed.destroy();
        v.frame?.destroy();
        this.wordView = null;
    }

    private addTransient<T extends GameObjects.GameObject>(obj: T): T {
        this.demoLayer?.add(obj);
        this.transients.add(obj);
        return obj;
    }

    private dropTransient(obj: GameObjects.GameObject) {
        this.transients.delete(obj);
        obj.destroy();
    }

    private playDemoClear(detail: Extract<DemoDetail, { kind: 'clear' }>) {
        const d = this.demoLayoutData;
        const v = this.wordView;
        if (v) {
            this.wordView = null;
            v.typed.destroy();
            v.frame?.destroy();
            const base = v.base;
            const centerX = base.x + base.width / 2;
            const top = base.y;
            setGlyphOrigin(base.setColor(COLOR.typed), 0.5, 0.5).setPosition(centerX, top + glyphHeight(base) / 2);
            this.addTransient(base);
            this.tweens.add({
                targets: base,
                scale: CLEAR_POP_SCALE,
                alpha: 0,
                duration: CLEAR_POP_MS,
                onComplete: () => this.dropTransient(base),
            });
            const popStyle = { fontFamily: MONO_FONT, fontSize: `${FONT_POP}px`, color: COLOR.typed };
            const pop = addText(this, 0, top, popText(detail.points), popStyle, 0.5, 0);
            pop.setX(clampPopX(centerX, pop.width));
            this.addTransient(pop);
            this.tweens.add({
                targets: pop,
                y: top - DEMO_POP_RISE,
                alpha: 0,
                duration: SCORE_POP_MS,
                onComplete: () => this.dropTransient(pop),
            });
        }
        const lives = this.runner?.state.lives ?? 0;
        this.hearts.forEach((heart, i) => heart.setVisible(i < lives));
        if (detail.heal > 0) this.showHeartGain(d);
    }

    private showHeartGain(d: DemoLayout) {
        const slot = Math.max(0, Math.min(this.hearts.length - 1, (this.runner?.state.lives ?? 1) - 1));
        const heart = this.hearts[slot];
        if (!heart) return;
        heart.setVisible(true).setScale(0.2).setAlpha(1);
        this.tweens.add({ targets: heart, scale: 1, duration: DEMO_HEART_GAIN_MS });
        // Between the field and the keycap, left of the hearts: at H = 240 there is no room above or below
        // a heart for a 16 px label, so centring it on a heart would overlap the heart and the keycap.
        const gainX = (d.fieldRight + (d.keyX - d.keyW / 2)) / 2;
        const gain = addText(
            this,
            gainX,
            d.heartsY + 8,
            '+1',
            { fontFamily: MONO_FONT, fontSize: `${FONT_RESULT}px`, color: COLOR.accent },
            0.5,
            0.5,
        );
        this.addTransient(gain);
        this.tweens.add({
            targets: gain,
            y: gain.y - 12,
            alpha: 0,
            duration: HEART_GAIN_POP_MS,
            onComplete: () => this.dropTransient(gain),
        });
    }

    private playDemoLand(detail: Extract<DemoDetail, { kind: 'land' }>) {
        const d = this.demoLayoutData;
        const v = this.wordView;
        if (v) {
            this.wordView = null;
            v.typed.destroy();
            v.frame?.destroy();
            const base = v.base;
            const x = demoWordX(d, v.text.length);
            base.setColor(COLOR.warn).setPosition(x, demoWordY(d, 1));
            this.addTransient(base);
            this.tweens.add({
                targets: base,
                alpha: 0,
                duration: LAND_FLASH_MS,
                onComplete: () => this.dropTransient(base),
            });
        }
        this.flashFloor();
        const slot = Math.max(0, Math.min(this.hearts.length - 1, detail.livesAfter));
        this.hearts.forEach((heart, i) => heart.setVisible(i < detail.livesAfter));
        const heartStyle = { fontFamily: MONO_FONT, fontSize: `${DEMO_HEART_FONT}px`, color: COLOR.text };
        const lost = addText(this, d.heartX[slot] ?? 0, d.heartsY, '♥', heartStyle, 0.5, 0.5);
        this.addTransient(lost);
        this.tweens.add({
            targets: lost,
            scale: 0,
            duration: HEART_LOSE_MS,
            onComplete: () => this.dropTransient(lost),
        });
    }

    private flashFloor() {
        this.floorLine.setFillStyle(COLOR.floorGlow);
        this.glowTimer?.remove(false);
        this.glowTimer = this.time.delayedCall(FLOOR_GLOW_MS, () => {
            this.glowTimer = null;
            this.floorLine.setFillStyle(COLOR.floor);
        });
    }

    private resetDemoView() {
        const lives = this.runner?.state.lives ?? LIVES;
        this.hearts.forEach((heart, i) => {
            heart.setVisible(i < lives).setScale(1).setAlpha(1);
        });
        this.setKeyLetter('', false);
        this.drawKeycap();
    }

    private clearDemoEffects() {
        this.pressTimer?.remove(false);
        this.pressTimer = null;
        this.glowTimer?.remove(false);
        this.glowTimer = null;
        this.tweens.killAll();
        this.destroyWordView();
        for (const obj of this.transients) obj.destroy();
        this.transients.clear();
        this.floorLine?.setFillStyle(COLOR.floor);
        this.keyPressed = false;
        if (this.keyText) this.keyText.setText('');
        if (this.keyBg && this.demoLayoutData) this.drawKeycap();
    }

    private start() {
        if (this.guard.active) return;
        if (!this.runner || !this.runner.requestStart()) return;
        // Inside the release / key press itself: iOS only opens the keyboard from a user gesture.
        typingInput().focus();
        this.exit.to('Game');
    }
}
