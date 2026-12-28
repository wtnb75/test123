// Dev-only stage selection shared by the games (see README.md). Pure; no Phaser.

const STAGE_QUERY_KEY = 'stage';

function stageNumber(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string') {
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/**
 * The stage number for `?stage=` or `__qa.gotoStage(n)`: an integer of 1..maxStage, clamped to
 * maxStage above the maximum. Values below 1, non-numbers and non-integers are ignored (null).
 */
export function resolveStage(value: unknown, maxStage: number): number | null {
    if (!Number.isInteger(maxStage) || maxStage < 1) return null;
    const n = stageNumber(value);
    if (n === null || !Number.isInteger(n) || n < 1) return null;
    return Math.min(n, maxStage);
}

/** The stage from the URL search string's `stage` parameter; null when missing or ignored. */
export function stageFromQuery(search: string, maxStage: number): number | null {
    const raw = new URLSearchParams(search).get(STAGE_QUERY_KEY);
    if (raw === null) return null;
    return resolveStage(raw, maxStage);
}
