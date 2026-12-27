import { Scale, type GameObjects, type Scene } from 'phaser';
import { promptFontSize, ROTATE_PROMPT_TEXT, rotatePromptScale } from '../core/screen';

/** Depth of the rotate notice: above every other object (HUD, controller, pause veil). */
const PROMPT_DEPTH = 1000;
const PROMPT_DIM_ALPHA = 0.92;
/** Runs past every edge so a camera shake still running when the notice appears never uncovers one. */
const PROMPT_BLEED = 40;

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and its FIT
 * scale is below the threshold in `core/screen` (docs/spec.md「画面の大きさと回転の案内」).
 * While `active` the Scene ignores input and holds its clock. It follows the screen size on its
 * own and removes its listener on shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly bg: GameObjects.Rectangle;
    private readonly layer: GameObjects.Container;
    private readonly text: GameObjects.Text;
    /** Whether `onChange` has been called at least once (the construction call). */
    private reported = false;

    /** `onChange` runs whenever the notice appears or disappears (and once at construction). */
    constructor(
        private readonly scene: Scene,
        private readonly onChange?: (active: boolean) => void
    ) {
        const { width, height } = scene.scale.gameSize;
        this.bg = scene.add
            .rectangle(width / 2, height / 2, width + 2 * PROMPT_BLEED, height + 2 * PROMPT_BLEED, 0x000000, PROMPT_DIM_ALPHA);
        this.text = scene.add
            .text(width / 2, height / 2, ROTATE_PROMPT_TEXT, {
                fontFamily: 'monospace',
                fontSize: 24,
                color: '#ffffff',
                align: 'center'
            })
            .setOrigin(0.5);
        this.layer = scene.add.container(0, 0, [this.bg, this.text]).setDepth(PROMPT_DEPTH).setVisible(false);
        this.bg.setInteractive(); // swallows taps on whatever is underneath
        scene.scale.on(Scale.Events.RESIZE, this.refresh, this);
        scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, this.refresh, this));
        this.refresh();
    }

    refresh(): void {
        const parent = this.scene.scale.parentSize;
        const scale = rotatePromptScale(parent.width, parent.height, this.scene.scale.gameSize);
        const next = scale !== null;
        if (next) this.text.setFontSize(promptFontSize(scale));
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
