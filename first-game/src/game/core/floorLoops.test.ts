import { describe, expect, it } from 'vitest';
import type { FloorGraph } from './floorGraph';
import type { FloorPlacement, PlacedRoom } from './floorLayout';
import { HEADING_VECTOR } from './floorLayout';
import {
  LOOP_COUNT_MAX,
  LOOP_MAX_LENGTH,
  LOOP_MIN_LENGTH,
  chooseLoop,
  enterableDoors,
  loopCandidates,
  loopCountFromDraw,
  placeLoops,
  type LoopCandidate,
  type LoopRoute
} from './floorLoops';
import type { Position, StageDoor } from './types';

// docs/spec/rooms-and-floors.md "輪": the hand-worked examples (8x8 rooms) of the "テスト観点".
const room = (doors: StageDoor[] = []): PlacedRoom => ({ width: 8, height: 8, doors });
const FAR = { x: 60, y: 60 };
const MANHATTAN_STEP = (a: Position, b: Position): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Room 0 (the start room: never in a loop) far away, then rooms 1.. at the given top-left cells. */
const floorOf = (
  origins: { x: number; y: number }[],
  rooms: PlacedRoom[] = origins.map(() => room()),
  box: { cols: number; rows: number } = { cols: 100, rows: 100 }
) => ({
  rooms: [room(), ...rooms],
  placement: {
    roomOrigin: [FAR, ...origins],
    corridors: [],
    cols: box.cols,
    rows: box.rows
  } as FloorPlacement,
  graph: { startRoom: 0, corridors: [] } as FloorGraph
});

/** True when the path is a 1-cell-wide simple path: consecutive cells touch by a side, other pairs do not. */
const isSimplePath = (cells: readonly Position[]): boolean => {
  for (let i = 0; i < cells.length; i += 1) {
    for (let j = i + 1; j < cells.length; j += 1) {
      const distance = MANHATTAN_STEP(cells[i], cells[j]);
      if (j === i + 1 ? distance !== 1 : distance <= 1) {
        return false;
      }
    }
  }
  return true;
};

const cellsOfRoute = (route: LoopRoute): string[] => route.cells.map((cell) => `${cell.x},${cell.y}`);

describe('loopCountFromDraw', () => {
  it('is floor(r * (max + 1)): 0, 1 and 2 are equally likely', () => {
    expect([0, 0.33, 0.34, 0.66, 0.67, 0.99].map((r) => loopCountFromDraw(r))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(LOOP_COUNT_MAX).toBe(2);
  });

  it('never exceeds the maximum, also for a draw of exactly 1 and for another maximum', () => {
    expect(loopCountFromDraw(1)).toBe(2);
    expect(loopCountFromDraw(0.99, 0)).toBe(0);
    expect(loopCountFromDraw(0.99, 1)).toBe(1);
    expect(loopCountFromDraw(0.5, 1)).toBe(1);
    expect(loopCountFromDraw(0.49, 1)).toBe(0);
  });
});

describe('loopCandidates', () => {
  it('offers a horizontal pair with one route per east-wall door, straight where the rows line up', () => {
    const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 14, y: 2 }]);
    const candidates = loopCandidates(rooms, placement, graph);

    expect(candidates).toHaveLength(1);
    expect(candidates[0].from).toBe(1);
    expect(candidates[0].to).toBe(2);
    const routes = candidates[0].routes;
    expect(routes).toHaveLength(8);
    expect(routes.map((route) => route.fromDoor)).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7].map((y) => ({ cell: { x: 7, y }, side: 'E' }))
    );
    // Rows 2..7 of P face Q's west wall: a straight 6-cell corridor. Row 1 is 7 and row 0 is 8 cells (a bend).
    expect(routes.map((route) => route.length)).toEqual([8, 7, 6, 6, 6, 6, 6, 6]);
    const straight = routes[2];
    expect(straight).toEqual({
      fromDoor: { cell: { x: 7, y: 2 }, side: 'E' },
      toDoor: { cell: { x: 0, y: 0 }, side: 'W' },
      heading: 'E',
      length: 6,
      cells: [8, 9, 10, 11, 12, 13].map((x) => ({ x, y: 2 }))
    });
    const bent = routes[0];
    expect(bent.toDoor).toEqual({ cell: { x: 0, y: 0 }, side: 'W' });
    expect(bent.length).toBe(8);
    expect(bent.cells[0]).toEqual({ x: 8, y: 0 });
    expect(bent.cells[bent.cells.length - 1]).toEqual({ x: 13, y: 2 });
    expect(isSimplePath(bent.cells)).toBe(true);
    for (const route of routes) {
      expect(isSimplePath(route.cells)).toBe(true);
      expect(route.cells).toHaveLength(route.length);
      expect(route.cells[0]).toEqual({
        x: 7 + 1,
        y: route.fromDoor.cell.y
      });
      const last = route.cells[route.cells.length - 1];
      const to = HEADING_VECTOR[route.toDoor.side];
      expect(last.x - to.x).toBe(14 + route.toDoor.cell.x);
      expect(last.y - to.y).toBe(2 + route.toDoor.cell.y);
    }
  });

  it('offers a vertical pair (P above Q): south and north doors, straight where the columns line up', () => {
    const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 2, y: 12 }]);
    const candidates = loopCandidates(rooms, placement, graph);

    expect(candidates).toHaveLength(1);
    const routes = candidates[0].routes;
    expect(routes.map((route) => route.fromDoor.cell)).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: 7 }))
    );
    expect(routes.every((route) => route.fromDoor.side === 'S')).toBe(true);
    expect(routes.every((route) => route.toDoor.side === 'N')).toBe(true);
    expect(routes.map((route) => route.length)).toEqual([6, 5, 4, 4, 4, 4, 4, 4]);
    expect(routes[2].cells).toEqual([8, 9, 10, 11].map((y) => ({ x: 2, y })));
    expect(routes[2].toDoor).toEqual({ cell: { x: 0, y: 0 }, side: 'N' });
  });

  it('also joins diagonal rooms, through the walls of both separated axes, and a door may sit on a corner', () => {
    const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 14, y: 12 }]);
    const candidates = loopCandidates(rooms, placement, graph);

    expect(candidates).toHaveLength(1);
    const routes = candidates[0].routes;
    const doors = routes.map((route) => `${route.fromDoor.cell.x},${route.fromDoor.cell.y},${route.fromDoor.side}`);
    // P's east wall first (rows 0..6), then the south wall (row 7, columns 0..6); the corner (7, 7) twice (E then S).
    expect(routes[0].fromDoor).toEqual({ cell: { x: 7, y: 0 }, side: 'E' });
    expect(routes[routes.length - 3].fromDoor).toEqual({ cell: { x: 6, y: 7 }, side: 'S' });
    expect(routes[routes.length - 2].fromDoor).toEqual({ cell: { x: 7, y: 7 }, side: 'E' });
    expect(routes[routes.length - 1].fromDoor).toEqual({ cell: { x: 7, y: 7 }, side: 'S' });
    expect(doors).toHaveLength(8 + 8);
    const sides = new Set(routes.map((route) => `${route.fromDoor.side}>${route.toDoor.side}`));
    expect(sides).toEqual(new Set(['E>W', 'S>W']));
    // The route from P's corner bends around: east along the top, then south beside Q.
    expect(routes[routes.length - 2].cells[0]).toEqual({ x: 8, y: 7 });
    expect(routes[routes.length - 2].cells[routes[routes.length - 2].cells.length - 1]).toEqual({ x: 13, y: 12 });
    for (const route of routes) {
      expect(route.length).toBeGreaterThanOrEqual(LOOP_MIN_LENGTH);
      expect(route.length).toBeLessThanOrEqual(LOOP_MAX_LENGTH);
      expect(isSimplePath(route.cells)).toBe(true);
    }
  });

  it('keeps 3..26 cells: a 1-cell gap bends to 3 cells, a 26-cell gap is straight, a 27-cell gap has no route', () => {
    const routeLengths = (gap: number): number[] => {
      const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 8 + gap, y: 2 }]);
      return loopCandidates(rooms, placement, graph).flatMap((pair) => pair.routes.map((route) => route.length));
    };

    // Gap 1: the doors are 2 rows apart at least (LoopMinLength 3), so the 3-cell corridor runs down the gap.
    expect(routeLengths(1)).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);
    const gapOne = floorOf([{ x: 0, y: 0 }, { x: 9, y: 2 }]);
    const [gapOneRoute] = loopCandidates(gapOne.rooms, gapOne.placement, gapOne.graph)[0].routes;
    expect(gapOneRoute.cells).toEqual([{ x: 8, y: 0 }, { x: 8, y: 1 }, { x: 8, y: 2 }]);
    expect(gapOneRoute.toDoor).toEqual({ cell: { x: 0, y: 0 }, side: 'W' });
    expect(routeLengths(3)).toEqual([5, 4, 3, 3, 3, 3, 3, 3]);
    expect(routeLengths(26)).toEqual([26, 26, 26, 26, 26, 26]);
    expect(routeLengths(27)).toEqual([]);
    expect([LOOP_MIN_LENGTH, LOOP_MAX_LENGTH]).toEqual([3, 26]);
  });

  it('offers nothing when two rooms are diagonal and too far apart for 26 cells', () => {
    const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 30, y: 30 }]);

    expect(loopCandidates(rooms, placement, graph)).toEqual([]);
  });

  it('keeps a loop door 2 away from the room\'s other doors and ends 2 away from the other room\'s doors', () => {
    const { rooms, placement, graph } = floorOf(
      [{ x: 0, y: 0 }, { x: 14, y: 2 }],
      [room([{ cell: { x: 7, y: 3 }, side: 'E' }]), room([{ cell: { x: 0, y: 2 }, side: 'W' }])]
    );
    const routes = loopCandidates(rooms, placement, graph)[0].routes;

    // P's east wall: rows 2, 3 and 4 are within Chebyshev 2 of the door at (7, 3).
    expect(routes.map((route) => route.fromDoor.cell.y)).toEqual([0, 1, 5, 6, 7]);
    // Q's door at local (0, 2) is floor row 4: its west wall ends leave rows 2, 3, 4, 5 out.
    for (const route of routes) {
      const floorY = 2 + route.toDoor.cell.y;
      expect(Math.abs(floorY - 4)).toBeGreaterThanOrEqual(2);
    }
  });

  it('offers nothing when every door cell on a facing wall is too near an existing door', () => {
    const blocked = (x: number): StageDoor[] => [0, 2, 4, 6].map((y) => ({ cell: { x, y }, side: x === 7 ? 'E' : 'W' }));
    const noStarts = floorOf([{ x: 0, y: 0 }, { x: 14, y: 2 }], [room(blocked(7)), room()]);
    const noEnds = floorOf([{ x: 0, y: 0 }, { x: 14, y: 2 }], [room(), room(blocked(0))]);

    expect(loopCandidates(noStarts.rooms, noStarts.placement, noStarts.graph)).toEqual([]);
    expect(loopCandidates(noEnds.rooms, noEnds.placement, noEnds.graph)).toEqual([]);
  });

  it('drops the routes of a pair a third room keeps apart: R at (9, 3) blocks every path between P and Q', () => {
    // R is 4x4 (x 9..12, y 3..6): its expanded rectangle blocks every cell between P and Q.
    const { rooms, placement, graph } = floorOf(
      [{ x: 0, y: 0 }, { x: 14, y: 2 }, { x: 9, y: 3 }],
      [room(), room(), { width: 4, height: 4, doors: [] }]
    );
    const pairs = loopCandidates(rooms, placement, graph).map((pair) => [pair.from, pair.to]);

    expect(pairs).not.toContainEqual([1, 2]);
    expect(pairs).toEqual(expect.arrayContaining([[1, 3], [2, 3]]));
  });

  it('bends around a cell of another corridor (a cell at (10, 5) lengthens the rows 4..6 routes)', () => {
    const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 14, y: 2 }]);
    const withCorridor: FloorPlacement = { ...placement, corridors: [[{ x: 10, y: 5 }]] };
    const routes = loopCandidates(rooms, withCorridor, graph)[0].routes;

    expect(routes).toHaveLength(8);
    for (const route of routes) {
      for (const cell of route.cells) {
        expect(MANHATTAN_STEP(cell, { x: 10, y: 5 })).toBeGreaterThan(1);
      }
      expect(isSimplePath(route.cells)).toBe(true);
    }
    // Row 4 must go around (10, 5) and the cells beside it: longer than the straight 6.
    expect(routes.find((route) => route.fromDoor.cell.y === 4)!.length).toBeGreaterThan(6);
    expect(routes.find((route) => route.fromDoor.cell.y === 3)!.length).toBe(6);
  });

  it('keeps the path inside the floor\'s bounding rectangle (a detour above the box is not taken)', () => {
    // P and Q stand side by side in a box 8 rows tall; R blocks every row between them.
    const { rooms, placement, graph } = floorOf(
      [{ x: 0, y: 0 }, { x: 14, y: 0 }, { x: 9, y: 0 }],
      [room(), room(), { width: 4, height: 8, doors: [] }],
      { cols: 22, rows: 8 }
    );
    const pairs = loopCandidates(rooms, placement, graph).map((pair) => [pair.from, pair.to]);

    expect(pairs).not.toContainEqual([1, 2]);
  });

  it('never joins room 0, a pair a corridor already joins, or a pair of rooms that touch', () => {
    const near = floorOf([{ x: 0, y: 0 }]);
    const joined = floorOf([{ x: 0, y: 0 }, { x: 14, y: 2 }]);
    const withRoomA: FloorPlacement = { ...near.placement, roomOrigin: [{ x: 0, y: 0 }, { x: 14, y: 2 }] };
    const linked: FloorGraph = {
      startRoom: 0,
      corridors: [{ from: { room: 1, door: 0 }, to: { room: 2, door: 0 } }]
    };

    // Room 0 (the start room) is at (0,0) and room 1 lies across from it: no loop for room 0.
    expect(loopCandidates([room(), room()], withRoomA, near.graph)).toEqual([]);
    expect(loopCandidates(joined.rooms, joined.placement, linked)).toEqual([]);
  });
});

describe('chooseLoop', () => {
  const { rooms, placement, graph } = floorOf([{ x: 0, y: 0 }, { x: 14, y: 2 }]);
  const [candidate] = loopCandidates(rooms, placement, graph);

  it('takes the pair floor(r1 * pairs) and the route floor(r2 * routes), and heads out of the from door', () => {
    const loop = chooseLoop(rooms, placement, [candidate], 0, 0.34);

    expect(loop).toMatchObject({
      from: 1,
      to: 2,
      heading: 'E',
      length: 6,
      fromDoor: { cell: { x: 7, y: 2 }, side: 'E' },
      toDoor: { cell: { x: 0, y: 0 }, side: 'W' }
    });
    expect(loop.cells).toEqual([8, 9, 10, 11, 12, 13].map((x) => ({ x, y: 2 })));
  });

  it('picks a bent route when the draw lands on it, and stays inside the lists for a draw of 1', () => {
    const bent = chooseLoop(rooms, placement, [candidate], 0, 0);
    const pair: LoopCandidate = {
      from: 1,
      to: 2,
      routes: [
        { ...candidate.routes[0], heading: 'E', length: 1, cells: [{ x: 8, y: 0 }] },
        { ...candidate.routes[1], heading: 'S', length: 2, cells: [{ x: 8, y: 1 }, { x: 8, y: 2 }] }
      ]
    };

    expect(bent.fromDoor).toEqual({ cell: { x: 7, y: 0 }, side: 'E' });
    expect(cellsOfRoute(bent)).toEqual(['8,0', '9,0', '10,0', '11,0', '12,0', '13,0', '13,1', '13,2']);
    expect(chooseLoop(rooms, placement, [pair], 1, 1).toDoor).toEqual(pair.routes[1].toDoor);
  });
});

describe('placeLoops', () => {
  const rooms = [
    room(),
    room([{ cell: { x: 0, y: 0 }, side: 'W' }]),
    room([{ cell: { x: 7, y: 7 }, side: 'E' }])
  ];
  const placement = (): FloorPlacement => ({
    roomOrigin: [FAR, { x: 0, y: 0 }, { x: 14, y: 2 }],
    corridors: [],
    cols: 100,
    rows: 100
  });
  const graph: FloorGraph = { startRoom: 0, corridors: [] };
  const draws = (...values: number[]) => {
    let at = 0;
    return () => values[Math.min(at++, values.length - 1)];
  };

  it('places no loop when the count draw says 0, or when the maximum is 0', () => {
    expect(placeLoops(rooms, placement(), graph, draws(0.2)).loops).toEqual([]);
    expect(placeLoops(rooms, placement(), graph, draws(0.99), 0).loops).toEqual([]);
  });

  it('adds the loop\'s corridor, and its door at the end of both rooms\' door lists, with matching door refs', () => {
    const looped = placeLoops(rooms, placement(), graph, draws(0.34, 0, 0.34));

    expect(looped.loops).toHaveLength(1);
    expect(looped.placement.corridors).toHaveLength(1);
    expect(looped.placement.corridors[0]).toEqual(looped.loops[0].cells);
    expect(looped.graph.corridors).toEqual([{ from: { room: 1, door: 1 }, to: { room: 2, door: 1 } }]);
    expect(looped.rooms[1].doors).toEqual([rooms[1].doors[0], looped.loops[0].fromDoor]);
    expect(looped.rooms[2].doors).toEqual([rooms[2].doors[0], looped.loops[0].toDoor]);
    expect(looped.loops[0].cells).toEqual([8, 9, 10, 11, 12, 13].map((x) => ({ x, y: 2 })));
    // The inputs are not changed.
    expect(rooms[1].doors).toHaveLength(1);
    expect(graph.corridors).toHaveLength(0);
  });

  it('stops when no pair is left: two loops asked, one pair available, one loop placed', () => {
    const looped = placeLoops(rooms, placement(), graph, draws(0.67, 0, 0));

    expect(looped.loops).toHaveLength(1);
  });

  it('places a second loop between another pair when there is one', () => {
    const four = [...rooms, room([{ cell: { x: 0, y: 0 }, side: 'W' }])];
    const place: FloorPlacement = {
      ...placement(),
      roomOrigin: [FAR, { x: 0, y: 0 }, { x: 14, y: 2 }, { x: 0, y: 14 }]
    };
    const looped = placeLoops(four, place, graph, draws(0.67, 0, 0, 0, 0));

    expect(looped.loops.map((loop) => [loop.from, loop.to])).toEqual([[1, 2], [1, 3]]);
    expect(looped.graph.corridors.map((link) => link.from.door)).toEqual([1, 2]);
    expect(looped.placement.corridors).toHaveLength(2);
  });
});

describe('enterableDoors', () => {
  // Rooms A=0, B=1, C=2, D=3, E=4. Tree: A -> B -> D, A -> C -> E (door 0 of a non-A room leads to its parent).
  const tree: FloorGraph = {
    startRoom: 0,
    corridors: [
      { from: { room: 0, door: 0 }, to: { room: 1, door: 0 } },
      { from: { room: 0, door: 1 }, to: { room: 2, door: 0 } },
      { from: { room: 1, door: 1 }, to: { room: 3, door: 0 } },
      { from: { room: 2, door: 1 }, to: { room: 4, door: 0 } }
    ]
  };

  it('is only the entry door in a tree, and nothing for the start room', () => {
    expect([1, 2, 3, 4].map((r) => enterableDoors(tree, r))).toEqual([[0], [0], [0], [0]]);
    expect(enterableDoors(tree, 0)).toEqual([]);
  });

  it('adds the exits and loop doors that a loop makes reachable: loop D-E makes B, C, D and E two-doored', () => {
    const looped: FloorGraph = {
      ...tree,
      corridors: [...tree.corridors, { from: { room: 3, door: 1 }, to: { room: 4, door: 1 } }]
    };

    expect([1, 2, 3, 4].map((r) => enterableDoors(looped, r))).toEqual([[0, 1], [0, 1], [0, 1], [0, 1]]);
  });

  it('leaves out an exit whose room is only reachable through the room itself: loop B-C', () => {
    const looped: FloorGraph = {
      ...tree,
      corridors: [...tree.corridors, { from: { room: 1, door: 2 }, to: { room: 2, door: 2 } }]
    };

    expect([1, 2, 3, 4].map((r) => enterableDoors(looped, r))).toEqual([[0, 2], [0, 2], [0], [0]]);
  });
});
