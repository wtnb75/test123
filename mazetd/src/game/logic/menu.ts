// Buttons of the Title and Result screens (spec/maps.md): where they are and what a tap on them means.
import {
    CANVAS_W,
    MAP_CARD_GAP,
    MAP_CARD_H,
    MAP_CARD_W,
    MAP_CARD_Y,
    RESULT_BUTTON_H,
    RESULT_BUTTON_W,
    RESULT_RETRY_Y,
    RESULT_TITLE_Y,
    TITLE_START_H,
    TITLE_START_W,
    TITLE_START_Y
} from './config';
import { contains, type Rect } from './layout';
import { MAPS, type MapId } from './maps';

const CARDS_LEFT = (CANVAS_W - (MAP_CARD_W * MAPS.length + MAP_CARD_GAP * (MAPS.length - 1))) / 2;

/** One card per map, in the order of MAPS. */
export const MAP_CARDS: readonly Rect[] = MAPS.map((_, i) => ({
    x: CARDS_LEFT + i * (MAP_CARD_W + MAP_CARD_GAP),
    y: MAP_CARD_Y,
    w: MAP_CARD_W,
    h: MAP_CARD_H
}));

export const TITLE_START: Rect = { x: (CANVAS_W - TITLE_START_W) / 2, y: TITLE_START_Y, w: TITLE_START_W, h: TITLE_START_H };

export type ResultAction = 'retry' | 'title';

export const RESULT_BUTTONS: Readonly<Record<ResultAction, Rect>> = {
    retry: { x: (CANVAS_W - RESULT_BUTTON_W) / 2, y: RESULT_RETRY_Y, w: RESULT_BUTTON_W, h: RESULT_BUTTON_H },
    title: { x: (CANVAS_W - RESULT_BUTTON_W) / 2, y: RESULT_TITLE_Y, w: RESULT_BUTTON_W, h: RESULT_BUTTON_H }
};

export type TitleAction = { type: 'select'; mapId: MapId } | { type: 'start' };

export function titleActionAt(x: number, y: number): TitleAction | null {
    if (contains(TITLE_START, x, y)) return { type: 'start' };
    const i = MAP_CARDS.findIndex((card) => contains(card, x, y));
    return i < 0 ? null : { type: 'select', mapId: MAPS[i].id };
}

export function resultActionAt(x: number, y: number): ResultAction | null {
    if (contains(RESULT_BUTTONS.retry, x, y)) return 'retry';
    return contains(RESULT_BUTTONS.title, x, y) ? 'title' : null;
}
