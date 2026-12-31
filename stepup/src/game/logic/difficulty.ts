import {
    BULLET_SPEED_BASE,
    BULLET_SPEED_MAX,
    BULLET_SPEED_PER_METER,
    BULLET_VX,
    DIAGONAL_CHANCE_PER_METER,
    DIAGONAL_START_METERS,
    type GameMode,
    HOMING_CHANCE,
    HOMING_START_METERS,
    PX_PER_METER,
    SCROLL_BASE,
    SCROLL_MAX,
    SCROLL_PER_METER,
    SPAWN_INTERVAL_PER_METER,
    type StageDef,
} from '../params';
import { FIRST_STAGE } from './stages';

/** Climbed height in metres: from the start to the highest point the feet reached (never decreases). */
export function meters(startY: number, highestFeetY: number): number {
    return Math.max(0, (startY - highestFeetY) / PX_PER_METER);
}

/** The height shown in the HUD and on Result: truncated, capped at the goal height (uncapped in endless). */
export function displayMeters(m: number, stage: StageDef = FIRST_STAGE, mode: GameMode = 'stage'): number {
    const shown = Math.floor(m);
    return mode === 'endless' ? shown : Math.min(stage.goalMeters, shown);
}

export function scrollSpeed(m: number): number {
    return Math.min(SCROLL_MAX, SCROLL_BASE + SCROLL_PER_METER * m);
}

export function bulletSpeed(m: number): number {
    return Math.min(BULLET_SPEED_MAX, BULLET_SPEED_BASE + BULLET_SPEED_PER_METER * m);
}

export function spawnInterval(m: number, stage: StageDef = FIRST_STAGE): number {
    return Math.max(stage.spawnIntervalMin, stage.spawnIntervalBase - SPAWN_INTERVAL_PER_METER * m);
}

export function bulletsPerSpawn(m: number, stage: StageDef = FIRST_STAGE): number {
    return m >= stage.doubleSpawnMeters ? 2 : 1;
}

/** Share of diagonal bullets: none below DIAGONAL_START_METERS, then growing up to a cap. */
export function diagonalChance(m: number, stage: StageDef = FIRST_STAGE): number {
    if (m < DIAGONAL_START_METERS) return 0;
    return Math.min(
        stage.diagonalChanceMax,
        stage.diagonalChanceBase + DIAGONAL_CHANCE_PER_METER * (m - DIAGONAL_START_METERS),
    );
}

/** Sideways speed of a new bullet: 0 (vertical) or +-BULLET_VX. Both randoms are in [0, 1). */
export function pickBulletVx(m: number, randKind: number, randSign: number, stage: StageDef = FIRST_STAGE): number {
    if (randKind >= diagonalChance(m, stage)) return 0;
    return randSign < 0.5 ? -BULLET_VX : BULLET_VX;
}

/** Share of warnings that become homing bullets: none at or below the start height, then a constant share. */
export function homingChance(m: number): number {
    return m > HOMING_START_METERS ? HOMING_CHANCE : 0;
}
