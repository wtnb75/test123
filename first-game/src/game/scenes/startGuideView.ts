import type * as Phaser from 'phaser';
import {
    START_GUIDE_FINGER_COLOR,
    START_GUIDE_FINGER_RADIUS,
    START_GUIDE_FINGER_STROKE,
    START_GUIDE_KEY_CAP,
    START_GUIDE_KEYS,
    START_GUIDE_RING_COLOR,
    guideFingerCenter,
    guideKeyRow,
    guideRingRadius,
    guideTargetCell,
    startGuideFrame,
    type StartGuideCue
} from '../core/startGuide';
import type { InputKind } from '../core/hudText';
import type { Position, Stage } from '../core/types';

/** What the guide needs to place the tapped-cell ring: the stage, the room's origin (px) and the cell size (px). */
export type StartGuideContext = { stage: Stage; origin: Position; cell: number };

/** Above the virtual controls (30..34) and the HUD, below the game-over cover (40) and buttons (50). */
const GUIDE_DEPTH = 36;
/** Above the HUD band (7) and the exit arrows (10), on the board's own coordinates (scrolls with it). */
const GUIDE_WORLD_DEPTH = 12;
const KEY_CAP_RADIUS = 6;
const KEY_FONT_SIZE = 18;

/**
 * The first-move guide of a game that just started (docs/spec/start-guide.md): a finger dragging the pad,
 * a pulsing ring on the next cell (touch with the pad hidden), or the row of arrow-key caps (keys).
 * It never takes input: presses pass through to the board and the controls.
 */
export class StartGuideView
{
    private readonly scene: Phaser.Scene;
    private readonly screen: Phaser.GameObjects.Graphics;
    private readonly world: Phaser.GameObjects.Graphics;
    private readonly keyLabels: Phaser.GameObjects.Text[];
    private active = false;
    private cue: StartGuideCue | null = null;
    private elapsed = 0;
    private drawn = false;

    constructor (scene: Phaser.Scene)
    {
        this.scene = scene;
        this.screen = scene.add.graphics().setScrollFactor(0).setDepth(GUIDE_DEPTH);
        this.world = scene.add.graphics().setDepth(GUIDE_WORLD_DEPTH);
        this.keyLabels = START_GUIDE_KEYS.map((arrow) => scene.add.text(0, 0, arrow, {
            fontFamily: 'monospace',
            fontSize: KEY_FONT_SIZE,
            fontStyle: 'bold',
            color: '#f8fafc'
        }).setOrigin(0.5).setScrollFactor(0).setDepth(GUIDE_DEPTH + 1).setVisible(false));
    }

    /** What the guide shows now (the QA view reads it). */
    get state (): { visible: boolean; cue: StartGuideCue | null }
    {
        return { visible: this.active, cue: this.active ? this.cue : null };
    }

    /** Shows the guide from its first frame (a stage that starts a game: first Game, RETRY, NEW GAME, dev jump). */
    start (): void
    {
        this.active = true;
        this.elapsed = 0;
        this.cue = null;
    }

    /** Hides the guide (a first action, a death, a goal, a floor fade or leaving the Scene). */
    dismiss (): void
    {
        this.active = false;
        this.cue = null;
        this.clear();
    }

    /** Advances the guide and draws it; while it is not active it only clears what was drawn. */
    update (deltaMs: number, input: InputKind, padHidden: boolean, ctx: StartGuideContext): void
    {
        if (!this.active) {
            this.clear();
            return;
        }
        this.elapsed += deltaMs;
        const frame = startGuideFrame(input, padHidden, this.elapsed, this.active);
        this.cue = frame.cue;
        this.draw(frame.pulse, ctx);
    }

    destroy (): void
    {
        this.active = false;
        this.cue = null;
        this.screen.destroy();
        this.world.destroy();
        for (const label of this.keyLabels) {
            label.destroy();
        }
    }

    private clear (): void
    {
        if (!this.drawn) {
            return;
        }
        this.drawn = false;
        this.screen.clear();
        this.world.clear();
        for (const label of this.keyLabels) {
            label.setVisible(false);
        }
    }

    private draw (pulse: number, ctx: StartGuideContext): void
    {
        this.drawn = true;
        this.screen.clear();
        this.world.clear();
        const width = this.scene.scale.width;
        const height = this.scene.scale.height;
        const showKeys = this.cue === 'keys';
        for (const label of this.keyLabels) {
            label.setVisible(showKeys);
        }
        if (this.cue === 'keys') {
            this.drawKeys(width, height, pulse);
        } else if (this.cue === 'pad') {
            this.drawFinger(width, height, pulse);
        } else if (this.cue === 'tap') {
            this.drawRing(ctx, pulse);
        }
    }

    /** Four arrow-key caps centred at the bottom; the right arrow's cap is lit with the pulse. */
    private drawKeys (width: number, height: number, pulse: number): void
    {
        const row = guideKeyRow(width, height);
        const g = this.screen;
        const half = START_GUIDE_KEY_CAP / 2;
        this.keyLabels.forEach((label, i) => {
            const cap = row.caps[i];
            const lit = i === START_GUIDE_KEYS.length - 1;
            g.fillStyle(lit ? 0x60a5fa : 0x1e3a5f, lit ? 0.25 + 0.6 * pulse : 0.7);
            g.fillRoundedRect(cap.x - half, cap.y - half, START_GUIDE_KEY_CAP, START_GUIDE_KEY_CAP, KEY_CAP_RADIUS);
            g.lineStyle(2, 0x93c5fd, 0.95);
            g.strokeRoundedRect(cap.x - half, cap.y - half, START_GUIDE_KEY_CAP, START_GUIDE_KEY_CAP, KEY_CAP_RADIUS);
            label.setPosition(cap.x, cap.y);
        });
    }

    /** A finger on the pad: a filled circle sliding right along the pad radius, with a pulsing halo. */
    private drawFinger (width: number, height: number, pulse: number): void
    {
        const c = guideFingerCenter(width, height, pulse);
        const g = this.screen;
        g.lineStyle(2, 0x60a5fa, 0.85 - 0.5 * pulse);
        g.strokeCircle(c.x, c.y, START_GUIDE_FINGER_RADIUS + 6 + 6 * pulse);
        g.fillStyle(START_GUIDE_FINGER_COLOR, 0.92);
        g.fillCircle(c.x, c.y, START_GUIDE_FINGER_RADIUS);
        g.lineStyle(2, START_GUIDE_FINGER_STROKE, 0.9);
        g.strokeCircle(c.x, c.y, START_GUIDE_FINGER_RADIUS);
    }

    /** A ring pulsing on the next cell of the board (world coordinates: it stays on the cell while the camera moves). */
    private drawRing (ctx: StartGuideContext, pulse: number): void
    {
        const cell = guideTargetCell(ctx.stage);
        const cx = ctx.origin.x + (cell.x + 0.5) * ctx.cell;
        const cy = ctx.origin.y + (cell.y + 0.5) * ctx.cell;
        const g = this.world;
        g.lineStyle(3, START_GUIDE_RING_COLOR, 0.55 + 0.45 * pulse);
        g.strokeCircle(cx, cy, guideRingRadius(ctx.cell, pulse));
        g.fillStyle(START_GUIDE_RING_COLOR, 0.35 + 0.35 * pulse);
        g.fillCircle(cx, cy, Math.max(3, ctx.cell * 0.12));
    }
}
