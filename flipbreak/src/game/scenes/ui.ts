import { BestStore } from 'best-store';
import { Scale, type GameObjects, type Input, type Scene } from 'phaser';
import { BUTTON_H, BUTTON_W, H, RESULT_FONT_SIZE, ROTATE_ICON, SCENE_FADE_DURATION, W } from '../params';
import { GAME_ID } from '../logic/best';
import { rotatePromptScale } from '../logic/screen';

export const UI_FONT = 'sans-serif';
export const BG_COLOR = 0x10162b;

/** Draw order, back to front (docs/spec.md "Game"). */
export const DEPTH = {
    walls: 5,
    blocks: 10,
    breakFlash: 12,
    bumpers: 15,
    hud: 20,
    hint: 25,
    flippers: 30,
    trail: 35,
    ball: 40,
    pop: 45,
    damage: 48,
    center: 50,
    pause: 90,
    prompt: 100,
} as const;

/** Every Scene fades in from black; input is accepted meanwhile. */
export const fadeInScene = (scene: Scene): void => {
    scene.cameras.main.fadeIn(SCENE_FADE_DURATION * 1000);
};

/** One store for the whole page, so the in-memory fallback survives Scene changes. */
export const bestStore = new BestStore(GAME_ID);

export const addLabel = (scene: Scene, x: number, y: number, text: string, size: number, color = '#ffffff') =>
    scene.add.text(x, y, text, { fontFamily: UI_FONT, fontSize: `${size}px`, color, align: 'center' }).setOrigin(0.5);

/**
 * A pointing-hand icon whose fingertip sits at the container's origin (the guide and the Title demo's
 * fingers). The hand extends downwards from the fingertip; rotate the container to point it elsewhere.
 * `radius` is the fingertip radius in logical px. Drawn with Graphics, no image assets.
 */
export function addFinger(scene: Scene, radius: number, color = 0xffffff): GameObjects.Container {
    const r = radius;
    const draw = (g: GameObjects.Graphics, fill: number) => {
        g.fillStyle(fill, 1);
        g.fillCircle(0, 0, r);
        g.fillRoundedRect(-r * 0.95, 0, r * 1.9, r * 3.1, r * 0.9);
        g.fillEllipse(r * 0.35, r * 3.2, r * 3.0, r * 2.2);
    };
    const shadow = scene.add.graphics();
    draw(shadow, 0x10161f);
    shadow.setAlpha(0.55).setPosition(r * 0.28, r * 0.32);
    const hand = scene.add.graphics();
    draw(hand, color);
    hand.lineStyle(Math.max(2, r * 0.18), 0x10161f, 1);
    hand.strokeCircle(0, 0, r);
    hand.strokeRoundedRect(-r * 0.95, 0, r * 1.9, r * 3.1, r * 0.9);
    return scene.add.container(0, 0, [shadow, hand]);
}

/** A play triangle in a circle: resume from pause (no text). */
export function drawPlayIcon(g: GameObjects.Graphics, x: number, y: number, radius: number): void {
    g.lineStyle(4, 0xffffff, 1).strokeCircle(x, y, radius);
    g.fillStyle(0xffffff, 1).fillTriangle(
        x - radius * 0.35, y - radius * 0.5,
        x - radius * 0.35, y + radius * 0.5,
        x + radius * 0.55, y,
    );
}

/** The rotate notice's icon: a phone outline with a turning arrow around it (no text). */
export function drawRotateIcon(g: GameObjects.Graphics, x: number, y: number): void {
    const { phoneWidth, phoneHeight, phoneRadius, stroke, arrowRadius, arrowHead } = ROTATE_ICON;
    g.lineStyle(stroke, 0xffffff, 1).strokeRoundedRect(
        x - phoneWidth / 2, y - phoneHeight / 2, phoneWidth, phoneHeight, phoneRadius,
    );
    // The home bar near the bottom of the phone.
    g.lineStyle(stroke * 0.6, 0xffffff, 1).lineBetween(
        x - phoneWidth * 0.19, y + phoneHeight / 2 - stroke * 2.5,
        x + phoneWidth * 0.19, y + phoneHeight / 2 - stroke * 2.5,
    );
    // The turning arrow over the top, ending in a head that points the way the phone turns.
    const color = 0xffe680;
    const from = Math.PI * 1.15;
    const tip = Math.PI * 1.45;
    g.lineStyle(stroke, color, 1).beginPath().arc(x, y, arrowRadius, from, tip).strokePath();
    const tx = x + Math.cos(tip) * arrowRadius;
    const ty = y + Math.sin(tip) * arrowRadius;
    const nx = Math.cos(tip);
    const ny = Math.sin(tip);
    const ux = -Math.sin(tip);
    const uy = Math.cos(tip);
    const baseX = tx - ux * arrowHead * 0.2;
    const baseY = ty - uy * arrowHead * 0.2;
    g.fillStyle(color, 1).fillTriangle(
        tx + ux * arrowHead, ty + uy * arrowHead,
        baseX + nx * arrowHead, baseY + ny * arrowHead,
        baseX - nx * arrowHead, baseY - ny * arrowHead,
    );
}

/**
 * A button that fires when pressed and released on it (sliding off and back before releasing still counts).
 * A finger already down when the Scene started (one that was holding a flipper) never pressed it here, so
 * releasing it does nothing.
 */
export function addButton(
    scene: Scene,
    x: number,
    y: number,
    label: string,
    onPress: () => void,
    width = BUTTON_W,
    depth = 0,
    accepting: () => boolean = () => true,
): GameObjects.Rectangle {
    const box = scene.add
        .rectangle(x, y, width, BUTTON_H, 0x2f6fd6)
        .setStrokeStyle(3, 0xffffff)
        .setDepth(depth)
        .setInteractive({ useHandCursor: true });
    // The label is kept on the box, so an effect can move both together (the START pulse).
    box.setData('label', addLabel(scene, x, y, label, RESULT_FONT_SIZE).setDepth(depth));
    // The pointer (finger or mouse) that pressed this button; -1 when none.
    let armedBy = -1;
    box.on('pointerdown', (p: Input.Pointer) => {
        if (accepting()) armedBy = p.id;
    });
    // That same pointer released anywhere else, on the canvas or off it: forget the press.
    const disarm = (p: Input.Pointer) => {
        if (p.id === armedBy) armedBy = -1;
    };
    scene.input.on('pointerup', disarm);
    scene.input.on('pointerupoutside', disarm);
    scene.events.once('shutdown', () => {
        scene.input.off('pointerup', disarm);
        scene.input.off('pointerupoutside', disarm);
    });
    box.on('pointerup', (p: Input.Pointer) => {
        if (p.id !== armedBy) return;
        armedBy = -1;
        // A touch the OS cancelled (a gesture, an incoming call) arrives as an up event too: not a release.
        if (!p.wasCanceled) onPress();
    });
    return box;
}

/**
 * Full-screen "rotate to portrait" notice, shown while the viewport is landscape and too small to read.
 * It shows a phone with a turning arrow and no text. Its listener is removed on Scene shutdown.
 */
export class RotateGuard {
    active = false;
    private readonly layer: GameObjects.Container;

    constructor(private readonly scene: Scene) {
        const bg = scene.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.92);
        const icon = scene.add.graphics();
        drawRotateIcon(icon, W / 2, H / 2);
        this.layer = scene.add.container(0, 0, [bg, icon]).setDepth(DEPTH.prompt).setVisible(false);
        bg.setInteractive(); // swallows taps on whatever is underneath
        scene.scale.on(Scale.Events.RESIZE, this.refresh, this);
        scene.events.once('shutdown', () => scene.scale.off(Scale.Events.RESIZE, this.refresh, this));
        this.refresh();
    }

    refresh(): void {
        // The area Scale.FIT fits the canvas into (the parent element), so the scale matches the real one.
        const { width, height } = this.scene.scale.parentSize;
        const next = rotatePromptScale(width, height) !== null;
        if (next === this.active) return;
        this.active = next;
        this.layer.setVisible(next);
    }
}
