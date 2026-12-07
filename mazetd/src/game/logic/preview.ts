import { enemyCount, enemyHp, enemyKind, isBossWave, type EnemyKind } from './wave';

/** Kinds in the order the preview lists them (the boss is only flagged, never counted). */
const PREVIEW_KINDS: ReadonlyArray<{ kind: EnemyKind; label: string }> = [
    { kind: 'normal', label: '通常' },
    { kind: 'fast', label: '高速' },
    { kind: 'tank', label: '高耐久' },
    { kind: 'flyer', label: '飛行' }
];

export interface WavePreview {
    /** Per kind (the order of `PREVIEW_KINDS`), only kinds that appear in the wave. */
    counts: ReadonlyArray<{ label: string; count: number }>;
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
    const counts: Array<{ label: string; count: number }> = [];
    for (const { kind, label } of PREVIEW_KINDS) {
        const count = tally.get(kind) ?? 0;
        if (count > 0) counts.push({ label, count });
    }
    return { counts, totalHp, boss: isBossWave(wave) };
}

/** What the HUD's third line shows in `phase`: the preview while building, nothing in the wave and ending phases. */
export function previewForPhase(phase: string, wave: number): string {
    return phase === 'build' ? previewText(wave) : '';
}

/** The third HUD line while building: "次: 通常 8（HP 24）", with "＋ボス" in a boss wave. */
export function previewText(wave: number): string {
    const { counts, totalHp, boss } = wavePreview(wave);
    const kinds = counts.map((c) => `${c.label} ${c.count}`).join('・');
    return `次: ${kinds}（HP ${totalHp}）${boss ? '＋ボス' : ''}`;
}
