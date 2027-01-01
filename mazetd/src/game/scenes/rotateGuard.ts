import { Scale, type GameObjects, type Scene } from 'phaser';
import { rotatePromptScale } from '../logic/screen';

/** Depth of the rotate notice: above every other object (HUD, board, buttons, effects). */
const PROMPT_DEPTH = 1000;
const PROMPT_DIM_ALPHA = 0.92;
/** Runs past every edge so nothing behind it shows through at the border. */
const PROMPT_BLEED = 40;
const ICON = { phoneW: 120, phoneH: 210, phoneR: 22, stroke: 8, arrowR: 140, arrowHead: 28 };

/**
 * The notice's icon: a portrait phone outline with a turning arrow around it (no text; AGENTS.md 4.7).
 * The arrow ends in a head pointing the way the phone turns.
 */
function drawRotateIcon(g: GameObjects.Graphics, x: number, y: number): void {
    const { phoneW, phoneH, phoneR, stroke, arrowR, arrowHead } = ICON;
    g.lineStyle(stroke, 0xffffff, 1).strokeRoundedRect(x - phoneW / 2, y - phoneH / 2, phoneW, phoneH, phoneR);
    g.lineStyle(stroke * 0.6, 0xffffff, 1).lineBetween(
        x - phoneW * 0.19,
        y + phoneH / 2 - stroke * 2.5,
        x + phoneW * 0.19,
        y + phoneH / 2 - stroke * 2.5
    );
    const color = 0xffe680;
    const from = Math.PI * 1.15;
    const tip = Math.PI * 1.45;
    g.lineStyle(stroke, color, 1).beginPath().arc(x, y, arrowR, from, tip).strokePath();
    const tx = x + Math.cos(tip) * arrowR;
    const ty = y + Math.sin(tip) * arrowR;
    const nx = Math.cos(tip);
    const ny = Math.sin(tip);
    const ux = -Math.sin(tip);
    const uy = Math.cos(tip);
    const baseX = tx - ux * arrowHead * 0.2;
    const baseY = ty - uy * arrowHead * 0.2;
    g.fillStyle(color, 1).fillTriangle(
        tx + ux * arrowHead,
        ty + uy * arrowHead,
        baseX + nx * arrowHead,
        baseY + ny * arrowHead,
        baseX - nx * arrowHead,
        baseY - ny * arrowHead
    );
}

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and its FIT
 * scale is below the threshold in `logic/screen` (docs/spec.md "画面サイズ").
 * While `active` the Scene ignores input, and `Game` holds its clock and update. It follows the
 * screen size on its own and removes its listener on shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly layer: GameObjects.Container;
    /** Whether `onChange` has been called at least once (the construction call). */
    private reported = false;

    /** `onChange` runs whenever the notice appears or disappears (and once at construction). */
    constructor(
        private readonly scene: Scene,
        private readonly onChange?: (active: boolean) => void
    ) {
        const { width, height } = scene.scale.gameSize;
        const bg = scene.add
            .rectangle(width / 2, height / 2, width + 2 * PROMPT_BLEED, height + 2 * PROMPT_BLEED, 0x000000, PROMPT_DIM_ALPHA);
        const icon = scene.add.graphics();
        drawRotateIcon(icon, width / 2, height / 2);
        this.layer = scene.add.container(0, 0, [bg, icon]).setDepth(PROMPT_DEPTH).setVisible(false);
        bg.setInteractive(); // swallows taps on whatever is underneath
        scene.scale.on(Scale.Events.RESIZE, this.refresh, this);
        scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, this.refresh, this));
        this.refresh();
    }

    refresh(): void {
        const { parentSize } = this.scene.scale;
        const scale = rotatePromptScale(parentSize.width, parentSize.height);
        const next = scale !== null;
        const changed = next !== this.active || !this.reported;
        this.active = next;
        this.layer.setVisible(next);
        // Only a real change (or the first report) reaches the Scene.
        if (changed) {
            this.reported = true;
            this.onChange?.(next);
        }
    }
}
