import { GUIDE_PULSE_PERIOD, GUIDE_RELEASE_STOCK } from './constants';
import type { Phase } from './world';

// The first-operation guide at the start of a run (docs/spec/effects.md, the guide effects section).
// Pure decisions only: the Game scene draws it.

export type GuideKind = 'move' | 'release' | 'none';

/**
 * Which cue to show: until the player first moves, show how to move; once moved, show how to release
 * as soon as there is stock to release, until the run's first release. The move cue vanishes on the
 * first move even during ready: following a moved player to a screen edge would cut the ring and arrows.
 */
export function startGuideKind(phase: Phase, moved: boolean, released: boolean, stock: number): GuideKind {
    if (phase !== 'ready' && phase !== 'playing') return 'none';
    if (!moved) return 'move';
    if (phase === 'playing' && !released && stock >= GUIDE_RELEASE_STOCK) return 'release';
    return 'none';
}

/** Pulse of the guide icon: 0 at the start of a cycle, rising to 1 at the half period and back. */
export function guidePulse(elapsedSeconds: number): number {
    return 0.5 - 0.5 * Math.cos((2 * Math.PI * elapsedSeconds) / GUIDE_PULSE_PERIOD);
}
