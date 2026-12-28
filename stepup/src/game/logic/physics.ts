import {
    GRAVITY,
    JUMP_LOCK,
    JUMP_SPEED,
    MAX_FALL,
    MAX_PLATFORMS,
    MOVE_SPEED,
    PLATFORM_H,
    PLATFORM_LIFE,
    PLATFORM_MIN_ALPHA,
    PLATFORM_W,
    PLAYER_H,
    PLAYER_W,
    SCREEN_WIDTH,
} from '../params';
import { rectsOverlap, type Wall } from './walls';

export interface Player {
    /** Center x. */
    x: number;
    /** Feet y (world coordinates, y grows downward). */
    y: number;
    vy: number;
    onGround: boolean;
    /** Seconds left before a platform can be built again (set by a jump off the ground). */
    lock: number;
}

export type PlatformKind = 'ground' | 'goal' | 'built';

export interface Platform {
    kind: PlatformKind;
    /** Center x. */
    x: number;
    /** Top surface y. */
    y: number;
    w: number;
    h: number;
    age: number;
}

export type ActionResult = 'jump' | 'platform' | 'none';

export function createPlayer(startY: number): Player {
    return { x: SCREEN_WIDTH / 2, y: startY, vy: 0, onGround: true, lock: 0 };
}

/** A platform without a lifetime that is wider than the screen (the start ground and the goal). */
export function createWidePlatform(kind: 'ground' | 'goal', y: number, h: number): Platform {
    return { kind, x: SCREEN_WIDTH / 2, y, w: SCREEN_WIDTH * 2, h, age: 0 };
}

export function createBuiltPlatform(x: number, y: number): Platform {
    return { kind: 'built', x, y, w: PLATFORM_W, h: PLATFORM_H, age: 0 };
}

/**
 * The action button: a jump on the ground; in the air a platform under the feet, unless the jump lock is
 * running or the platform would overlap a wall. At most MAX_PLATFORMS built platforms exist: a new one
 * removes the oldest.
 */
export function pressAction(player: Player, platforms: Platform[], walls: readonly Wall[] = []): ActionResult {
    if (player.onGround) {
        player.vy = -JUMP_SPEED;
        player.onGround = false;
        player.lock = JUMP_LOCK;
        return 'jump';
    }
    if (player.lock > 0) return 'none';
    const next = createBuiltPlatform(player.x, player.y);
    const area = { x: next.x - next.w / 2, y: next.y, w: next.w, h: next.h };
    if (walls.some((w) => rectsOverlap(area, w))) return 'none';
    platforms.push(next);
    const built = platforms.filter((p) => p.kind === 'built');
    for (let i = 0; i < built.length - MAX_PLATFORMS; i++) {
        platforms.splice(platforms.indexOf(built[i]), 1);
    }
    return 'platform';
}

/** Ages the built platforms (removing the expired) and counts the jump lock down. */
export function tickTimers(player: Player, platforms: Platform[], dt: number): void {
    player.lock = Math.max(0, player.lock - dt);
    for (let i = platforms.length - 1; i >= 0; i--) {
        const p = platforms[i];
        if (p.kind !== 'built') continue;
        p.age += dt;
        if (p.age >= PLATFORM_LIFE) platforms.splice(i, 1);
    }
}

/** Opacity of a platform: built ones fade from 1 to PLATFORM_MIN_ALPHA over their life. */
export function platformAlpha(p: Platform): number {
    if (p.kind !== 'built') return 1;
    return 1 - (1 - PLATFORM_MIN_ALPHA) * Math.min(1, p.age / PLATFORM_LIFE);
}

/**
 * One step of the player: sideways move (clamped to the screen), gravity (semi-implicit Euler), landing on
 * one-way platforms and wall tops, blocking at wall sides and undersides, and the push back from above the
 * top edge of the view. `dir` is -1, 0 or +1.
 */
export function stepPlayer(
    player: Player,
    dir: number,
    dt: number,
    platforms: Platform[],
    viewTop: number,
    walls: readonly Wall[] = [],
): void {
    const prevX = player.x;
    player.x += dir * MOVE_SPEED * dt;
    player.x = Math.max(PLAYER_W / 2, Math.min(SCREEN_WIDTH - PLAYER_W / 2, player.x));
    blockWallSides(player, prevX, walls);

    const prevFeet = player.y;
    player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);
    let nextY = player.y + player.vy * dt;

    if (player.vy < 0) {
        const stopY = wallCeilingStop(player, prevFeet, nextY, walls);
        if (stopY !== null) {
            nextY = stopY;
            player.vy = 0;
        }
        player.y = nextY;
        player.onGround = false;
    } else {
        player.y = nextY;
        player.onGround = false;
        let landedY: number | null = null;
        for (const p of platforms) {
            const overlapX = Math.abs(player.x - p.x) < p.w / 2 + PLAYER_W / 2;
            if (!overlapX || prevFeet > p.y || player.y < p.y) continue;
            if (landedY === null || p.y < landedY) landedY = p.y;
        }
        for (const w of walls) {
            if (!overlapsWallX(w, player.x) || prevFeet > w.y || player.y < w.y) continue;
            if (landedY === null || w.y < landedY) landedY = w.y;
        }
        if (landedY !== null) {
            player.y = landedY;
            player.vy = 0;
            player.onGround = true;
        }
    }

    clampToView(player, viewTop);
}

/** True when the player's rectangle overlaps the wall horizontally (touching edges do not overlap). */
function overlapsWallX(w: Wall, playerX: number): boolean {
    return playerX + PLAYER_W / 2 > w.x && playerX - PLAYER_W / 2 < w.x + w.w;
}

/** Blocks sideways movement into a wall whose vertical span overlaps the player (touching edges are free). */
function blockWallSides(player: Player, prevX: number, walls: readonly Wall[]): void {
    const top = player.y - PLAYER_H;
    const bottom = player.y;
    for (const w of walls) {
        if (bottom <= w.y || top >= w.y + w.h) continue;
        if (!overlapsWallX(w, player.x)) continue;
        const prevLeft = prevX - PLAYER_W / 2;
        const prevRight = prevX + PLAYER_W / 2;
        const leftX = w.x - PLAYER_W / 2;
        const rightX = w.x + w.w + PLAYER_W / 2;
        const leftInScreen = leftX >= PLAYER_W / 2;
        const rightInScreen = rightX <= SCREEN_WIDTH - PLAYER_W / 2;
        if (prevRight <= w.x) player.x = leftX;
        else if (prevLeft >= w.x + w.w) player.x = rightX;
        else if (!leftInScreen) player.x = rightX;
        else if (!rightInScreen) player.x = leftX;
        else player.x = prevX < w.x + w.w / 2 ? leftX : rightX;
    }
}

/** The feet y where a rising player's head hits the bottom of the nearest wall above, or null. */
function wallCeilingStop(player: Player, prevFeet: number, nextY: number, walls: readonly Wall[]): number | null {
    const prevHead = prevFeet - PLAYER_H;
    const nextHead = nextY - PLAYER_H;
    let stopY: number | null = null;
    for (const w of walls) {
        if (!overlapsWallX(w, player.x)) continue;
        const bottom = w.y + w.h;
        if (prevHead < bottom || nextHead > bottom) continue;
        const feetY = bottom + PLAYER_H;
        if (stopY === null || feetY > stopY) stopY = feetY;
    }
    return stopY;
}

/** The head never goes above the top edge of the view (bullets appear there). */
export function clampToView(player: Player, viewTop: number): void {
    const minY = viewTop + PLAYER_H;
    if (player.y < minY) {
        player.y = minY;
        if (player.vy < 0) player.vy = 0;
    }
}

/** A circle against the player's box (PLAYER_W x PLAYER_H): touching counts. */
export function circleTouchesPlayer(cx: number, cy: number, r: number, player: Pick<Player, 'x' | 'y'>): boolean {
    const left = player.x - PLAYER_W / 2;
    const right = player.x + PLAYER_W / 2;
    const top = player.y - PLAYER_H;
    const bottom = player.y;
    const dx = cx - Math.max(left, Math.min(cx, right));
    const dy = cy - Math.max(top, Math.min(cy, bottom));
    return dx * dx + dy * dy <= r * r;
}
