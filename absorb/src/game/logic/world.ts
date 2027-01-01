import { bossScore, bossVolley, createBoss, updateBoss } from './boss';
import {
    BOSS_ANNOUNCE_DURATION, BOSS_CONTACT_DAMAGE, BOSS_FIRST_AT, BOSS_RESPAWN_DELAY, CARRIER_FIRST_AT, CARRIER_INTERVAL,
    ENDING_DURATION, ENEMY_BULLET_RADIUS, FIELD_RADIUS, FIRST_RAMMER_AT, HIT_STOCK_BONUS,
    LEECH_FIRST_AT, LEECH_INTERVAL, LEECH_MAX,
    MAX_ENEMIES, MAX_RAMMERS, PLAYER_INVULNERABLE, PLAYER_LIVES, PLAYER_MIN_Y, PLAYER_RADIUS, PLAYER_SPEED,
    PLAYER_START_Y_RATIO, PLAYER_STOCK_SLOW, READY_DURATION, RELEASE_LIFETIME, RELEASE_RADIUS, RELEASE_SPEED,
    RELEASE_SPREAD, RELEASE_TURN_RATE, STOCK_MAX, type ActorKind, type DefeatKind, type EnemyKind
} from './constants';
import { emptyBreakdown, tallyKill, type ScoreBreakdown } from './breakdown';
import { nextChainLevel } from './chain';
import { getStage, pickEnemyKind } from './difficulty';
import {
    assignHeavySlots, createCarrier, createDroppedEnemy, createEnemy, createLeech, createSplitterChildren, specOf,
    updateCarrier, updateEnemy, updateLeech, type Enemy, type EnemyContext
} from './enemy';
import { drainStep, leechDrainRate } from './leech';
import {
    angleTo, circlesOverlap, distanceSq, isFullyOffScreen, isOnScreen, randomRange, removeWhere, turnToward, type Point,
    type Rng
} from './geometry';
import { volleyAngles } from './patterns';
import {
    advanceBoost, boostFieldRadius, boostReleaseDamage, itemDropPoint, pickPowerupKind, stepItem, type PowerupItem,
    type PowerupKind, type PowerupPickup
} from './powerup';
import type { ScreenSize } from './screen';
import { releaseScore } from './scoring';
import { contactPoint, shieldBlocks } from './shield';

export type Phase = 'ready' | 'playing' | 'ending' | 'over';

export interface Input {
    /** -1, 0 or 1 on each axis. */
    moveX: number;
    moveY: number;
    /** Touch drag distance this frame, in game pixels; shifts the drag target point. */
    dragX: number;
    dragY: number;
    /** True only on the frame the release key or button went down. */
    release: boolean;
    /** True only on the frame the half-release key or button went down. */
    half?: boolean;
}

export interface Player {
    x: number;
    y: number;
    lives: number;
    invulnerable: number;
}

export interface EnemyBullet {
    x: number;
    y: number;
    vx: number;
    vy: number;
    removed: boolean;
}

/** One release: its bullets and the base scores of the enemies they finished off. */
export interface ReleaseGroup {
    /** Distinct per release, so the multi-kill effect can tell overlapping releases apart. */
    id: number;
    pending: number;
    kills: number[];
    /** The chain level fixed at the release's first kill (docs/spec/chain.md); unset (0) while it has no kill. */
    level?: number;
    /** Where the release's latest kill happened, and whether that kill was the boss. */
    lastX: number;
    lastY: number;
    lastIsBoss: boolean;
}

/** A release whose kill count grew this step: its count now and where the latest kill happened. */
export interface MultiKillUpdate {
    id: number;
    kills: number;
    x: number;
    y: number;
}

/** A release that settled this step: its kill count, the points it scored and its latest kill. */
export interface Settlement {
    id: number;
    kills: number;
    score: number;
    x: number;
    y: number;
    lastIsBoss: boolean;
}

/** One release: where the player was when it fired, and how many bullets it sent out. */
export interface Release {
    x: number;
    y: number;
    count: number;
}

/** A regular enemy a release bullet killed, and the heading of the bullet that finished it. */
export interface Defeat {
    x: number;
    y: number;
    kind: DefeatKind;
    heading: number;
}

export interface ReleaseBullet {
    x: number;
    y: number;
    heading: number;
    age: number;
    group: ReleaseGroup;
    /** The enemy this bullet homes on; always counted in that enemy's `incoming`. */
    target: Enemy | null;
    removed: boolean;
}

const isRemoved = (item: { removed: boolean }): boolean => item.removed;

/** Top movement speed at the given stock: PLAYER_SPEED with an empty stock, slowing linearly to 85% at STOCK_MAX. */
export function playerMaxSpeed(stock: number): number {
    return PLAYER_SPEED * (1 - PLAYER_STOCK_SLOW * stock / STOCK_MAX);
}

function killScore(e: Enemy): number {
    return e.kind === 'boss' ? bossScore(e) : specOf(e.kind).score;
}

/** The kind a regular enemy is reported as (debris, breakdown): splitter children count as splitters. */
function reportedKind(kind: Exclude<ActorKind, 'boss'>): DefeatKind {
    return kind === 'splitterChild' ? 'splitter' : kind;
}

/**
 * Bullets still needed to finish an enemy, after those already homing on it, when one bullet deals `damage`
 * (docs/spec/powerup.md: 2 while the damage boost runs, otherwise 1).
 */
export function shortfall(e: Enemy, damage = 1): number {
    return Math.max(0, Math.ceil(e.hp / damage) - e.incoming);
}

/** Points a bullet at a new target, keeping both enemies' `incoming` counts in sync. */
function setTarget(b: ReleaseBullet, e: Enemy | null): void {
    if (b.target === e) return;
    if (b.target) b.target.incoming--;
    b.target = e;
    if (e) e.incoming++;
}

export class World {
    phase: Phase = 'ready';
    phaseTime = 0;
    /** Seconds spent in the playing phase; drives the difficulty stage. */
    elapsed = 0;
    player: Player;
    stock = 0;
    score = 0;
    enemies: Enemy[] = [];
    enemyBullets: EnemyBullet[] = [];
    releaseBullets: ReleaseBullet[] = [];
    openGroups: ReleaseGroup[] = [];
    private nextId = 1;
    /** Seconds until the next regular enemy spawn (public so tests can pause spawning). */
    spawnTimer = 0;
    /** Seconds until the next rammer spawn. */
    rammerTimer = FIRST_RAMMER_AT;
    /** Where a touch drag wants the player to be; only meaningful while hasDragTarget. */
    dragTargetX = 0;
    dragTargetY = 0;
    hasDragTarget = false;
    /** The boss on the field (also listed in `enemies`), or null. */
    boss: Enemy | null = null;
    /** Bosses spawned so far; the next one is number bossCount + 1. */
    bossCount = 0;
    /** Playing time at which the next boss appears (only while no boss is on the field). */
    nextBossAt = BOSS_FIRST_AT;
    /** The carrier on the field (also listed in `enemies`), or null. */
    carrier: Enemy | null = null;
    /** Playing time at which the next carrier is due (it waits while a boss or a carrier is on the field). */
    nextCarrierAt = CARRIER_FIRST_AT;
    /** Playing time at which the next leech is due (it waits while LEECH_MAX of them are on the field). */
    nextLeechAt = LEECH_FIRST_AT;
    /** The fraction of a stock unit the leeches have drained but not yet taken (public so tests can read the carry). */
    drainCarry = 0;
    /** Seconds left on the "BOSS" announcement. */
    bossAnnounce = 0;
    /** Reward items falling from killed carriers (docs/spec/powerup.md). */
    readonly items: PowerupItem[] = [];
    /** The kind of the boost that runs (null when there is no boost); taking an item replaces it. */
    powerupKind: PowerupKind | null = null;
    /** Seconds since an item was taken while the boost lasts (0 on the frame it was taken); null when there is no boost. */
    powerupElapsed: number | null = null;
    /**
     * The absorb radius of the latest playing frame, decided at the start of that frame (an item taken in it widens the
     * field from the next frame). Frozen while ending.
     */
    fieldRadius = FIELD_RADIUS;
    /**
     * The damage of one release bullet hit, decided at the start of the latest playing frame (2 while the damage
     * boost runs; an item taken in the frame changes it from the next frame). 1 before the first playing frame and
     * frozen while ending, when release bullets hit nothing.
     */
    releaseDamage = 1;
    /**
     * Where the field swallowed enemy bullets during the latest step, one entry per bullet (for the
     * absorb effect). Consolation stock from being rammed adds nothing here.
     */
    private readonly absorbedPoints: Point[] = [];
    /** Regular enemies killed by release bullets during the latest step (for the defeat effect). */
    private readonly defeatedEnemies: Defeat[] = [];
    /** Releases fired during the latest step, manual or automatic (for the release effect). */
    private readonly releasesThisStep: Release[] = [];
    /** Releases whose kill count grew / that settled during the latest step (for the multi-kill effect). */
    private readonly multiKillUpdates: MultiKillUpdate[] = [];
    private readonly settlementsThisStep: Settlement[] = [];
    /** Where the player lost a life during the latest step (for the hit effect). */
    private readonly hitsThisStep: Point[] = [];
    private nextGroupId = 1;
    /** Chain bonus (docs/spec/chain.md): the running level (0 = none), and the clock it is timed by (public so tests can set the stage). */
    chainLevel = 0;
    chainClock = 0;
    lastKillAt = -Infinity;
    private chainBroken = false;
    /** Splitters release bullets killed this step; their children join once the step's collisions are done. */
    private readonly splitsThisStep: { x: number; y: number; heading: number }[] = [];
    /** Enemies carriers dropped this step; like split children they join once the step's collisions are done. */
    private readonly dropsThisStep: Enemy[] = [];
    /** Carriers that dropped an enemy during the latest step (for the drop flash). */
    private readonly droppersThisStep: Enemy[] = [];
    /** Where the field swallowed reward items during the latest step (for the pickup ring), with their kinds. */
    private readonly pickupsThisStep: PowerupPickup[] = [];
    /** Items for carriers release bullets killed this step; like carrier drops they join once the step's collisions are done. */
    private readonly itemDropsThisStep: PowerupItem[] = [];
    /** Stock the leeches took during the latest step (for the stock gauge's red cue). */
    private drainedThisStep = 0;
    /** Total drain rate (stock per second) of all leeches and the stock just before the drain, during the latest step. */
    private drainRateThisStep = 0;
    private stockBeforeDrain = 0;
    /** Kills and base points per kind for the game-over breakdown, counted when each kill happens. */
    private readonly tally: ScoreBreakdown = emptyBreakdown();
    private readonly ctx: EnemyContext;

    constructor(readonly screen: ScreenSize, private readonly rng: Rng = Math.random) {
        this.player = { x: screen.width / 2, y: screen.height * PLAYER_START_Y_RATIO, lives: PLAYER_LIVES, invulnerable: 0 };
        this.ctx = { player: this.player, elapsed: 0, rng, screen };
    }

    get absorbed(): readonly Point[] {
        return this.absorbedPoints;
    }

    /**
     * Reward items the field took during the latest step, one entry per item. Only a playing step takes any; if the
     * run ends in that same step the entry stays, and the scene (which checks the phase) draws no ring for it.
     */
    get pickups(): readonly PowerupPickup[] {
        return this.pickupsThisStep;
    }

    /**
     * Regular enemies release bullets killed during the latest step. Rammed enemies, rammers that
     * left the screen and the boss (which has its own effect) are never listed.
     */
    get defeated(): readonly Defeat[] {
        return this.defeatedEnemies;
    }

    /** Releases fired during the latest step, manual or automatic; an empty-stock press adds nothing. */
    get releases(): readonly Release[] {
        return this.releasesThisStep;
    }

    /** Releases whose kill count grew during the latest step, one entry per release. */
    get killUpdates(): readonly MultiKillUpdate[] {
        return this.multiKillUpdates;
    }

    /** Releases that settled (all bullets gone, points added to the score) during the latest step. */
    get settlements(): readonly Settlement[] {
        return this.settlementsThisStep;
    }

    /** Kills and base points per kind so far, read-only; copy it (e.g. normalizeBreakdown) to keep it. */
    get breakdown(): Readonly<Record<keyof ScoreBreakdown, Readonly<ScoreBreakdown[keyof ScoreBreakdown]>>> {
        return this.tally;
    }

    /** Carriers that dropped an enemy during the latest step, even one destroyed later in that step. */
    get carrierDrops(): readonly Enemy[] {
        return this.droppersThisStep;
    }

    /** Stock leeches drained during the latest step; 0 outside the playing phase. */
    get stockDrained(): number {
        return this.drainedThisStep;
    }

    /** Sum of the leeches' drain rates (stock per second) in the latest step; 0 unless the step began and ended in the playing phase (the frame contact ends the run reports 0). */
    get drainRate(): number {
        return this.drainRateThisStep;
    }

    /** Stock the player had after absorbing, just before the latest drain (for the stock particles); 0 outside playing. */
    get drainableStock(): number {
        return this.stockBeforeDrain;
    }

    /** Where splitters split during the latest step (for the split ring): the parent's spot, before clamping. */
    get splits(): readonly Point[] {
        return this.splitsThisStep;
    }

    /** Where the player lost a life during the latest step; contact while invulnerable adds nothing. */
    get hits(): readonly Point[] {
        return this.hitsThisStep;
    }

    isTargetable(e: Enemy): boolean {
        return !e.removed && isOnScreen(e, this.screen);
    }

    /** Seconds since a release bullet last killed something (Infinity before the first kill). */
    get chainSinceKill(): number {
        return this.chainClock - this.lastKillAt;
    }

    step(dt: number, input: Input): void {
        this.phaseTime += dt;
        this.chainClock += dt;
        this.absorbedPoints.length = 0;
        this.defeatedEnemies.length = 0;
        this.releasesThisStep.length = 0;
        this.multiKillUpdates.length = 0;
        this.settlementsThisStep.length = 0;
        this.hitsThisStep.length = 0;
        this.splitsThisStep.length = 0;
        this.dropsThisStep.length = 0;
        this.droppersThisStep.length = 0;
        this.pickupsThisStep.length = 0;
        this.itemDropsThisStep.length = 0;
        this.drainedThisStep = 0;
        this.drainRateThisStep = 0;
        this.stockBeforeDrain = 0;
        if (this.bossAnnounce > 0) this.bossAnnounce = Math.max(0, this.bossAnnounce - dt);
        switch (this.phase) {
            case 'ready':
                this.movePlayer(dt, input);
                if (this.phaseTime >= READY_DURATION) this.setPhase('playing');
                break;
            case 'playing':
                this.stepPlaying(dt, input);
                break;
            case 'ending':
                this.stepEnding(dt);
                break;
        }
    }

    /** Skips the countdown: ready -> playing at once (the title's demo has no "3, 2, 1"). Does nothing in other phases. */
    beginPlay(): void {
        if (this.phase === 'ready') this.setPhase('playing');
    }

    private setPhase(phase: Phase): void {
        this.phase = phase;
        this.phaseTime = 0;
    }

    private stepPlaying(dt: number, input: Input): void {
        this.ctx.elapsed = this.elapsed;
        // The boost clock runs at the start of the frame, so the radius and the bullet damage are fixed for the whole frame.
        this.powerupElapsed = advanceBoost(this.powerupElapsed, dt);
        if (this.powerupElapsed === null) this.powerupKind = null;
        this.fieldRadius = boostFieldRadius(this.powerupKind, this.powerupElapsed);
        this.releaseDamage = boostReleaseDamage(this.powerupKind, this.powerupElapsed);
        this.movePlayer(dt, input);
        if (this.player.invulnerable > 0) this.player.invulnerable = Math.max(0, this.player.invulnerable - dt);
        if (input.release) this.release();
        else if (input.half) this.releaseHalf();
        this.spawn(dt);
        this.updateEnemies(dt, true);
        this.updateEnemyBullets(dt, true);
        this.updateItems(dt, true);
        this.drainStock(dt);
        this.updateReleaseBullets(dt, true);
        this.checkContact();
        if (this.phase !== 'playing') {
            // The run ended on this contact: the drain cues (particles, field tint) are not shown for this frame.
            this.drainRateThisStep = 0;
            this.stockBeforeDrain = 0;
        }
        this.spawnSplitterChildren();
        for (const d of this.dropsThisStep) this.enemies.push(d);
        for (const item of this.itemDropsThisStep) this.items.push(item);
        this.removeGone();
        this.elapsed += dt;
    }

    private stepEnding(dt: number): void {
        this.updateEnemies(dt, false);
        this.updateEnemyBullets(dt, false);
        this.updateItems(dt, false);
        this.updateReleaseBullets(dt, false);
        this.removeGone();
        if (this.phaseTime >= ENDING_DURATION) {
            this.flushGroups();
            this.setPhase('over');
        }
    }

    /** Forgets the touch drag target, so the player stays put until the next move (used on pause). */
    dropDragTarget(): void {
        this.hasDragTarget = false;
    }

    /**
     * Keys move the player directly and cancel any drag. A touch drag instead shifts a target
     * point, which the player chases at the same top speed as the keys.
     */
    movePlayer(dt: number, input: Input): void {
        const p = this.player;
        const speed = playerMaxSpeed(this.stock);
        let { moveX, moveY } = input;
        if (moveX !== 0 || moveY !== 0) {
            this.hasDragTarget = false;
            if (moveX !== 0 && moveY !== 0) {
                moveX *= Math.SQRT1_2;
                moveY *= Math.SQRT1_2;
            }
            p.x = this.clampX(p.x + moveX * speed * dt);
            p.y = this.clampY(p.y + moveY * speed * dt);
            return;
        }
        if (input.dragX !== 0 || input.dragY !== 0) {
            const baseX = this.hasDragTarget ? this.dragTargetX : p.x;
            const baseY = this.hasDragTarget ? this.dragTargetY : p.y;
            this.dragTargetX = this.clampX(baseX + input.dragX);
            this.dragTargetY = this.clampY(baseY + input.dragY);
            this.hasDragTarget = true;
        }
        if (!this.hasDragTarget) return;
        const dx = this.dragTargetX - p.x;
        const dy = this.dragTargetY - p.y;
        const dist = Math.hypot(dx, dy);
        const step = speed * dt;
        if (dist <= step) {
            p.x = this.dragTargetX;
            p.y = this.dragTargetY;
            this.hasDragTarget = false;
        } else {
            p.x += (dx / dist) * step;
            p.y += (dy / dist) * step;
        }
    }

    private clampX(x: number): number {
        return Math.min(Math.max(x, PLAYER_RADIUS), this.screen.width - PLAYER_RADIUS);
    }

    private clampY(y: number): number {
        return Math.min(Math.max(y, PLAYER_MIN_Y), this.screen.height - PLAYER_RADIUS);
    }

    /** Fires every stocked bullet as one release group. Does nothing with an empty stock. */
    release(): void {
        this.fireRelease(this.stock);
    }

    /** Fires ceil(stock / 2) bullets as one release group, keeping the rest. Does nothing with an empty stock. */
    releaseHalf(): void {
        this.fireRelease(Math.ceil(this.stock / 2));
    }

    private fireRelease(n: number): void {
        if (n <= 0) return;
        this.stock -= n;
        this.releasesThisStep.push({ x: this.player.x, y: this.player.y, count: n });
        const group: ReleaseGroup = { id: this.nextGroupId++, pending: n, kills: [], level: 0, lastX: 0, lastY: 0, lastIsBoss: false };
        this.openGroups.push(group);
        const targets = this.assignTargets(n);
        for (let i = 0; i < n; i++) {
            const b: ReleaseBullet = {
                x: this.player.x,
                y: this.player.y,
                heading: -Math.PI / 2 + randomRange(this.rng, -RELEASE_SPREAD, RELEASE_SPREAD),
                age: 0,
                group,
                target: null,
                removed: false
            };
            setTarget(b, targets[i] ?? null);
            this.releaseBullets.push(b);
        }
    }

    /** Drops removed enemies, forgetting the carrier once it is gone (destroyed, rammed or flown off). */
    private removeGone(): void {
        removeWhere(this.enemies, isRemoved);
        if (this.carrier?.removed) this.carrier = null;
    }

    /**
     * Counts rammers, or the regular enemies capped by MAX_ENEMIES (carrier drops included); the boss,
     * splitter children, the carrier itself and leeches are in neither.
     */
    private countEnemies(rammers: boolean): number {
        let n = 0;
        for (const e of this.enemies) {
            if (e.kind === 'boss' || e.kind === 'splitterChild' || e.kind === 'carrier' || e.kind === 'leech') continue;
            if ((e.kind === 'rammer') === rammers) n++;
        }
        return n;
    }

    /** Adds the children of every splitter killed this step, after that step's hits and contact. */
    private spawnSplitterChildren(): void {
        for (const split of this.splitsThisStep) {
            const children = createSplitterChildren(split, split.heading, this.nextId, this.screen);
            this.nextId += children.length;
            this.enemies.push(...children);
        }
    }

    private addEnemy(kind: EnemyKind): void {
        this.enemies.push(createEnemy(kind, this.nextId++, this.rng, this.screen));
    }

    private spawn(dt: number): void {
        const stage = getStage(this.elapsed);
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
            if (this.countEnemies(false) < MAX_ENEMIES) this.addEnemy(pickEnemyKind(this.elapsed, this.rng));
            this.spawnTimer += stage.spawnInterval;
        }
        this.rammerTimer -= dt;
        if (this.rammerTimer <= 0) {
            for (let i = 0; i < stage.rammerCount && this.countEnemies(true) < MAX_RAMMERS; i++) this.addEnemy('rammer');
            this.rammerTimer += stage.rammerInterval;
        }
        if (!this.boss && this.elapsed >= this.nextBossAt) this.spawnBoss();
        // After the boss check, so a boss due in the same frame comes first and the carrier waits.
        if (!this.boss && !this.carrier && this.elapsed >= this.nextCarrierAt) this.spawnCarrier();
        if (this.elapsed >= this.nextLeechAt && this.countLeeches() < LEECH_MAX) this.spawnLeech();
    }

    private countLeeches(): number {
        let n = 0;
        for (const e of this.enemies) if (e.kind === 'leech' && !e.removed) n++;
        return n;
    }

    private spawnLeech(): void {
        this.enemies.push(createLeech(this.nextId++, this.player, this.rng, this.screen));
        this.nextLeechAt = this.elapsed + LEECH_INTERVAL;
    }

    /** Takes stock from the player for every leech inside LEECH_DRAIN_RADIUS, in whole units; the rest carries over. */
    private drainStock(dt: number): void {
        let rate = 0;
        const p = this.player;
        for (const e of this.enemies) {
            if (e.kind === 'leech' && !e.removed) rate += leechDrainRate(Math.hypot(e.x - p.x, e.y - p.y));
        }
        this.drainRateThisStep = rate;
        this.stockBeforeDrain = this.stock;
        if (rate === 0 && this.drainCarry === 0) return; // nothing draining, nothing carried: no work (and no allocation)
        const step = drainStep(this.drainCarry, rate, dt, this.stock);
        this.drainCarry = step.carry;
        this.stock -= step.taken;
        this.drainedThisStep = step.taken;
    }

    private spawnCarrier(): void {
        const cargo = pickEnemyKind(this.elapsed, this.rng);
        this.carrier = createCarrier(this.nextId++, cargo, this.rng, this.screen);
        this.enemies.push(this.carrier);
        this.nextCarrierAt = this.elapsed + CARRIER_INTERVAL;
    }

    private spawnBoss(): void {
        this.bossCount++;
        this.boss = createBoss(this.bossCount, this.nextId++, this.screen);
        this.enemies.push(this.boss);
        this.bossAnnounce = BOSS_ANNOUNCE_DURATION;
    }

    /** Marks an enemy destroyed; a dead boss also schedules the next one. */
    private destroy(e: Enemy): void {
        e.removed = true;
        if (e !== this.boss) return;
        this.boss = null;
        this.nextBossAt = this.elapsed + BOSS_RESPAWN_DELAY;
    }

    private updateEnemies(dt: number, canFire: boolean): void {
        assignHeavySlots(this.enemies, this.player);
        for (const e of this.enemies) {
            if (e.kind === 'carrier') {
                // Dropping is spawning, so like other spawns it stops once the run is ending.
                const drops = updateCarrier(e, dt, this.screen);
                if (drops && canFire) {
                    this.dropsThisStep.push(createDroppedEnemy(e.cargo, this.nextId++, e, this.rng, this.screen));
                    this.droppersThisStep.push(e);
                }
                continue;
            }
            if (e.kind === 'leech') {
                updateLeech(e, dt, this.player);
                continue;
            }
            const fired = e.kind === 'boss' ? updateBoss(e, dt, this.ctx) : updateEnemy(e, dt, this.ctx);
            if (fired && canFire) this.fireVolley(e);
        }
    }

    private fireVolley(e: Enemy): void {
        const speed = getStage(this.elapsed).bulletSpeed;
        const angles = e.kind === 'boss' ? bossVolley(e, this.player) : volleyAngles(e.kind, e, this.player);
        for (const a of angles) {
            this.enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, removed: false });
        }
    }

    private updateEnemyBullets(dt: number, canAbsorb: boolean): void {
        const p = this.player;
        const fieldRadiusSq = this.fieldRadius * this.fieldRadius;
        for (const b of this.enemyBullets) {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (canAbsorb && distanceSq(b.x, b.y, p.x, p.y) <= fieldRadiusSq) {
                b.removed = true;
                this.absorbedPoints.push({ x: b.x, y: b.y });
                this.absorb();
            } else if (isFullyOffScreen(b, ENEMY_BULLET_RADIUS, this.screen)) {
                b.removed = true;
            }
        }
        removeWhere(this.enemyBullets, isRemoved);
    }

    /**
     * Moves the reward items down; while playing, the field takes any item within the absorb radius and (re)starts
     * the boost of its kind from 0 (an item of the other kind replaces the boost). Items fully below the screen are
     * dropped.
     */
    private updateItems(dt: number, canTake: boolean): void {
        for (const item of this.items) {
            const fate = stepItem(item, dt, this.player, this.fieldRadius, canTake, this.screen.height);
            if (fate === 'falling') continue;
            item.removed = true;
            if (fate === 'taken') {
                this.pickupsThisStep.push({ x: item.x, y: item.y, kind: item.kind });
                this.powerupKind = item.kind;
                this.powerupElapsed = 0;
            }
        }
        removeWhere(this.items, isRemoved);
    }

    /** Adds one bullet to the stock, auto-releasing the moment it reaches the cap. */
    absorb(): void {
        this.stock++;
        if (this.stock >= STOCK_MAX) this.release();
    }

    /**
     * Targets for n newly released bullets: on-screen enemies nearest the player first, each given
     * just enough bullets to finish it, then any surplus handed out round-robin in the same order.
     * Returns an empty list when no enemy is on screen.
     */
    assignTargets(n: number): Enemy[] {
        const p = this.player;
        const candidates = this.enemies.filter((e) => this.isTargetable(e));
        candidates.sort((a, b) => distanceSq(a.x, a.y, p.x, p.y) - distanceSq(b.x, b.y, p.x, p.y));
        const targets: Enemy[] = [];
        for (const e of candidates) {
            const take = Math.min(shortfall(e, this.releaseDamage), n - targets.length);
            for (let i = 0; i < take; i++) targets.push(e);
        }
        for (let i = 0; candidates.length > 0 && targets.length < n; i++) {
            targets.push(candidates[i % candidates.length]);
        }
        return targets;
    }

    /**
     * New target for a bullet in flight: the nearest enemy still short of bullets, otherwise the
     * nearest on-screen enemy, otherwise null.
     */
    retarget(b: ReleaseBullet): Enemy | null {
        let best: Enemy | null = null;
        let bestD = Infinity;
        let bestShort = false;
        for (const e of this.enemies) {
            if (!this.isTargetable(e)) continue;
            const short = shortfall(e, this.releaseDamage) > 0;
            const d = distanceSq(e.x, e.y, b.x, b.y);
            if ((short && !bestShort) || (short === bestShort && d < bestD)) {
                best = e;
                bestD = d;
                bestShort = short;
            }
        }
        return best;
    }

    private updateReleaseBullets(dt: number, canHit: boolean): void {
        const maxTurn = RELEASE_TURN_RATE * dt;
        for (const b of this.releaseBullets) {
            if (!b.target || !this.isTargetable(b.target)) setTarget(b, this.retarget(b));
            if (b.target) b.heading = turnToward(b.heading, angleTo(b, b.target), maxTurn);
            b.x += Math.cos(b.heading) * RELEASE_SPEED * dt;
            b.y += Math.sin(b.heading) * RELEASE_SPEED * dt;
            b.age += dt;
            if (canHit) this.hitEnemy(b, RELEASE_SPEED * dt);
            if (b.removed || b.age >= RELEASE_LIFETIME || isFullyOffScreen(b, RELEASE_RADIUS, this.screen)) {
                b.removed = true;
                setTarget(b, null);
                this.settle(b.group);
            }
        }
        removeWhere(this.releaseBullets, isRemoved);
        // Kills of this step come first, then the settlements: a release without kills resets the chain afterwards.
        if (this.chainBroken) {
            this.chainLevel = 0;
            this.chainBroken = false;
        }
    }

    /** Applies one bullet's damage to the first enemy it touches. */
    private hitEnemy(b: ReleaseBullet, travel: number): void {
        for (const e of this.enemies) {
            if (e.removed || !circlesOverlap(b, RELEASE_RADIUS, e, e.radius)) continue;
            b.removed = true;
            // An armored enemy's shield swallows a bullet that comes in from below.
            if (e.kind === 'armored' && shieldBlocks(e, contactPoint(b, e, e.radius + RELEASE_RADIUS, travel))) return;
            e.hp -= this.releaseDamage;
            if (e.hp <= 0) {
                if (e.kind !== 'boss') this.defeatedEnemies.push({ x: e.x, y: e.y, kind: reportedKind(e.kind), heading: b.heading });
                if (e.kind === 'splitter') this.splitsThisStep.push({ x: e.x, y: e.y, heading: b.heading });
                if (e.kind === 'carrier') {
                    this.itemDropsThisStep.push({
                        ...itemDropPoint(e, this.screen.width), kind: pickPowerupKind(this.rng), removed: false
                    });
                }
                this.destroy(e);
                this.recordKill(b.group, e);
            }
            return;
        }
    }

    /** Counts a kill toward its release and notes it for the multi-kill effect (one entry per release per step). */
    private recordKill(group: ReleaseGroup, e: Enemy): void {
        const points = killScore(e);
        if (group.kills.length === 0) {
            group.level = nextChainLevel(this.chainLevel, this.chainSinceKill);
            this.chainLevel = group.level;
        }
        this.lastKillAt = this.chainClock;
        group.kills.push(points);
        tallyKill(this.tally, e.kind === 'boss' ? 'boss' : reportedKind(e.kind), points);
        group.lastX = e.x;
        group.lastY = e.y;
        group.lastIsBoss = e.kind === 'boss';
        const update = this.multiKillUpdates.find((u) => u.id === group.id);
        if (update) {
            update.kills = group.kills.length;
            update.x = e.x;
            update.y = e.y;
        } else {
            this.multiKillUpdates.push({ id: group.id, kills: group.kills.length, x: e.x, y: e.y });
        }
    }

    private settle(group: ReleaseGroup): void {
        group.pending--;
        if (group.pending > 0) return;
        this.addGroupScore(group);
        removeWhere(this.openGroups, (g) => g === group);
    }

    /** Adds a finished release's points to the score and reports it for the multi-kill effect. */
    private addGroupScore(group: ReleaseGroup): void {
        const score = releaseScore(group.kills, group.level);
        this.score += score;
        // A release that killed nothing ends the chain; applied once the step's kills are counted (see updateReleaseBullets).
        if (group.kills.length === 0) this.chainBroken = true;
        this.settlementsThisStep.push({
            id: group.id, kills: group.kills.length, score, x: group.lastX, y: group.lastY, lastIsBoss: group.lastIsBoss
        });
    }

    /** Scores every release that still has bullets in flight (used when the run ends). */
    private flushGroups(): void {
        for (const g of this.openGroups) this.addGroupScore(g);
        this.openGroups.length = 0;
    }

    private touchesPlayer(e: Enemy): boolean {
        return !e.removed && circlesOverlap(this.player, PLAYER_RADIUS, e, e.radius);
    }

    /** The one enemy a contact this frame is resolved against: the boss first, then the first overlap. */
    private findContact(): Enemy | null {
        if (this.boss && this.touchesPlayer(this.boss)) return this.boss;
        for (const e of this.enemies) if (this.touchesPlayer(e)) return e;
        return null;
    }

    private checkContact(): void {
        const p = this.player;
        if (p.invulnerable > 0) return;
        const e = this.findContact();
        if (!e) return;
        if (e === this.boss) {
            // The boss survives a ram but loses HP; a ram that finishes it scores without a release bonus.
            e.hp = Math.max(0, e.hp - BOSS_CONTACT_DAMAGE);
            if (e.hp === 0) {
                const points = killScore(e);
                this.score += points;
                tallyKill(this.tally, 'boss', points);
                this.destroy(e);
            }
        } else {
            // The rammed enemy breaks without scoring; bullets homing on it retarget next frame.
            e.removed = true;
        }
        p.lives--;
        p.invulnerable = PLAYER_INVULNERABLE;
        this.hitsThisStep.push({ x: p.x, y: p.y });
        // Consolation stock, absorbed one bullet at a time so the cap still auto-releases.
        for (let i = 0; i < HIT_STOCK_BONUS; i++) this.absorb();
        if (p.lives <= 0) this.setPhase('ending');
    }
}

