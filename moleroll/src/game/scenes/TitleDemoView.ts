// The Title's demo behind the texts (docs/spec/title-demo.md "見た目"). It draws the cube, moles and hit rings,
// dimmed so the Title's texts stay readable; no input, no timers, no storage.
import type { GameObjects, Scene } from 'phaser';
import { DEMO_ALPHA, HIT_RING_END_RADIUS_PX, HIT_RING_START_RADIUS_PX, HIT_RING_STROKE_PX } from '../params';
import type { DemoFrame } from '../logic/demo';
import type { Point } from '../logic/math';
import { stageShape } from '../logic/stage';
import { ShapeView } from './ShapeView';

const RING_COLOR = 0xffe066;

export class TitleDemoView {
    private readonly board: ShapeView;
    private readonly rings: GameObjects.Graphics;

    constructor(scene: Scene, origin: Point) {
        this.board = new ShapeView(scene, stageShape(1), origin);
        this.rings = scene.add.graphics();
    }

    draw(frame: DemoFrame): void {
        this.board.draw(frame, false);
        const g = this.rings;
        g.clear();
        for (const ring of frame.rings) {
            const radius =
                HIT_RING_START_RADIUS_PX + (HIT_RING_END_RADIUS_PX - HIT_RING_START_RADIUS_PX) * ring.progress;
            g.lineStyle(HIT_RING_STROKE_PX, RING_COLOR, 1 - ring.progress);
            g.strokeCircle(ring.x, ring.y, radius);
        }
    }

    /** The rebuild fade (0..1) scales the whole dimmed demo layer. */
    setOpacity(opacity: number): void {
        const alpha = DEMO_ALPHA * opacity;
        this.board.setAlpha(alpha);
        this.rings.setAlpha(alpha);
    }
}
