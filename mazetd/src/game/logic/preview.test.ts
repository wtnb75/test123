import { describe, expect, it } from 'vitest';
import { WAVE_MAX } from './config';
import { previewForPhase, wavePreview } from './preview';
import { createGame, startWave, update, type Enemy } from './world';
import { enemyCount, enemyHp, enemyKind, type EnemyKind } from './wave';

// The ten previews written in spec/wave-preview.md (hand-copied from the spec table).
const SPEC_PREVIEWS: ReadonlyArray<readonly [number, ReadonlyArray<readonly [EnemyKind, number]>, number, boolean]> = [
    [1, [['normal', 8]], 24, false],
    [2, [['normal', 10]], 50, false],
    [3, [['normal', 9], ['fast', 3]], 75, false],
    [4, [['normal', 9], ['fast', 3], ['flyer', 2]], 114, false],
    [5, [['normal', 6], ['fast', 4], ['tank', 4], ['flyer', 2]], 200, true],
    [6, [['normal', 8], ['fast', 4], ['tank', 4], ['flyer', 2]], 262, false],
    [7, [['normal', 8], ['fast', 5], ['tank', 5], ['flyer', 2]], 340, false],
    [8, [['normal', 9], ['fast', 5], ['tank', 5], ['flyer', 3]], 419, false],
    [9, [['normal', 9], ['fast', 6], ['tank', 6], ['flyer', 3]], 516, false],
    [10, [['normal', 11], ['fast', 6], ['tank', 6], ['flyer', 3]], 612, true]
];

/** Plays a whole wave with unlimited lives and no towers, and sums the max HP of every regular enemy that ever spawned. */
function spawnedRegularHp(wave: number): { hp: number; count: number; boss: number } {
    const state = createGame();
    state.wave = wave;
    state.lives = 1e9;
    startWave(state);
    const seen = new Set<Enemy>();
    for (let frame = 0; frame < 3000 && state.phase === 'wave'; frame++) {
        update(state, 0.1);
        for (const e of state.enemies) seen.add(e);
    }
    let hp = 0;
    let count = 0;
    let boss = 0;
    for (const e of seen) {
        if (e.kind === 'boss') boss++;
        else {
            hp += e.maxHp;
            count++;
        }
    }
    return { hp, count, boss };
}

describe('wavePreview', () => {
    it.each(SPEC_PREVIEWS)('wave %i shows the preview from the spec table', (wave, expected, hp, boss) => {
        expect(wavePreview(wave)).toEqual({
            counts: expected.map(([kind, count]) => ({ kind, count })),
            totalHp: hp,
            boss
        });
    });

    it('lists only kinds that appear (no tank or flyer in waves 1 and 2, no tank in wave 4)', () => {
        const kinds = (wave: number) => wavePreview(wave).counts.map((c) => c.kind);
        for (const wave of [1, 2]) expect(kinds(wave)).toEqual(['normal']);
        expect(kinds(3)).toEqual(['normal', 'fast']);
        expect(kinds(4)).not.toContain('tank');
    });

    it('orders the kinds normal, fast, tank, flyer', () => {
        expect(wavePreview(10).counts.map((c) => c.kind)).toEqual(['normal', 'fast', 'tank', 'flyer']);
    });

    it('flags the boss only in the boss waves 5 and 10', () => {
        for (let wave = 1; wave <= WAVE_MAX; wave++) {
            expect(wavePreview(wave).boss).toBe(wave === 5 || wave === 10);
        }
    });

    it('never includes the boss HP in the total', () => {
        expect(wavePreview(5).totalHp).toBe(200);
        expect(wavePreview(10).totalHp).toBe(612);
    });

    it('counts sum to the wave size without the boss', () => {
        for (let wave = 1; wave <= WAVE_MAX; wave++) {
            const total = wavePreview(wave).counts.reduce((sum, c) => sum + c.count, 0);
            expect(total).toBe(enemyCount(wave));
        }
    });

    it('matches the enemies and max HP the spawner really creates, wave by wave', () => {
        for (let wave = 1; wave <= WAVE_MAX; wave++) {
            const spawned = spawnedRegularHp(wave);
            const preview = wavePreview(wave);
            if (spawned.count !== enemyCount(wave) || spawned.hp !== preview.totalHp) {
                expect.fail(`wave ${wave}: spawned ${spawned.count} enemies / ${spawned.hp} HP, preview ${preview.totalHp} HP`);
            }
            if (spawned.boss !== (preview.boss ? 1 : 0)) expect.fail(`wave ${wave}: boss count ${spawned.boss}`);
        }
    });

    it('derives the HP total from the kind rules rather than a copied table', () => {
        let expected = 0;
        for (let i = 0; i < enemyCount(5); i++) expected += enemyHp(5, enemyKind(5, i));
        expect(wavePreview(5).totalHp).toBe(expected);
    });
});

describe('previewForPhase', () => {
    it('shows the next wave preview while building', () => {
        expect(previewForPhase('build', 1)).toEqual(wavePreview(1));
        expect(previewForPhase('build', 2)).toEqual(wavePreview(2));
    });

    it.each(['wave', 'gameover', 'cleared'])('is empty in the %s phase', (phase) => {
        expect(previewForPhase(phase, 5)).toBeNull();
    });
});
