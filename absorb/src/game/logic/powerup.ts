import {
    FIELD_RADIUS, POWERUP_BLINK_HALF_PERIOD, POWERUP_BLINK_TIME, POWERUP_DAMAGE_COLOR, POWERUP_DURATION, POWERUP_EPS,
    POWERUP_FIELD_RADIUS, POWERUP_ITEM_RADIUS, POWERUP_ITEM_SPEED, POWERUP_PICKUP_RING_DURATION, POWERUP_RADIUS_COLOR,
    POWERUP_RELEASE_DAMAGE
} from './constants';
import { effectProgress } from './effects';
import type { Point, Rng } from './geometry';

/** The two kinds of carrier loot (docs/spec/powerup.md): a wider absorb field, or stronger release bullets. */
export type PowerupKind = 'radius' | 'damage';

/** A reward item falling from where a carrier was killed (docs/spec/powerup.md). */
export interface PowerupItem extends Point {
    kind: PowerupKind;
    removed: boolean;
}

/** An item the field took this frame, with its kind (for the pickup ring). */
export interface PowerupPickup extends Point {
    kind: PowerupKind;
}

/** What one item does in a frame. */
export type ItemFate = 'falling' | 'taken' | 'gone';

/** The kind of a dropped item: the radius boost or the damage boost, with equal odds from the injected rng. */
export function pickPowerupKind(rng: Rng): PowerupKind {
    return rng() < 0.5 ? 'radius' : 'damage';
}

/** The colour of a kind's item, boosted edge and pickup ring. */
export function powerupColor(kind: PowerupKind | null): number {
    return kind === 'damage' ? POWERUP_DAMAGE_COLOR : POWERUP_RADIUS_COLOR;
}

/**
 * Moves an item down by one frame and decides its fate: taken when its centre is within `fieldRadius` of the
 * player (only if `canTake`), gone once it is fully below the screen, otherwise still falling. The take is
 * checked after the move and before the off-screen test, so an item leaving the screen is still taken if it
 * is inside the field that frame.
 */
export function stepItem(item: PowerupItem, dt: number, player: Point, fieldRadius: number, canTake: boolean, screenHeight: number): ItemFate {
    item.y += POWERUP_ITEM_SPEED * dt;
    const dx = item.x - player.x;
    const dy = item.y - player.y;
    if (canTake && dx * dx + dy * dy <= fieldRadius * fieldRadius) return 'taken';
    return item.y > screenHeight + POWERUP_ITEM_RADIUS ? 'gone' : 'falling';
}

/** Where a killed carrier's item starts: the carrier's spot, with x kept on the screen. */
export function itemDropPoint(carrier: Point, screenWidth: number): Point {
    return { x: Math.min(Math.max(carrier.x, 0), screenWidth), y: carrier.y };
}

/**
 * The boost clock after a frame's time has been added: `elapsed` seconds since the item was taken (null when no
 * boost). The boost ends at POWERUP_DURATION (within POWERUP_EPS, since the clock is a sum of frame deltas).
 */
export function advanceBoost(elapsed: number | null, dt: number): number | null {
    if (elapsed === null) return null;
    const next = elapsed + dt;
    return next >= POWERUP_DURATION - POWERUP_EPS ? null : next;
}

/** The absorb radius while the boost clock reads `elapsed` for `kind` (null = no boost; only "radius" widens it). */
export function boostFieldRadius(kind: PowerupKind | null, elapsed: number | null): number {
    return elapsed !== null && kind === 'radius' ? POWERUP_FIELD_RADIUS : FIELD_RADIUS;
}

/** The damage of one release bullet hit while the boost clock reads `elapsed` for `kind`. */
export function boostReleaseDamage(kind: PowerupKind | null, elapsed: number | null): number {
    return elapsed !== null && kind === 'damage' ? POWERUP_RELEASE_DAMAGE : 1;
}

/**
 * Whether the field's edge shows the boost colour while the clock reads `elapsed`: always at first, then from
 * the last POWERUP_BLINK_TIME seconds on, in the even half periods but not the odd ones.
 */
export function edgeShowsBoost(elapsed: number | null): boolean {
    if (elapsed === null) return false;
    const blinkFrom = POWERUP_DURATION - POWERUP_BLINK_TIME;
    if (elapsed < blinkFrom) return true;
    return Math.floor((elapsed - blinkFrom) / POWERUP_BLINK_HALF_PERIOD) % 2 === 0;
}

/** Progress of the pickup ring `age` seconds after it started; -1 when not showing. */
export function pickupRingProgress(age: number): number {
    return effectProgress(age, POWERUP_PICKUP_RING_DURATION);
}

/** Pickup ring radius: it grows from the normal field to the boosted field. */
export function pickupRingRadius(progress: number): number {
    return FIELD_RADIUS + (POWERUP_FIELD_RADIUS - FIELD_RADIUS) * progress;
}

/**
 * The pickup ring in play: one ring that restarts whenever an item is taken, in that item's kind colour.
 * Drawing only; the rules never read this. Like the absorb effects it only lives while playing, so any other
 * phase (including the frame the run ends) clears it and starts nothing.
 */
export class PickupEffects {
    /** Seconds since the ring started; Infinity when none is playing. */
    ringAge = Infinity;
    /** The kind of the item that started the ring (read only while `ringAge` is finite). */
    ringKind: PowerupKind = 'radius';

    update(dt: number, pickups: readonly PowerupPickup[], playing: boolean): void {
        if (!playing) {
            this.clear();
            return;
        }
        this.ringAge += dt;
        const last = pickups[pickups.length - 1];
        if (last) {
            this.ringAge = 0;
            this.ringKind = last.kind;
        }
    }

    clear(): void {
        this.ringAge = Infinity;
    }
}
