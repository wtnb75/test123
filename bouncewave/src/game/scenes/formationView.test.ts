// The sprite bookkeeping of FormationView, with a fake Scene (no Phaser).
import type { GameObjects, Scene } from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { createRun } from '../logic/run';
import { FormationView } from './formationView';

vi.mock('./ui', () => ({ TEX: { enemy: 'enemy' }, enemyTexture: () => 'enemy' }));

function setup() {
    const alive = new Set<object>();
    const image = (_x: number, _y: number, key: string) => {
        const s = {
            texture: { key },
            visible: true,
            setPosition: () => s,
            setAlpha: () => s,
            setVisible: (v: boolean) => ((s.visible = v), s),
            setScale: () => s,
            setTexture: () => s,
            destroy: () => alive.delete(s),
        };
        alive.add(s);
        return s;
    };
    const scene = { add: { image }, tweens: { add: () => {}, killTweensOf: () => {} } } as unknown as Scene;
    const run = createRun(800, () => 0.5);
    const view = new FormationView(scene, (_s: GameObjects.Image) => {}, true);
    view.reset(run);
    run.formationSpawned = false; // a step clears it before the view syncs
    const shown = () => [...alive].filter((s) => (s as { visible: boolean }).visible).length;
    return { run, view, shown };
}

describe('FormationView', () => {
    it('leaves no sprite behind for an enemy that returns and is shot in the same step', () => {
        const { run, view, shown } = setup();
        const [dead] = run.formation.enemies.splice(17, 1);
        run.killedEnemyIds.push(dead.id);
        view.sync(run);
        expect(shown()).toBe(17);
        // The next step returns it and a ball takes it down again at once.
        run.killedEnemyIds.length = 0;
        run.revived.push(dead);
        run.killedEnemyIds.push(dead.id);
        view.sync(run);
        expect(shown()).toBe(17);
    });

    it('hides the ghost of a cell that is outside the walls', () => {
        const { run, view, shown } = setup();
        const [dead] = run.formation.enemies.splice(17, 1);
        run.killedEnemyIds.push(dead.id);
        run.formation.fallen.push({ enemy: dead, timer: 0.5 });
        view.sync(run);
        expect(shown()).toBe(18); // 17 enemies and the ghost
        run.killedEnemyIds.length = 0;
        dead.rect.x = 644;
        view.sync(run);
        expect(shown()).toBe(17);
        dead.rect.x = 300;
        view.sync(run);
        expect(shown()).toBe(18);
    });
});
