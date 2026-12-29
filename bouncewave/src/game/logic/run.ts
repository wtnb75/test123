// One play from wave 1 to game over: the Game Scene's state and its per-frame step (pure; no Phaser).
import {
    BALL_RADIUS,
    DANGER_MARGIN,
    ENEMY_BALL_MAX,
    ENEMY_KINDS,
    LIVES,
    MAX_FRAME_DT,
    PADDLE_BOTTOM_MARGIN,
    RESPAWN_DELAY,
    RESULT_DELAY,
    SCORE_PER_BOSS,
    SCORE_PER_ENEMY,
    WAVE_DELAY,
} from '../params';
import {
    aimedShotVelocity,
    bossColumn,
    createFormation,
    enemyShotVelocity,
    fireInterval,
    insideWalls,
    moveFormation,
    pickShooter,
    reachedDanger,
    restoreHits,
    type Enemy,
    type Formation,
} from './formation';
import {
    bounceOffRect,
    catchBall,
    hitsPaddle,
    isOut,
    keepInsideWalls,
    overlapsRect,
    stepBall,
    type Ball,
    type Rect,
} from './physics';
import { bounceOffObstacles, crushObstacles, obstaclesForWave } from './obstacles';
import { paddleWidth, rollItemDrop, stepItems, tickWide, type Item } from './items';

export type Phase = 'playing' | 'waveClear' | 'ending';

/** A ball the paddle caught this frame, at its position after being placed on the paddle. */
export interface Catch {
    id: number;
    x: number;
    y: number;
    /** The ball's tier after the catch (1 for a caught enemy ball). */
    tier: number;
}

/** An enemy killed this frame: its rectangle at that moment and the score it added. */
export interface Kill {
    id: number;
    x: number;
    y: number;
    w: number;
    h: number;
    score: number;
    /** Tier of the ball that killed it. */
    tier: number;
}

export interface Run {
    readonly height: number;
    readonly paddleY: number;
    /** y of the danger line (DANGER_MARGIN above the paddle centre). */
    readonly dangerY: number;
    phase: Phase;
    wave: number;
    score: number;
    lives: number;
    formation: Formation;
    /** The field's blocks for this wave (docs/spec/obstacles.md); replaced when a new wave starts or they are crushed. */
    obstacles: Rect[];
    balls: Ball[];
    /** Items falling from defeated enemies (docs/spec/items.md). */
    items: Item[];
    /** Seconds left on the wide-paddle item; 0 means the normal paddle width. */
    wideTimer: number;
    fireTimer: number;
    /** Seconds left in waveClear or ending. */
    phaseTimer: number;
    /** Set once ending has run its course: the Scene moves on to Result. */
    resultReady: boolean;
    nextId: number;
    // Per-step outputs for the Scene (cleared at the start of each step).
    /** Lives actually lost this step (enemy balls that left, capped by the lives there were). */
    livesLost: number;
    removedBallIds: number[];
    /** Items taken off the field this step (picked up, lost past the bottom, or cleared by a new wave). */
    removedItemIds: number[];
    killedEnemyIds: number[];
    /** The formation reached the danger line in this step (only on that frame: the run ends in it). */
    invaded: boolean;
    kills: Kill[];
    /** Hits this frame that the boss or a tough enemy survived (its rectangle at that moment). */
    hits: Rect[];
    /** Small fry that vanished because the boss fell (no score); their ids are in killedEnemyIds too. */
    swept: Rect[];
    /** Small fry that returned to their cells this frame. */
    revived: Enemy[];
    /** The boss fell in this step. */
    bossDown: boolean;
    caught: Catch[];
    formationSpawned: boolean;
}

export type Rng = () => number;

/** Seconds one frame may advance (long frames, e.g. after the tab was hidden, are cut to MAX_FRAME_DT). */
export function frameDt(rawDt: number): number {
    return Math.min(rawDt, MAX_FRAME_DT);
}

export function scoreForKill(wave: number, tier: number): number {
    return SCORE_PER_ENEMY * wave * tier;
}

export function scoreForBoss(wave: number, tier: number): number {
    return SCORE_PER_BOSS * wave * tier;
}

/** `rng` picks the boss's column and the enemy kinds (and, in stepRun, the shooter and the shot's direction). */
export function createRun(height: number, rng: Rng = Math.random, firstWave = 1): Run {
    const paddleY = height - PADDLE_BOTTOM_MARGIN;
    const dangerY = paddleY - DANGER_MARGIN;
    const run: Run = {
        height,
        paddleY,
        dangerY,
        phase: 'playing',
        wave: firstWave - 1,
        score: 0,
        lives: LIVES,
        formation: { enemies: [], fallen: [], offsetX: 0, dir: 1, total: 0, drop: 0 }, // replaced by startWave below
        obstacles: [],
        balls: [],
        items: [],
        wideTimer: 0,
        fireTimer: 0,
        phaseTimer: 0,
        resultReady: false,
        nextId: 1,
        livesLost: 0,
        removedBallIds: [],
        removedItemIds: [],
        killedEnemyIds: [],
        invaded: false,
        kills: [],
        hits: [],
        swept: [],
        revived: [],
        bossDown: false,
        caught: [],
        formationSpawned: false,
    };
    startWave(run, rng);
    return run;
}

/** Next wave: clears enemy shots (own balls stay), spawns a centered formation, resets the fire timer. */
export function startWave(run: Run, rng: Rng = Math.random): void {
    run.wave += 1;
    run.balls = run.balls.filter((b) => {
        if (b.owner === 'mine') return true;
        run.removedBallIds.push(b.id);
        return false;
    });
    for (const it of run.items) run.removedItemIds.push(it.id);
    run.items.length = 0;
    run.formation = createFormation(run.wave, run.nextId, run.dangerY, bossColumn(rng()), rng);
    run.nextId += run.formation.enemies.length;
    run.obstacles = obstaclesForWave(run.wave, run.dangerY);
    run.fireTimer = fireInterval(run.wave);
    run.phase = 'playing';
    run.phaseTimer = 0;
    run.formationSpawned = true;
}

function fire(run: Run, dt: number, paddleX: number, rng: Rng): void {
    run.fireTimer -= dt;
    if (run.fireTimer > 0) return;
    run.fireTimer = fireInterval(run.wave);
    let enemyBalls = 0;
    for (const b of run.balls) if (b.owner === 'enemy') enemyBalls++;
    if (enemyBalls >= ENEMY_BALL_MAX) return;
    const s = pickShooter(run.formation.enemies, rng());
    if (!s || s.kind === 'boss') return;
    const y = s.rect.y + s.rect.h / 2 + BALL_RADIUS;
    const v = ENEMY_KINDS[s.kind].aimed ? aimedShotVelocity(s.rect.x, y, paddleX, run.paddleY, rng()) : enemyShotVelocity(rng());
    run.balls.push({
        id: run.nextId++,
        x: s.rect.x,
        y,
        vx: v.vx,
        vy: v.vy,
        owner: 'enemy',
        tier: 1,
    });
}

/** Ends the ball's contact with a multi-hit enemy once they no longer overlap. */
function releaseContact(run: Run, b: Ball): void {
    if (b.touching === undefined) return;
    const enemy = run.formation.enemies.find((e) => e.id === b.touching);
    if (!enemy || !overlapsRect(b.x, b.y, enemy.rect)) b.touching = undefined;
}

function hitEnemy(run: Run, b: Ball, rng: Rng): void {
    const enemies = run.formation.enemies;
    releaseContact(run, b);
    for (let i = 0; i < enemies.length; i++) {
        if (!bounceOffRect(b, enemies[i].rect)) continue;
        const enemy = enemies[i];
        const { id, rect } = enemy;
        const boss = enemy.kind === 'boss';
        if (enemy.hp !== undefined) {
            // The moving enemy can catch up with a ball it just pushed out: still the same hit.
            if (b.touching === id) return;
            b.touching = id;
            if (--enemy.hp > 0) {
                run.hits.push({ ...rect });
                return;
            }
        }
        const score = boss ? scoreForBoss(run.wave, b.tier) : scoreForKill(run.wave, b.tier);
        run.killedEnemyIds.push(id);
        run.kills.push({ id, x: rect.x, y: rect.y, w: rect.w, h: rect.h, score, tier: b.tier });
        enemies.splice(i, 1);
        run.score += score;
        if (boss) run.bossDown = true;
        else run.formation.fallen.push({ enemy, timer: RESPAWN_DELAY });
        // The drop roll is drawn here, in the order the enemies fell (docs/spec/items.md).
        const kind = rollItemDrop(rng);
        if (kind) run.items.push({ id: run.nextId++, x: rect.x, y: rect.y, kind });
        return;
    }
}

/** Whether an enemy can return to its cell: inside the walls, with no own ball in it. */
function cellFree(e: Enemy, balls: readonly Ball[]): boolean {
    if (!insideWalls(e)) return false;
    for (const b of balls) if (b.owner === 'mine' && overlapsRect(b.x, b.y, e.rect)) return false;
    return true;
}

/** Counts the fallen down and returns those whose time is up to their cells, once those are free. */
function revive(run: Run, dt: number): void {
    const f = run.formation;
    let kept = 0;
    for (const down of f.fallen) {
        down.timer -= dt;
        const e = down.enemy;
        if (down.timer <= 0 && cellFree(e, run.balls)) {
            restoreHits(e);
            f.enemies.push(e);
            run.revived.push(e);
        } else f.fallen[kept++] = down;
    }
    f.fallen.length = kept;
}

/** The wave is won: what is left of the formation vanishes and nothing returns. */
function clearWave(run: Run): void {
    for (const e of run.formation.enemies) {
        run.swept.push({ ...e.rect });
        run.killedEnemyIds.push(e.id);
    }
    run.formation.enemies.length = 0;
    run.formation.fallen.length = 0;
    run.phase = 'waveClear';
    run.phaseTimer = WAVE_DELAY;
}

/** Moves every ball; returns how many enemy balls left the bottom this frame. */
function moveBalls(run: Run, dt: number, paddleX: number, rng: Rng): number {
    const width = paddleWidth(run.wideTimer);
    let escaped = 0;
    let kept = 0;
    for (const b of run.balls) {
        stepBall(b, dt);
        if (hitsPaddle(b, paddleX, run.paddleY, width)) {
            catchBall(b, paddleX, run.paddleY, width);
            run.caught.push({ id: b.id, x: b.x, y: b.y, tier: b.tier });
        }
        bounceOffObstacles(b, run.obstacles); // own balls only; enemy shots pass through
        if (b.owner === 'mine') {
            hitEnemy(run, b, rng);
            keepInsideWalls(b);
        }
        if (isOut(b, run.height)) {
            if (b.owner === 'enemy') escaped += 1;
            run.removedBallIds.push(b.id);
            continue;
        }
        run.balls[kept++] = b;
    }
    run.balls.length = kept;
    return escaped;
}

/** Advances the run by one frame. paddleX is the paddle center for this frame. */
export function stepRun(run: Run, rawDt: number, paddleX: number, rng: Rng): void {
    run.livesLost = 0;
    run.removedBallIds.length = 0;
    run.removedItemIds.length = 0;
    run.killedEnemyIds.length = 0;
    run.invaded = false;
    run.kills.length = 0;
    run.caught.length = 0;
    run.hits.length = 0;
    run.swept.length = 0;
    run.revived.length = 0;
    run.bossDown = false;
    run.formationSpawned = false;
    const dt = frameDt(rawDt);

    if (run.phase === 'ending') {
        run.phaseTimer -= dt;
        if (run.phaseTimer <= 0) run.resultReady = true;
        return;
    }
    tickWide(run, dt);
    if (run.phase === 'playing') {
        moveFormation(run.formation, dt);
        run.obstacles = crushObstacles(run.obstacles, run.formation);
        revive(run, dt);
        // Judged before the balls move; this frame's hits still count. No new shot on the game-over frame.
        run.invaded = reachedDanger(run.formation, run.dangerY);
        if (!run.invaded) fire(run, dt, paddleX, rng);
    }
    const escaped = moveBalls(run, dt, paddleX, rng);
    stepItems(run, dt, paddleX);

    // One life per escaped enemy ball, never below 0; the formation reaching the danger line takes them all.
    // livesLost is what was actually lost.
    const before = run.lives;
    run.lives = run.invaded ? 0 : Math.max(0, run.lives - escaped);
    run.livesLost = before - run.lives;
    if (run.lives === 0) {
        run.phase = 'ending';
        run.phaseTimer = RESULT_DELAY;
        return;
    }
    if (run.phase === 'playing') {
        if (run.bossDown || run.formation.enemies.length === 0) clearWave(run);
        return;
    }
    run.phaseTimer -= dt;
    if (run.phaseTimer <= 0) startWave(run, rng);
}
