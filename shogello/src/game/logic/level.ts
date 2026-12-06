import type { CpuLevel } from './cpu';

export const DEFAULT_CPU_LEVEL: CpuLevel = 'weak';

/** Key under which the chosen strength is kept for the lifetime of the page (Phaser's game-wide registry). */
export const CPU_LEVEL_KEY = 'cpuLevel';

/** The strength after a key press on Title: Left picks `weak`, Right picks `normal`; other keys change nothing. */
export function levelAfterKey(current: CpuLevel, key: string): CpuLevel {
    if (key === 'ArrowLeft') return 'weak';
    if (key === 'ArrowRight') return 'normal';
    return current;
}

/** A stored value that is not a known strength falls back to the default. */
export const parseLevel = (value: unknown): CpuLevel => (value === 'weak' || value === 'normal' ? value : DEFAULT_CPU_LEVEL);
