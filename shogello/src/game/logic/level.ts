import type { CpuLevel } from './cpu';

export const DEFAULT_CPU_LEVEL: CpuLevel = 'weak';

/** Key under which the chosen strength is kept for the lifetime of the page (Phaser's game-wide registry). */
export const CPU_LEVEL_KEY = 'cpuLevel';

/** The strengths, weakest first (the order of the Title buttons). */
export const CPU_LEVELS: readonly CpuLevel[] = ['weak', 'normal', 'strong'];

/** The strength after a key press on Title: Left steps down, Right steps up (stopping at the ends). */
export function levelAfterKey(current: CpuLevel, key: string): CpuLevel {
    const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    const index = Math.min(CPU_LEVELS.length - 1, Math.max(0, CPU_LEVELS.indexOf(current) + step));
    return CPU_LEVELS[index];
}

/** A stored value that is not a known strength falls back to the default. */
export const parseLevel = (value: unknown): CpuLevel => CPU_LEVELS.find((level) => level === value) ?? DEFAULT_CPU_LEVEL;
