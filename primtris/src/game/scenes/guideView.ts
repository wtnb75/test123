import type { GameObjects } from 'phaser';

import type { GuideShape } from '../logic/guide';

/** Draws the shapes of an operation guide on `graphics` (the previous frame is cleared). */
export function drawGuideShapes (graphics: GameObjects.Graphics, shapes: readonly GuideShape[]): void {
    graphics.clear();

    for (const shape of shapes) {
        switch (shape.kind) {
            case 'line':
                graphics.lineStyle(shape.width, shape.color, shape.alpha);
                graphics.lineBetween(shape.x1, shape.y1, shape.x2, shape.y2);
                break;
            case 'circle':
                graphics.fillStyle(shape.color, shape.alpha);
                graphics.fillCircle(shape.x, shape.y, shape.r);
                break;
            case 'ring':
                graphics.lineStyle(shape.width, shape.color, shape.alpha);
                graphics.strokeCircle(shape.x, shape.y, shape.r);
                break;
            case 'triangle':
                graphics.fillStyle(shape.color, shape.alpha);
                graphics.fillTriangle(
                    shape.points[0], shape.points[1],
                    shape.points[2], shape.points[3],
                    shape.points[4], shape.points[5]
                );
                break;
        }
    }
}
