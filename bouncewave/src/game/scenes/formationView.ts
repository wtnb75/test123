// The enemy sprites of a Run, shared by the Game and the Title demo: small fry, the boss and the ghosts that
// announce a return (docs/spec/boss-target.md "Look").
import type { GameObjects, Scene } from 'phaser';
import { RESPAWN_POP_DURATION, RESPAWN_POP_FROM } from '../params';
import { ghostAlpha, insideWalls, type Enemy } from '../logic/formation';
import type { Run } from '../logic/run';
import { enemyTexture } from './ui';

export class FormationView {
    private readonly enemies = new Map<number, GameObjects.Image>();
    private readonly ghosts = new Map<number, GameObjects.Image>();

    /** `place` puts a new sprite where it belongs (a depth or a container). `pop`: returning enemies grow in. */
    constructor(
        private readonly scene: Scene,
        private readonly place: (sprite: GameObjects.Image) => void,
        private readonly pop: boolean,
    ) {}

    /** Drops every sprite and draws the Run's formation. */
    reset(run: Run): void {
        for (const s of this.enemies.values()) this.destroy(s);
        this.enemies.clear();
        this.clearGhosts();
        for (const e of run.formation.enemies) this.add(e);
    }

    /** Draws the state after a step (reads that step's outputs: killed and returned enemies, new wave). */
    sync(run: Run): void {
        // Returns come first: an enemy can return and be shot down again within one step.
        for (const e of run.revived) {
            const s = this.add(e);
            this.ghosts.get(e.id)?.destroy();
            this.ghosts.delete(e.id);
            if (!this.pop) continue;
            s.setScale(RESPAWN_POP_FROM);
            this.scene.tweens.add({ targets: s, scale: 1, duration: RESPAWN_POP_DURATION * 1000 });
        }
        for (const id of run.killedEnemyIds) {
            const s = this.enemies.get(id);
            if (s) this.destroy(s);
            this.enemies.delete(id);
        }
        if (run.formationSpawned) for (const e of run.formation.enemies) this.add(e);
        // Both axes: the formation moves sideways and drops on every turn. The boss's frame shows its hits left.
        for (const e of run.formation.enemies) {
            const s = this.enemies.get(e.id);
            if (!s) continue;
            s.setPosition(e.rect.x, e.rect.y);
            const tex = enemyTexture(e);
            if (s.texture.key !== tex) s.setTexture(tex);
        }
        this.syncGhosts(run);
    }

    private syncGhosts(run: Run): void {
        const fallen = run.formation.fallen;
        if (fallen.length === 0) {
            this.clearGhosts(); // the wave was cleared
            return;
        }
        for (const { enemy, timer } of fallen) {
            const alpha = ghostAlpha(timer);
            if (alpha === 0 || !insideWalls(enemy)) {
                this.ghosts.get(enemy.id)?.setVisible(false); // too early, or the cell has slid past a wall
                continue;
            }
            let s = this.ghosts.get(enemy.id);
            if (!s) {
                s = this.scene.add.image(enemy.rect.x, enemy.rect.y, enemyTexture(enemy));
                this.place(s);
                this.ghosts.set(enemy.id, s);
            }
            s.setPosition(enemy.rect.x, enemy.rect.y).setAlpha(alpha).setVisible(true);
        }
    }

    private add(e: Enemy): GameObjects.Image {
        const s = this.scene.add.image(e.rect.x, e.rect.y, enemyTexture(e));
        this.place(s);
        this.enemies.set(e.id, s);
        return s;
    }

    private destroy(s: GameObjects.Image): void {
        this.scene.tweens.killTweensOf(s);
        s.destroy();
    }

    private clearGhosts(): void {
        for (const s of this.ghosts.values()) s.destroy();
        this.ghosts.clear();
    }
}
