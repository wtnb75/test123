import { describe, expect, it } from 'vitest';
import { findPath, getTerrain, indexOf, initialTerrain } from './board';
import { GRID_COLS, GRID_ROWS } from './config';
import { routePoint } from './flight';
import { DEFAULT_MAP_ID, MAPS, createMapGame, mapById } from './maps';
import { createGame } from './world';

const key = (p: { col: number; row: number }) => `${p.row},${p.col}`;

describe('maps', () => {
    it('defines three maps with distinct ids and the current map first as the default', () => {
        expect(MAPS).toHaveLength(3);
        expect(new Set(MAPS.map((m) => m.id)).size).toBe(3);
        expect(MAPS[0].id).toBe(DEFAULT_MAP_ID);
    });

    it.each(MAPS.map((m) => [m.id, m] as const))('%s: S and G are plain cells and there is a way from S to G', (_id, map) => {
        const { board, path } = createMapGame(map.id);
        expect(board.start).toEqual(map.start);
        expect(board.goal).toEqual(map.goal);
        expect(map.start.row).toBe(0);
        expect(map.goal.row).toBe(GRID_ROWS - 1);
        expect(getTerrain(board, map.start.col, map.start.row)).toBe('plain');
        expect(getTerrain(board, map.goal.col, map.goal.row)).toBe('plain');
        expect(findPath(board)).toEqual(path);
        expect(path[0]).toEqual(map.start);
        expect(path[path.length - 1]).toEqual(map.goal);
    });

    it.each(MAPS.map((m) => [m.id, m] as const))('%s: rocks and swamps are on the board and do not overlap', (_id, map) => {
        const cells = [...map.rocks, ...map.swamps];
        for (const [row, col] of cells) {
            expect(row >= 0 && row < GRID_ROWS && col >= 0 && col < GRID_COLS).toBe(true);
        }
        expect(new Set(cells.map(([row, col]) => `${row},${col}`)).size).toBe(cells.length);
        const { board } = createMapGame(map.id);
        for (const [row, col] of map.rocks) expect(board.terrain[indexOf(board, col, row)]).toBe('rock');
        for (const [row, col] of map.swamps) expect(board.terrain[indexOf(board, col, row)]).toBe('swamp');
        expect(board.terrain.filter((t) => t !== 'plain')).toHaveLength(cells.length);
    });

    it('keeps the default map identical to the game without maps', () => {
        const state = createMapGame(DEFAULT_MAP_ID);
        expect(state).toEqual(createGame(initialTerrain()));
        expect(state.board.start).toEqual({ col: 4, row: 0 });
        expect(state.board.goal).toEqual({ col: 4, row: 11 });
        expect(state.path).toHaveLength(14);
    });

    it('gives each map its own layout', () => {
        const games = MAPS.map((m) => createMapGame(m.id));
        expect(new Set(games.map((g) => g.board.terrain.join())).size).toBe(3);
        expect(new Set(games.map((g) => `${key(g.board.start)}>${key(g.board.goal)}`)).size).toBe(3);
        // Step counts and buildable cells as listed in spec/maps.md.
        expect(games.map((g) => g.path.length - 1)).toEqual([13, 17, 15]);
        expect(MAPS.map((m) => GRID_COLS * GRID_ROWS - 2 - m.rocks.length)).toEqual([101, 96, 103]);
    });

    it('flies flyers along the straight line between the S and G of the map', () => {
        for (const map of MAPS) {
            const { route } = createMapGame(map.id);
            expect(route.len).toBeCloseTo(Math.hypot((map.goal.col - map.start.col) * 56, (map.goal.row - map.start.row) * 56));
        }
    });

    // Cell centres are x = 46 + 56 * col and y = 124 + 56 * row.
    it.each([
        ['crag', [102, 124], [270, 432], [438, 740]],
        ['marsh', [382, 124], [270, 432], [158, 740]]
    ])('%s: moves a flyer diagonally from S through the middle to G', (id, start, middle, goal) => {
        const { route } = createMapGame(id);
        const p = { x: -1, y: -1 };
        for (const [traveled, [x, y]] of [[0, start], [route.len / 2, middle], [route.len, goal]] as const) {
            routePoint(route, traveled, p);
            expect(p.x).toBeCloseTo(x);
            expect(p.y).toBeCloseTo(y);
        }
    });

    it('falls back to the default map for a missing or unknown id', () => {
        expect(mapById(undefined).id).toBe(DEFAULT_MAP_ID);
        expect(mapById('nope').id).toBe(DEFAULT_MAP_ID);
        expect(mapById(MAPS[2].id)).toBe(MAPS[2]);
    });
});
