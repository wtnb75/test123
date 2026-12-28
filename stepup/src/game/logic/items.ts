// Item pickups (docs/spec/items.md): fixed slots on stages 2 and 3, no rng.
import { ITEM_R, type ItemDef, type ItemKind, PX_PER_METER, STAGE_ITEMS, type StageDef } from '../params';
import { circleTouchesPlayer, type Player } from './physics';

export interface Item {
    kind: ItemKind;
    /** Centre x (world = screen x). */
    x: number;
    /** Centre y (world coordinates, grows downward). */
    y: number;
}

const NO_ITEMS: readonly ItemDef[] = [];

/** The fixed item slots of a stage (none on stage 1). */
export const stageItems = (stage: StageDef): readonly ItemDef[] => STAGE_ITEMS[stage.number] ?? NO_ITEMS;

/** World y of an item slot's centre. */
export const itemY = (startY: number, def: ItemDef): number => startY - def.topMeters * PX_PER_METER;

/** Circle (radius ITEM_R) against the player's box: touching counts (same rule as bullets). */
export function itemTouchesPlayer(item: Item, player: Pick<Player, 'x' | 'y'>): boolean {
    return circleTouchesPlayer(item.x, item.y, ITEM_R, player);
}
