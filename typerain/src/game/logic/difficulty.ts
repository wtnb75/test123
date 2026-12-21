// How the pace grows with the playing time t (seconds) (docs/spec.md "ルール > 単語").
import {
    FALL_SPEED_MAX,
    FALL_SPEED_MAX_LATE,
    FALL_SPEED_RAMP,
    FALL_SPEED_START,
    LATE_RAMP_END,
    LATE_RAMP_START,
    SPAWN_DECAY_PER_SEC,
    SPAWN_MIN_SEC,
    SPAWN_MIN_SEC_LATE,
    SPAWN_START_SEC,
    WORD_LEN_UP_SEC,
    WORD_MAX_LEN,
    WORD_MAX_LEN_START,
} from '../params';

/** Progress of the late-game pressure: 0 until LATE_RAMP_START, 1 from LATE_RAMP_END on. */
const lateProgress = (t: number): number =>
    Math.min(1, Math.max(0, (t - LATE_RAMP_START) / (LATE_RAMP_END - LATE_RAMP_START)));

/** Fall speed in fall distances per second. */
export const fallSpeedAt = (t: number): number => {
    const cap = FALL_SPEED_MAX + (FALL_SPEED_MAX_LATE - FALL_SPEED_MAX) * lateProgress(t);
    return Math.min(cap, FALL_SPEED_START + FALL_SPEED_RAMP * t);
};

/** Seconds between spawns. */
export const spawnIntervalAt = (t: number): number => {
    const floor = SPAWN_MIN_SEC - (SPAWN_MIN_SEC - SPAWN_MIN_SEC_LATE) * lateProgress(t);
    return Math.max(floor, SPAWN_START_SEC - SPAWN_DECAY_PER_SEC * t);
};

/** Longest word that can appear. */
export const maxLenAt = (t: number): number => Math.min(WORD_MAX_LEN, WORD_MAX_LEN_START + Math.floor(t / WORD_LEN_UP_SEC));
