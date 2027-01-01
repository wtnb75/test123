import { describe, expect, it } from 'vitest';
import { createBoard, getCell, setCell, type Terrain } from './board';
import { GRID_COLS, GRID_ROWS, PLACE_GUIDE_FADE, PLACE_GUIDE_SHOW } from './config';
import { createPlaceGuide, firstPlaceTarget, PLACE_GUIDE_PARAMS } from './guide';
import { createMapGame, MAPS } from './maps';
import { tapCell } from './world';

describe('firstPlaceTarget', () => {
    it.each(MAPS.map((m) => [m.id, m] as const))('%s: picks a cell where the first wall can be placed', (_id, map) => {
        const state = createMapGame(map.id);
        const target = firstPlaceTarget(state.board);
        expect(target).not.toBeNull();
        expect(target).not.toEqual(state.board.start);
        expect(target).not.toEqual(state.board.goal);
        expect(getCell(state.board, target!.col, target!.row)).toBe('empty');
        expect(tapCell(state, target!.col, target!.row)).toBe('placed');
        expect(getCell(state.board, target!.col, target!.row)).toBe('wall');
    });

    it('is deterministic and does not leave the board changed', () => {
        const state = createMapGame(MAPS[0].id);
        const before = [...state.board.cells];
        const a = firstPlaceTarget(state.board);
        const b = firstPlaceTarget(state.board);
        expect(a).toEqual(b);
        expect(state.board.cells).toEqual(before);
    });

    it('returns null when the only path cell would block the path', () => {
        const narrow = createBoard(1, 3, new Array<Terrain>(3).fill('plain'), {
            start: { col: 0, row: 0 },
            goal: { col: 0, row: 2 }
        });
        expect(firstPlaceTarget(narrow)).toBeNull();
    });

    it('returns null when all cells are rocks or occupied', () => {
        const rocks = createBoard(
            undefined,
            undefined,
            new Array<Terrain>(GRID_COLS * GRID_ROWS).fill('rock'),
            { start: { col: 0, row: 0 }, goal: { col: 0, row: 1 } }
        );
        expect(firstPlaceTarget(rocks)).toBeNull();

        const occupied = createBoard();
        for (let row = 0; row < GRID_ROWS; row++) {
            for (let col = 0; col < GRID_COLS; col++) setCell(occupied, col, row, 'wall');
        }
        expect(firstPlaceTarget(occupied)).toBeNull();
    });
});

describe('place guide', () => {
    it('starts visible with the tap animating, and fades out at PLACE_GUIDE_SHOW', () => {
        const guide = createPlaceGuide();
        expect(guide.visible).toBe(true);
        expect(guide.frame()).not.toBeNull();
        expect(PLACE_GUIDE_PARAMS.timing.showMs).toBe(PLACE_GUIDE_SHOW * 1000);
        expect(PLACE_GUIDE_PARAMS.timing.fadeMs).toBe(PLACE_GUIDE_FADE * 1000);
        guide.advance(PLACE_GUIDE_SHOW * 1000 - 1);
        expect(guide.visible).toBe(true);
        guide.advance(1);
        expect(guide.visible).toBe(false);
        expect(guide.frame()).toBeNull();
    });

    it('hides at once when dismissed by the first placement', () => {
        const guide = createPlaceGuide();
        guide.act();
        expect(guide.visible).toBe(false);
        expect(guide.frame()).toBeNull();
    });
});
