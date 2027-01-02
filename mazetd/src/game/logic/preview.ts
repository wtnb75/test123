import { enemyCount, enemyHp, enemyKind, isBossWave, type EnemyKind } from './wave';

/** Kinds in the order the preview lists them (the boss is only flagged, never counted). */
const PREVIEW_KINDS: readonly EnemyKind[] = ['normal', 'fast', 'tank', 'flyer'];

export interface WavePreview {
    /** Per kind (the order of `PREVIEW_KINDS`), only kinds that appear in the wave. */
    counts: ReadonlyArray<{ kind: EnemyKind; count: number }>;
    /** Sum of the max HP of every regular enemy (the boss is excluded). */
    totalHp: number;
    boss: boolean;
}

/** What the wave will spawn, counted with the same kind and HP rules the spawner uses. */
export function wavePreview(wave: number): WavePreview {
    const n = enemyCount(wave);
    const tally = new Map<EnemyKind, number>();
    let totalHp = 0;
    for (let i = 0; i < n; i++) {
        const kind = enemyKind(wave, i);
        tally.set(kind, (tally.get(kind) ?? 0) + 1);
        totalHp += enemyHp(wave, kind);
    }
    const counts: Array<{ kind: EnemyKind; count: number }> = [];
    for (const kind of PREVIEW_KINDS) {
        const count = tally.get(kind) ?? 0;
        if (count > 0) counts.push({ kind, count });
    }
    return { counts, totalHp, boss: isBossWave(wave) };
}

/** What the HUD's third line shows in `phase`: the preview while building, null in the wave and ending phases. */
export function previewForPhase(phase: string, wave: number): WavePreview | null {
    return phase === 'build' ? wavePreview(wave) : null;
}
