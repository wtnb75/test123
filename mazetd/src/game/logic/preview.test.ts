import { describe, expect, it } from 'vitest';
import { WAVE_MAX } from './config';
import { previewForPhase, previewText, wavePreview } from './preview';
import { createGame, startWave, update, type Enemy } from './world';
import { enemyCount, enemyHp, enemyKind } from './wave';

// The ten texts written in spec/wave-preview.md (hand-copied from the spec table).
const SPEC_TEXTS: ReadonlyArray<readonly [number, string]> = [
    [1, '次: 通常 8（HP 24）'],
    [2, '次: 通常 10（HP 50）'],
    [3, '次: 通常 9・高速 3（HP 75）'],
    [4, '次: 通常 9・高速 3・飛行 2（HP 114）'],
    [5, '次: 通常 6・高速 4・高耐久 4・飛行 2（HP 200）＋ボス'],
    [6, '次: 通常 8・高速 4・高耐久 4・飛行 2（HP 262）'],
    [7, '次: 通常 8・高速 5・高耐久 5・飛行 2（HP 340）'],
    [8, '次: 通常 9・高速 5・高耐久 5・飛行 3（HP 419）'],
    [9, '次: 通常 9・高速 6・高耐久 6・飛行 3（HP 516）'],
    [10, '次: 通常 11・高速 6・高耐久 6・飛行 3（HP 612）＋ボス']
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

describe('previewText', () => {
    it.each(SPEC_TEXTS)('wave %i shows the text from the spec table', (wave, text) => {
        expect(previewText(wave)).toBe(text);
    });

    it('lists only kinds that appear (no tank or flyer in waves 1 and 2, no tank in wave 4)', () => {
        for (const wave of [1, 2]) expect(previewText(wave)).not.toMatch(/高速|高耐久|飛行/);
        expect(previewText(3)).not.toMatch(/高耐久|飛行/);
        expect(previewText(4)).not.toContain('高耐久');
    });

    it('orders the kinds normal, fast, tank, flyer', () => {
        const text = previewText(10);
        const order = ['通常', '高速', '高耐久', '飛行'].map((k) => text.indexOf(k));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(order.every((i) => i >= 0)).toBe(true);
    });

    it('adds the boss mark only in the boss waves 5 and 10', () => {
        for (let wave = 1; wave <= WAVE_MAX; wave++) {
            expect(previewText(wave).endsWith('＋ボス')).toBe(wave === 5 || wave === 10);
        }
    });

    it('never shows the boss HP or count (the total stays the regular enemies only)', () => {
        expect(previewText(5)).toContain('HP 200）');
        expect(previewText(5)).not.toContain('66');
        expect(previewText(10)).toContain('HP 612）');
    });
});

describe('previewForPhase', () => {
    it('shows the next wave text while building', () => {
        expect(previewForPhase('build', 1)).toBe('次: 通常 8（HP 24）');
        expect(previewForPhase('build', 2)).toBe('次: 通常 10（HP 50）');
    });

    it.each(['wave', 'gameover', 'cleared'])('is empty in the %s phase', (phase) => {
        expect(previewForPhase(phase, 5)).toBe('');
    });
});

describe('wavePreview', () => {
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
