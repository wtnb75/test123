import {
    DIAGONAL_SPEED_X, DIAGONAL_STEP_X, ENEMY_SPEED, FORMATION_SPACING, GAME_WIDTH,
    SIEGE_MARGIN_X, SIEGE_SPEED_X, SIEGE_STEP_Y, WAVE_AMPLITUDE, WAVE_FREQ_HZ, WAVE_PHASE_STEP
} from './constants';
import type { Vec2 } from './physics';

export type FormationType = 'row' | 'v' | 'diagonal' | 'wave' | 'siege';

/** A formation ship as it is spawned: where it appears and how it starts moving. */
export type FormationShip = { x: number; y: number; vx: number; vy: number };

/**
 * 編隊タイマーを dt 進め、出現するかを返す（出現したら超過分を捨てて 0 に戻す）
 * @param timer 現在のタイマー（秒）
 * @param dt 経過時間（秒）
 * @param intervalSec その時点の段階の出現間隔
 */
export function advanceFormationTimer(
    timer: number,
    dt: number,
    intervalSec: number
): { timer: number; spawn: boolean } {
    const next = timer + dt;
    if (next >= intervalSec) return { timer: 0, spawn: true };
    return { timer: next, spawn: false };
}

/**
 * 候補から編隊の形を等確率で選ぶ
 * @param shapes 候補（1 つ以上）
 * @param rand 0 以上 1 未満の乱数
 */
export function pickFormationType(shapes: FormationType[], rand: number): FormationType {
    return shapes[Math.min(shapes.length - 1, Math.floor(rand * shapes.length))];
}

/**
 * 横一列編隊の座標を返す
 * @param count 機数
 * @param centerX 中心X
 * @param startY 開始Y（画面上部）
 * @param spacing 機体間隔
 */
export function calcRowFormation(
    count: number,
    centerX: number,
    startY: number,
    spacing: number
): Vec2[] {
    const positions: Vec2[] = [];
    const totalWidth = (count - 1) * spacing;
    const startX = centerX - totalWidth / 2;
    for (let i = 0; i < count; i++) {
        positions.push({ x: startX + i * spacing, y: startY });
    }
    return positions;
}

/**
 * V字編隊の座標を返す
 * @param count 機数（奇数推奨）
 * @param centerX 中心X
 * @param startY 頂点のY（画面上部）
 * @param spacing 機体間隔
 */
export function calcVFormation(
    count: number,
    centerX: number,
    startY: number,
    spacing: number
): Vec2[] {
    const positions: Vec2[] = [];
    const half = Math.floor(count / 2);
    // 中央
    if (count % 2 === 1) {
        positions.push({ x: centerX, y: startY });
    }
    // 左右
    for (let i = 1; i <= half; i++) {
        positions.push({ x: centerX - i * spacing, y: startY + i * spacing * 0.6 });
        positions.push({ x: centerX + i * spacing, y: startY + i * spacing * 0.6 });
    }
    if (count % 2 === 0) {
        const i = half;
        positions.push({ x: centerX - (i - 0.5) * spacing, y: startY + (i - 0.5) * spacing * 0.6 });
        positions.push({ x: centerX + (i - 0.5) * spacing, y: startY + (i - 0.5) * spacing * 0.6 });
    }
    return positions;
}

/**
 * くの字編隊: ships on one straight line along the travel direction, the lead one lowest.
 * @param direction -1 = going down-left, +1 = going down-right
 */
export function calcDiagonalFormation(
    count: number,
    centerX: number,
    startY: number,
    direction: -1 | 1
): FormationShip[] {
    const ships: FormationShip[] = [];
    for (let i = 0; i < count; i++) {
        ships.push({
            x: centerX + direction * ((count - 1) / 2 - i) * DIAGONAL_STEP_X,
            y: startY - i * FORMATION_SPACING,
            vx: direction * DIAGONAL_SPEED_X,
            vy: ENEMY_SPEED
        });
    }
    return ships;
}

/** The phase of ship i of a wave formation. */
export function wavePhase(index: number): number {
    return index * WAVE_PHASE_STEP;
}

/** x of a wave-formation ship `ageSec` seconds after it appeared (0 = the spawn position). */
export function waveX(baseX: number, phase: number, ageSec: number): number {
    return baseX + WAVE_AMPLITUDE * Math.sin(2 * Math.PI * WAVE_FREQ_HZ * ageSec + phase);
}

/**
 * 包囲編隊: pairs enter from outside the left and right edges, moving inward.
 * @param startLeft true when ship 0 (and every even ship) comes from the left
 */
export function calcSiegeFormation(count: number, startLeft: boolean): FormationShip[] {
    const ships: FormationShip[] = [];
    for (let i = 0; i < count; i++) {
        const fromLeft = (i % 2 === 0) === startLeft;
        ships.push({
            x: fromLeft ? -SIEGE_MARGIN_X : GAME_WIDTH + SIEGE_MARGIN_X,
            y: Math.floor(i / 2) * SIEGE_STEP_Y,
            vx: fromLeft ? SIEGE_SPEED_X : -SIEGE_SPEED_X,
            vy: ENEMY_SPEED
        });
    }
    return ships;
}
