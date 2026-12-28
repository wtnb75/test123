// Items dropped by defeated enemies (pure; no Phaser). See docs/spec/items.md.
import {
    ITEM_DROP_CHANCE,
    ITEM_FALL_SPEED,
    ITEM_LIFE_SHARE,
    ITEM_SIZE,
    ITEM_WIDE_DURATION,
    ITEM_WIDE_EXTRA,
    LIVES,
    PADDLE_HEIGHT,
    PADDLE_WIDTH,
} from '../params';
import type { Rng, Run } from './run';

export type ItemKind = 'wide' | 'life';

/** An item falling from a defeated enemy; its center sits at (x, y). */
export interface Item {
    id: number;
    x: number;
    y: number;
    kind: ItemKind;
}

/**
 * Rolls for a defeated enemy: one draw decides whether an item drops (below ITEM_DROP_CHANCE); only then a
 * second draw picks the kind (life +1 below ITEM_LIFE_SHARE, otherwise wide).
 */
export function rollItemDrop(rng: Rng): ItemKind | undefined {
    if (rng() >= ITEM_DROP_CHANCE) return undefined;
    return rng() < ITEM_LIFE_SHARE ? 'life' : 'wide';
}

/** Current paddle width: wider while the wide item's timer runs. */
export function paddleWidth(wideTimer: number): number {
    return wideTimer > 0 ? PADDLE_WIDTH + ITEM_WIDE_EXTRA : PADDLE_WIDTH;
}

/** Counts the wide effect's timer down; the paddle goes back to PADDLE_WIDTH at 0. */
export function tickWide(run: Run, dt: number): void {
    if (run.wideTimer > 0) run.wideTimer = Math.max(0, run.wideTimer - dt);
}

function applyItem(run: Run, item: Item): void {
    if (item.kind === 'wide') run.wideTimer = ITEM_WIDE_DURATION;
    else run.lives = Math.min(LIVES, run.lives + 1);
}

/**
 * Moves the items down by ITEM_FALL_SPEED × dt. An item overlapping the paddle (the same generous box rule as
 * catching balls, with half ITEM_SIZE) is picked up and its effect applied; one whose centre falls past the
 * bottom exit line is lost. Removed ids go into run.removedItemIds.
 */
export function stepItems(run: Run, dt: number, paddleX: number): void {
    const half = paddleWidth(run.wideTimer) / 2;
    const reachX = half + ITEM_SIZE / 2;
    const reachY = PADDLE_HEIGHT / 2 + ITEM_SIZE / 2;
    let kept = 0;
    for (const item of run.items) {
        item.y += ITEM_FALL_SPEED * dt;
        if (item.y > run.height + ITEM_SIZE / 2) {
            run.removedItemIds.push(item.id);
            continue;
        }
        if (Math.abs(item.x - paddleX) <= reachX && Math.abs(item.y - run.paddleY) <= reachY) {
            applyItem(run, item);
            run.removedItemIds.push(item.id);
            continue;
        }
        run.items[kept++] = item;
    }
    run.items.length = kept;
}
