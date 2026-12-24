import { terrainFrom } from './board';
import { MAP_DEFS } from './config';
import { createGame, type GameState } from './world';

export type MapId = (typeof MAP_DEFS)[number]['id'];
export type MapDef = (typeof MAP_DEFS)[number];

export const MAPS: readonly MapDef[] = MAP_DEFS;
export const DEFAULT_MAP_ID: MapId = MAP_DEFS[0].id;

/** The map with this id; the default map when the id is missing or unknown. */
export function mapById(id: string | undefined): MapDef {
    return MAPS.find((m) => m.id === id) ?? MAPS[0];
}

/** A new game on the chosen map. */
export function createMapGame(id: string | undefined): GameState {
    const map = mapById(id);
    return createGame(terrainFrom(map.rocks, map.swamps), map);
}
