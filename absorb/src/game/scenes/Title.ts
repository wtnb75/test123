import { Scene, type GameObjects } from 'phaser';
import { TitleDemoRunner } from 'title-demo';
import {
    TITLE_NAME_SIZE, TITLE_START_SIZE, TITLE_VEIL_ALPHA
} from '../logic/constants';
import { DEMO_RUN_GAME, DEMO_RUN_OPTIONS } from '../logic/demoRun';
import { computeScreenSize } from '../logic/screen';
import { computeTitleLayout } from '../logic/titleLayout';
import { computeTitleGuide, titleGuideActive, titleGuidePulse, type TitleGuideSlot } from '../logic/titleGuide';
import { showGameListLink } from 'game-list-link';

const FONT = 'monospace';
const START_FILL = 0x3b82f6;
const WHITE = '#ffffff';
const KEY_FILL = 0x263238;
const DEPTH_VEIL = 0;
const DEPTH_CURTAIN = 1;
const DEPTH_UI = 2;
/** Sizes in logical px: at the smallest viewport (667x310, scale 0.404) both stay above 11 px on screen. */
const GUIDE_LABEL_SIZE = 28;
const GUIDE_HALF_SIZE = 36;

/**
 * The first screen: name, START and the control guide over the real game played by a bot (the Demo
 * scene, which sits below this one). START begins a normal run; the clock rebuilds the demo now and then.
 */
export class Title extends Scene {
    private runner: TitleDemoRunner<null, 0, null> | null = null;
    private curtain!: GameObjects.Rectangle;
    private guideGfx!: GameObjects.Graphics;
    private spaceText!: GameObjects.Text;
    private zText!: GameObjects.Text;
    private halfText!: GameObjects.Text;
    private guideSlots: TitleGuideSlot[] = [];
    /** Seconds since the Title opened, driving the guide's cycle. */
    private guideClock = 0;
    private readonly onStartKey = (): void => {
        this.startGame();
    };

    constructor() {
        super('Title');
    }

    create(): void {
        showGameListLink(this);
        const size = computeScreenSize(window.innerWidth, window.innerHeight);
        if (this.scale.width !== size.width || this.scale.height !== size.height) {
            this.scale.setGameSize(size.width, size.height);
        }
        this.cameras.main.setSize(size.width, size.height);
        this.guideClock = 0;

        this.buildTexts(size);
        this.refreshGuide();

        // The Demo scene is registered after this one; keep this scene above it.
        this.scene.launch('Demo');
        this.scene.bringToTop();

        const keyboard = this.input.keyboard;
        // Space must not scroll the page; the capture belongs to the KeyboardManager, so it is released on shutdown.
        keyboard?.addCapture('SPACE');
        keyboard?.on('keydown-ENTER', this.onStartKey);
        keyboard?.on('keydown-SPACE', this.onStartKey);
        this.events.once('shutdown', () => {
            keyboard?.removeCapture('SPACE');
            keyboard?.off('keydown-ENTER', this.onStartKey);
            keyboard?.off('keydown-SPACE', this.onStartKey);
        });

        this.runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
    }

    update(_time: number, delta: number): void {
        this.guideClock += delta / 1000;
        this.refreshGuide();

        const runner = this.runner;
        if (runner === null || runner.leaving) return;

        const event = runner.update(delta);
        if (event !== null && event.kind === 'fade-in') {
            // The screen is black: a new world starts under the lifting curtain.
            this.scene.stop('Demo');
            this.scene.launch('Demo');
        }
        this.curtain.setAlpha(1 - runner.opacity());

        if (import.meta.env.DEV) {
            // QA only: a read-only view of the Title and its demo (never part of the production bundle).
            (window as unknown as { __qa?: unknown }).__qa = {
                scene: 'Title',
                demoVisible: true,
                demoPhase: runner.director.phase,
                demoRounds: runner.director.rounds,
                clock: runner.clock,
                curtain: this.curtain.alpha,
                guide: titleGuideActive(this.guideClock)
            };
        }
    }

    private buildTexts(size: { width: number; height: number }): void {
        const layout = computeTitleLayout(size);
        const x = layout.centerX;

        this.add.rectangle(x, size.height / 2, size.width, size.height, 0x000000, TITLE_VEIL_ALPHA).setDepth(DEPTH_VEIL);
        this.curtain = this.add.rectangle(x, size.height / 2, size.width, size.height, 0x000000, 1)
            .setAlpha(0).setDepth(DEPTH_CURTAIN);

        this.add.text(x, layout.nameY, 'absorb', {
            fontFamily: FONT, fontSize: TITLE_NAME_SIZE, fontStyle: 'bold', color: WHITE
        }).setOrigin(0.5).setDepth(DEPTH_UI);

        this.add.rectangle(x, layout.startY, layout.startWidth, layout.startHeight, START_FILL)
            .setDepth(DEPTH_UI)
            .setInteractive({ useHandCursor: true })
            .on('pointerdown', () => this.startGame());
        this.add.text(x, layout.startY, 'START', {
            fontFamily: FONT, fontSize: TITLE_START_SIZE, color: WHITE
        }).setOrigin(0.5).setDepth(DEPTH_UI);

        this.guideSlots = computeTitleGuide(layout.centerX, layout.guideY);
        this.guideGfx = this.add.graphics().setDepth(DEPTH_UI);
        const label = (text: string, fontSize: number) => this.add.text(0, 0, text, {
            fontFamily: FONT, fontSize, color: WHITE
        }).setOrigin(0.5).setDepth(DEPTH_UI);
        this.spaceText = label('SPACE', GUIDE_LABEL_SIZE);
        this.zText = label('Z', GUIDE_LABEL_SIZE);
        this.halfText = label('½', GUIDE_HALF_SIZE);
    }

    /** Redraws the three guide tiles, lighting and pulsing the one for the current step of the cycle. */
    private refreshGuide(): void {
        const g = this.guideGfx;
        g.clear();
        const active = titleGuideActive(this.guideClock);
        const pulse = titleGuidePulse(this.guideClock);
        for (let i = 0; i < this.guideSlots.length; i++) {
            const slot = this.guideSlots[i];
            const lit = i === active;
            const alpha = lit ? 0.55 + 0.45 * pulse : 0.35;
            const scale = lit ? 1 + 0.06 * pulse : 1;
            this.drawGuideTile(g, slot, alpha, scale);
        }
        const release = this.guideSlots[1];
        const half = this.guideSlots[2];
        if (release && half) {
            const set = (t: GameObjects.Text, x: number, y: number, lit: boolean) => {
                const alpha = lit ? 0.55 + 0.45 * pulse : 0.35;
                const scale = lit ? 1 + 0.06 * pulse : 1;
                t.setPosition(x, y).setAlpha(alpha).setScale(scale);
            };
            set(this.spaceText, release.x, release.y + 28, active === 1);
            set(this.halfText, half.x, half.y - 22, active === 2);
            set(this.zText, half.x, half.y + 28, active === 2);
        }
    }

    private drawGuideTile(g: GameObjects.Graphics, slot: TitleGuideSlot, alpha: number, s: number): void {
        if (slot.kind === 'move') this.drawMoveTile(g, slot.x, slot.y, alpha, s);
        else if (slot.kind === 'release') this.drawReleaseTile(g, slot.x, slot.y, alpha, s);
        else this.drawHalfTile(g, slot.x, slot.y, alpha, s);
    }

    /** Four arrow keycaps, and beside them a finger with a sideways drag arrow: both ways to move. */
    private drawMoveTile(g: GameObjects.Graphics, x: number, y: number, alpha: number, s: number): void {
        // Keys are 24 x 22, spaced 26 apart: diagonal neighbours keep a 2 px gap (they overlap at 20).
        const gap = 26 * s;
        const hw = 12 * s;
        const hh = 11 * s;
        const kx = x - 18 * s;
        const keys: readonly [number, number, number, number][] = [
            [0, -gap, 0, -1], [0, gap, 0, 1], [-gap, 0, -1, 0], [gap, 0, 1, 0]
        ];
        for (const [dx, dy, ax, ay] of keys) {
            const cx = kx + dx;
            const cy = y + dy;
            this.drawKeycap(g, cx, cy, hw * 2, hh * 2, alpha);
            const px = -ay * 4 * s;
            const py = ax * 4 * s;
            g.fillStyle(0xffffff, alpha);
            g.fillTriangle(
                cx + ax * 7 * s, cy + ay * 7 * s,
                cx - ax * 4 * s + px, cy - ay * 4 * s + py,
                cx - ax * 4 * s - px, cy - ay * 4 * s - py
            );
        }
        // The finger and the drag arrow beside the keys (touch movement).
        const fx = x + 38 * s;
        const fy = y - 8 * s;
        g.fillStyle(0xffffff, alpha);
        g.fillCircle(fx, fy, 8 * s);
        g.lineStyle(3, 0xffffff, alpha);
        const ay = y + 14 * s;
        g.lineBetween(fx - 14 * s, ay, fx + 14 * s, ay);
        g.fillStyle(0xffffff, alpha);
        g.fillTriangle(fx - 18 * s, ay, fx - 10 * s, ay - 5 * s, fx - 10 * s, ay + 5 * s);
        g.fillTriangle(fx + 18 * s, ay, fx + 10 * s, ay - 5 * s, fx + 10 * s, ay + 5 * s);
    }

    /** A round release button with a burst icon and a SPACE keycap under it. */
    private drawReleaseTile(g: GameObjects.Graphics, x: number, y: number, alpha: number, s: number): void {
        const cy = y - 22 * s;
        const r = 28 * s;
        g.fillStyle(KEY_FILL, 0.85 * alpha);
        g.fillCircle(x, cy, r);
        g.lineStyle(3, 0xffffff, alpha);
        g.strokeCircle(x, cy, r);
        g.lineStyle(4, 0xffffff, alpha);
        for (let k = 0; k < 8; k++) {
            const a = (Math.PI * 2 * k) / 8;
            g.lineBetween(
                x + Math.cos(a) * 10 * s, cy + Math.sin(a) * 10 * s,
                x + Math.cos(a) * 20 * s, cy + Math.sin(a) * 20 * s
            );
        }
        this.drawKeycap(g, x, y + 28 * s, 96 * s, 32 * s, alpha);
    }

    /** A round half-release button marked ½ and a Z keycap under it. */
    private drawHalfTile(g: GameObjects.Graphics, x: number, y: number, alpha: number, s: number): void {
        const cy = y - 22 * s;
        const r = 28 * s;
        g.fillStyle(KEY_FILL, 0.85 * alpha);
        g.fillCircle(x, cy, r);
        g.lineStyle(3, 0xffffff, alpha);
        g.strokeCircle(x, cy, r);
        this.drawKeycap(g, x, y + 28 * s, 44 * s, 32 * s, alpha);
    }

    private drawKeycap(g: GameObjects.Graphics, cx: number, cy: number, w: number, h: number, alpha: number): void {
        g.fillStyle(KEY_FILL, 0.85 * alpha);
        g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 5);
        g.lineStyle(2, 0xffffff, alpha);
        g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 5);
    }

    private startGame(): void {
        if (this.runner === null || !this.runner.requestStart()) return;

        this.scene.stop('Demo');
        this.scene.start('Game');
    }
}
