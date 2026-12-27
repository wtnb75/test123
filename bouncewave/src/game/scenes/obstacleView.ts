// The obstacle blocks of a Run, shared by the Game and the Title demo (docs/spec/obstacles.md). Blocks stand still
// while they exist, so their sprites are rebuilt only when Run.obstacles becomes a different array (a new wave or
// crushed blocks).
import type { GameObjects, Scene } from 'phaser';
import type { Run } from '../logic/run';
import { TEX } from './ui';

export class ObstacleView {
    private readonly sprites: GameObjects.Image[] = [];
    private shown: Run['obstacles'] | undefined;

    /** `place` puts a new sprite where it belongs (a depth or a container). */
    constructor(
        private readonly scene: Scene,
        private readonly place: (sprite: GameObjects.Image) => void,
    ) {}

    /** Starts over for a new Run: drops the old blocks and draws the Run's. */
    reset(run: Run): void {
        this.shown = undefined;
        this.sync(run);
    }

    /** Redraws the blocks if the list changed. Call once a frame, after the Run stepped. */
    sync(run: Run): void {
        if (run.obstacles === this.shown) return;
        this.shown = run.obstacles;
        for (const s of this.sprites) s.destroy();
        this.sprites.length = 0;
        for (const rc of run.obstacles) {
            const s = this.scene.add.image(rc.x, rc.y, TEX.obstacle);
            this.place(s);
            this.sprites.push(s);
        }
    }
}
