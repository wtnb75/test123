import { Scale, type GameObjects, type Scene } from 'phaser';
import { promptFontSize, ROTATE_PROMPT_TEXT, rotatePromptScale } from '../logic/screen';

/** Depth of the rotate notice: above every other object (HUD, pause veil, flash). */
const PROMPT_DEPTH = 1000;
const PROMPT_DIM_ALPHA = 0.92;
/** Runs past every edge so a camera shake still running when the notice appears never uncovers one. */
const PROMPT_BLEED = 40;
const PROMPT_FONT_PX = 24;

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and its FIT scale
 * is below the threshold in `logic/screen` (docs/spec.md "画面の大きさ（論理サイズ）").
 * While `active` the Scene ignores input (and Game holds its clock). It follows the screen size on
 * its own and removes its listener on shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly layer: GameObjects.Container;
    private readonly text: GameObjects.Text;
    /** Whether `onChange` has been called at least once (the construction call). */
    private reported = false;

    /** `onChange` runs whenever the notice appears or disappears (and once at construction). */
    constructor(
        private readonly scene: Scene,
        private readonly onChange?: (active: boolean) => void,
    ) {
        const { width, height } = scene.scale.gameSize;
        // The notice is drawn in world coordinates: follow the camera scroll of a Scene that centres
        // a 540 x 960 layout on a taller screen (Title, Result), so the notice covers the whole view.
        const camera = scene.cameras.main;
        const centerX = camera.scrollX + width / 2;
        const centerY = camera.scrollY + height / 2;
        const bg = scene.add
            .rectangle(centerX, centerY, width + 2 * PROMPT_BLEED, height + 2 * PROMPT_BLEED, 0x000000, PROMPT_DIM_ALPHA);
        this.text = scene.add
            .text(centerX, centerY, ROTATE_PROMPT_TEXT, {
                fontFamily: 'sans-serif',
                fontSize: PROMPT_FONT_PX,
                color: '#ffffff',
                align: 'center',
            })
            .setOrigin(0.5);
        this.layer = scene.add.container(0, 0, [bg, this.text]).setDepth(PROMPT_DEPTH).setVisible(false);
        bg.setInteractive(); // swallows taps on whatever is underneath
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
