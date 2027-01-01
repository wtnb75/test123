import type { GameObjects, Scene } from 'phaser';
import { computeScreenSize } from '../logic/layout';

export const BG_COLOR = '#14181f';

/** Picks the logical size from the parent element on entering a Scene. */
export function applyScreenSize(scene: Scene): void {
    const { width, height } = scene.scale.parentSize;
    const size = computeScreenSize(width, height);
    if (size.height !== scene.scale.height) scene.scale.setGameSize(size.width, size.height);
}

export function addLabel(scene: Scene, x: number, y: number, text: string, size: number, color = '#ffffff'): GameObjects.Text {
    return scene.add
        .text(x, y, text, { fontFamily: 'sans-serif', fontSize: `${size}px`, color, align: 'center' })
        .setOrigin(0.5);
}

/** A label whose left edge is at `x`, centred vertically on `y`. */
export function addLeftLabel(
    scene: Scene,
    x: number,
    y: number,
    text: string,
    size: number,
    color = '#ffffff',
): GameObjects.Text {
    return scene.add
        .text(x, y, text, { fontFamily: 'sans-serif', fontSize: `${size}px`, color, align: 'left' })
        .setOrigin(0, 0.5);
}

/** Listens on the window until the Scene shuts down. */
export function listen<K extends keyof WindowEventMap>(
    scene: Scene,
    type: K,
    handler: (event: WindowEventMap[K]) => void,
): void {
    window.addEventListener(type, handler);
    scene.events.once('shutdown', () => window.removeEventListener(type, handler));
}
