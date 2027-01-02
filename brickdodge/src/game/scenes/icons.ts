// Scene-side pictograms of the wordless screens (AGENTS.md 4.7): the result markers and the pause
// resume badge, drawn with Graphics. The kinds, colours and positions live in ../logic/wordless.ts.
import type { GameObjects, Scene } from 'phaser';
import type { ResultMarker } from '../logic/wordless';

/** Draws one result marker centred at (x, y) with a half size of `r` (logical px). */
export function drawResultMarker(
    g: GameObjects.Graphics,
    kind: ResultMarker,
    x: number,
    y: number,
    r: number,
    color: number,
): void {
    switch (kind) {
        case 'survival': // clock
            g.lineStyle(Math.max(2, r * 0.16), color, 1);
            g.strokeCircle(x, y, r * 0.85);
            g.lineBetween(x, y, x, y - r * 0.55);
            g.lineBetween(x, y, x + r * 0.4, y + r * 0.18);
            break;
        case 'stepOver': // a jump arc over a ball
            g.lineStyle(Math.max(2, r * 0.16), color, 1);
            g.beginPath();
            g.arc(x, y + r * 0.45, r * 1.05, Math.PI * 1.15, Math.PI * 1.85, false);
            g.strokePath();
            g.fillStyle(color, 1);
            g.fillCircle(x, y + r * 0.55, r * 0.3);
            break;
        case 'stomp': // a downward arrow onto a ball
            g.fillStyle(color, 1);
            g.fillRect(x - r * 0.18, y - r * 0.9, r * 0.36, r * 0.7);
            g.fillTriangle(x - r * 0.55, y - r * 0.25, x + r * 0.55, y - r * 0.25, x, y + r * 0.35);
            g.fillCircle(x, y + r * 0.7, r * 0.28);
            break;
        case 'escape': // a downward arrow through a gap in the floor
            g.lineStyle(Math.max(2, r * 0.16), color, 1);
            g.lineBetween(x - r * 0.9, y - r * 0.3, x - r * 0.35, y - r * 0.3);
            g.lineBetween(x + r * 0.35, y - r * 0.3, x + r * 0.9, y - r * 0.3);
            g.fillStyle(color, 1);
            g.fillRect(x - r * 0.16, y - r * 0.9, r * 0.32, r * 0.8);
            g.fillTriangle(x - r * 0.5, y + r * 0.1, x + r * 0.5, y + r * 0.1, x, y + r * 0.75);
            break;
    }
}

/** The pause veil's resume badge: a ring around a play triangle (no text). */
export function drawResumeBadge(scene: Scene, size: number, color: number): GameObjects.Container {
    const container = scene.add.container(0, 0);
    const graphics = scene.add.graphics();
    graphics.lineStyle(Math.max(2, size * 0.07), color, 1);
    graphics.strokeCircle(0, 0, size / 2);
    graphics.fillStyle(color, 1);
    const t = size * 0.42;
    graphics.fillTriangle(-t * 0.5, -t * 0.62, -t * 0.5, t * 0.62, t * 0.72, 0);
    container.add(graphics);
    return container;
}
