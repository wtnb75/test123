// The falling items of a Run, shared by the Game and the Title demo (docs/spec/items.md). Items move every
// frame, so each sprite follows its Run item by id; removed ids destroy theirs.
import type { GameObjects, Scene } from 'phaser';
import type { Item } from '../logic/items';
import type { Run } from '../logic/run';
import { itemTexture } from './ui';

export class ItemView {
    private readonly sprites = new Map<number, GameObjects.Image>();

    /** `place` puts a new sprite where it belongs (a depth or a container). */
    constructor(
        private readonly scene: Scene,
        private readonly place: (sprite: GameObjects.Image) => void,
    ) {}

    /** Starts over for a new Run: drops the old sprites and draws the Run's items. */
    reset(run: Run): void {
        for (const s of this.sprites.values()) s.destroy();
        this.sprites.clear();
        for (const it of run.items) this.add(it);
    }

    /** Moves and redraws the items (call once a frame, after the Run stepped). */
    sync(run: Run): void {
        for (const id of run.removedItemIds) {
            const s = this.sprites.get(id);
            if (!s) continue;
            s.destroy();
            this.sprites.delete(id);
        }
        for (const it of run.items) {
            const s = this.sprites.get(it.id);
            if (s) s.setPosition(it.x, it.y);
            else this.add(it);
        }
    }

    private add(it: Item): void {
        const s = this.scene.add.image(it.x, it.y, itemTexture(it.kind));
        this.place(s);
        this.sprites.set(it.id, s);
    }
}
