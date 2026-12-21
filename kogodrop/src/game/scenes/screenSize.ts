import type { Scene } from 'phaser';
import { computeScreenSize, type ScreenSize } from '../logic/screen';

/**
 * Switches the canvas to the logical size the viewport (the parent element Scale.FIT fits into) asks for,
 * when it differs. Call it at the start of a Scene, before reading the camera size.
 */
export function applyScreenSize(scene: Scene): ScreenSize {
    const { width, height } = scene.scale.parentSize;
    const size = computeScreenSize(width, height);
    if (size.width !== scene.scale.gameSize.width || size.height !== scene.scale.gameSize.height) {
        scene.scale.setGameSize(size.width, size.height);
    }
    return size;
}
