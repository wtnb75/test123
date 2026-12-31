import { CORRIDOR_LENGTH, MAX_CORRIDOR_EXTENSION } from './corridor';
import type { FloorGraph } from './floorGraph';
import { HEADING_VECTOR, HEADINGS, type FloorPlacement, type PlacedRoom } from './floorLayout';
import type { Rng } from './random';
import type { Heading, Position, StageDoor } from './types';

/** Most loops a floor gets (docs/spec/rooms-and-floors.md "パラメータ表"). */
export const LOOP_COUNT_MAX = 2;
/** A loop corridor is at least this many cells long (the cells of the path)... */
export const LOOP_MIN_LENGTH = 3;
/** ...and at most this many (the longest tree corridor: `CorridorLength` + `MaxCorridorExtension`). */
export const LOOP_MAX_LENGTH = CORRIDOR_LENGTH + MAX_CORRIDOR_EXTENSION;
/** A loop door is at least this far (Chebyshev) from every other door cell of its room. */
export const LOOP_DOOR_MIN_DISTANCE = 2;

/** The number of loops a floor tries to place from one draw: `floor(r * (max + 1))` (`max`: `LoopCountMax`). */
export const loopCountFromDraw = (r: number, max: number = LOOP_COUNT_MAX): number =>
  Math.min(max, Math.floor(r * (max + 1)));

/** One way a loop can run: its two doors (room coordinates) and the corridor's cells (floor coordinates, from door to door). */
export type LoopRoute = {
  fromDoor: StageDoor;
  toDoor: StageDoor;
  /** The heading out of the from door (the wall side it is in). */
  heading: Heading;
  /** The number of cells of `cells` (the corridor's length). */
  length: number;
  /** The corridor's cells on the floor grid, first (next to the from door) to last (next to the to door). */
  cells: Position[];
};

/** A pair of rooms a loop can join, and the routes it can take (reading order of the from door on the floor grid). */
export type LoopCandidate = {
  /** The room with the smaller index (the corridor's start) and the other room. */
  from: number;
  to: number;
  routes: LoopRoute[];
};

/** A loop that was placed: the corridor's cells and the two doors (each in its own room's coordinates). */
export type PlacedLoop = LoopRoute & {
  from: number;
  to: number;
};

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** A candidate door of a room for one room pair: its room cell, wall side and the padded-grid index just outside it. */
type DoorChoice = {
  cell: Position;
  side: Heading;
  /** The padded-grid index of the cell just outside the door on the floor grid. */
  index: number;
};

const chebyshev = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const rectsOf = (rooms: readonly PlacedRoom[], placement: FloorPlacement): Rect[] =>
  placement.roomOrigin.map((origin, i) => ({
    x0: origin.x,
    y0: origin.y,
    x1: origin.x + rooms[i].width - 1,
    y1: origin.y + rooms[i].height - 1
  }));

/**
 * The walls of `a` that face the other room `b` (docs/spec/rooms-and-floors.md "輪"): on each axis where the two
 * rectangles are apart, the wall of `a` towards `b` (E/W and / or S/N); both axes when the rooms lie diagonally.
 */
const facingWalls = (a: Rect, b: Rect): Heading[] => {
  const walls: Heading[] = [];
  if (a.x1 < b.x0) {
    walls.push('E');
  } else if (b.x1 < a.x0) {
    walls.push('W');
  }
  if (a.y1 < b.y0) {
    walls.push('S');
  } else if (b.y1 < a.y0) {
    walls.push('N');
  }
  return walls;
};

type PlanRoom = PlacedRoom;

/** The door cells of `room` on `walls` at least `LOOP_DOOR_MIN_DISTANCE` from its other doors, in floor reading order. */
const doorChoices = (
  room: PlanRoom,
  rect: Rect,
  walls: readonly Heading[],
  cols: number,
  rows: number,
  pad: number
): DoorChoice[] => {
  const found: (DoorChoice & { floor: Position })[] = [];
  const consider = (floor: Position, side: Heading): void => {
    const cell = { x: floor.x - rect.x0, y: floor.y - rect.y0 };
    if (!room.doors.every((door) => chebyshev(door.cell, cell) >= LOOP_DOOR_MIN_DISTANCE)) {
      return;
    }
    const d = HEADING_VECTOR[side];
    const outside = { x: floor.x + d.x, y: floor.y + d.y };
    // A path stays inside the floor's bounding rectangle, so a door whose outside cell is outside it is no candidate.
    if (outside.x < 0 || outside.y < 0 || outside.x >= cols || outside.y >= rows) {
      return;
    }
    found.push({ cell, side, floor, index: (outside.y + 1) * pad + (outside.x + 1) });
  };
  for (const side of walls) {
    if (side === 'E' || side === 'W') {
      const x = side === 'E' ? rect.x1 : rect.x0;
      for (let y = rect.y0; y <= rect.y1; y += 1) {
        consider({ x, y }, side);
      }
    } else {
      const y = side === 'S' ? rect.y1 : rect.y0;
      for (let x = rect.x0; x <= rect.x1; x += 1) {
        consider({ x, y }, side);
      }
    }
  }
  found.sort((a, b) => a.floor.y - b.floor.y || a.floor.x - b.floor.x || HEADINGS.indexOf(a.side) - HEADINGS.indexOf(b.side));
  return found.map(({ cell, side, index }) => ({ cell, side, index }));
};

/** The grid of the padded floor and the scratch arrays one `loopCandidates` / `placeLoops` step searches on. */
type LoopSearch = {
  cols: number;
  rows: number;
  /** Padded grid width (`cols + 2`, one blocked border cell on each side). */
  pad: number;
  /** Blocked for every pair: border, room interiors, and the cells on and next to existing corridors. */
  base: Uint8Array;
  /** Bit per room whose rectangle expanded by 1 (Chebyshev) covers the cell; the two joined rooms' bits are allowed. */
  near: Uint32Array;
  visit: Int32Array;
  dist: Int16Array;
  prev: Int32Array;
  queue: Int32Array;
  stamp: number;
  rooms: readonly PlanRoom[];
  rects: Rect[];
  graph: FloorGraph;
  linked: Set<string>;
};

const pairKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

const linkedPairs = (graph: FloorGraph): Set<string> => {
  const linked = new Set<string>();
  for (const link of graph.corridors) {
    linked.add(pairKey(link.from.room, link.to.room));
  }
  return linked;
};

/** Builds the padded floor grid and scratch arrays for the current rooms, placement and graph. */
const buildSearch = (rooms: readonly PlanRoom[], placement: FloorPlacement, graph: FloorGraph): LoopSearch => {
  const pad = placement.cols + 2;
  const height = placement.rows + 2;
  const base = new Uint8Array(pad * height);
  base.fill(1, 0, pad);
  base.fill(1, (height - 1) * pad, height * pad);
  for (let y = 1; y <= placement.rows; y += 1) {
    base[y * pad] = 1;
    base[y * pad + pad - 1] = 1;
  }
  const rects = rectsOf(rooms, placement);
  rects.forEach((r) => {
    for (let y = r.y0; y <= r.y1; y += 1) {
      base.fill(1, (y + 1) * pad + (r.x0 + 1), (y + 1) * pad + (r.x1 + 2));
    }
  });
  const block = (cell: Position): void => {
    if (cell.x < 0 || cell.y < 0 || cell.x >= placement.cols || cell.y >= placement.rows) {
      return;
    }
    base[(cell.y + 1) * pad + (cell.x + 1)] = 1;
  };
  for (const corridor of placement.corridors) {
    for (const cell of corridor) {
      block(cell);
      for (const side of HEADINGS) {
        const d = HEADING_VECTOR[side];
        block({ x: cell.x + d.x, y: cell.y + d.y });
      }
    }
  }
  const near = new Uint32Array(pad * height);
  rects.forEach((r, room) => {
    const bit = 1 << room;
    const x0 = Math.max(0, r.x0 - 1);
    const x1 = Math.min(placement.cols - 1, r.x1 + 1);
    const y0 = Math.max(0, r.y0 - 1);
    const y1 = Math.min(placement.rows - 1, r.y1 + 1);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        near[(y + 1) * pad + (x + 1)] |= bit;
      }
    }
  });
  const size = pad * height;
  return {
    cols: placement.cols,
    rows: placement.rows,
    pad,
    base,
    near,
    visit: new Int32Array(size),
    dist: new Int16Array(size),
    prev: new Int32Array(size),
    queue: new Int32Array(size),
    stamp: 0,
    rooms,
    rects,
    graph,
    linked: linkedPairs(graph)
  };
};

/** True when the two rooms are far enough apart that no path of `LOOP_MAX_LENGTH` cells can join them. */
const tooFarApart = (a: Rect, b: Rect): boolean => {
  const dx = a.x1 < b.x0 ? b.x0 - a.x1 : b.x1 < a.x0 ? a.x0 - b.x1 : 0;
  const dy = a.y1 < b.y0 ? b.y0 - a.y1 : b.y1 < a.y0 ? a.y0 - b.y1 : 0;
  return dx + dy > LOOP_MAX_LENGTH + 1;
};

/**
 * The routes of the pair (`from`, `to`) (docs/spec/rooms-and-floors.md "輪"). With `firstOnly` the search stops at the
 * first from-door that has a route (enough to know the pair is a candidate); otherwise every route in reading order
 * of the from door is returned.
 */
const routesOfPair = (search: LoopSearch, from: number, to: number, firstOnly: boolean): LoopRoute[] => {
  const a = search.rects[from];
  const b = search.rects[to];
  if (tooFarApart(a, b)) {
    return [];
  }
  const starts = doorChoices(search.rooms[from], a, facingWalls(a, b), search.cols, search.rows, search.pad);
  const ends = doorChoices(search.rooms[to], b, facingWalls(b, a), search.cols, search.rows, search.pad);
  if (starts.length === 0 || ends.length === 0) {
    return [];
  }
  const allowedBits = ~((1 << from) | (1 << to));
  const usable = (index: number): boolean => search.base[index] === 0 && (search.near[index] & allowedBits) === 0;
  const { pad, visit, dist, prev, queue } = search;
  const routes: LoopRoute[] = [];

  for (const start of starts) {
    if (!usable(start.index)) {
      continue;
    }
    search.stamp += 1;
    const stamp = search.stamp;
    let head = 0;
    let tail = 0;
    visit[start.index] = stamp;
    dist[start.index] = 0;
    prev[start.index] = -1;
    queue[tail] = start.index;
    tail += 1;
    while (head < tail) {
      const at = queue[head];
      head += 1;
      const d = dist[at];
      if (d >= LOOP_MAX_LENGTH - 1) {
        continue;
      }
      for (const side of HEADINGS) {
        const offset = side === 'E' ? 1 : side === 'S' ? pad : side === 'W' ? -1 : -pad;
        const next = at + offset;
        if (visit[next] === stamp || !usable(next)) {
          continue;
        }
        visit[next] = stamp;
        dist[next] = d + 1;
        prev[next] = at;
        queue[tail] = next;
        tail += 1;
      }
    }
    // Ends are in floor reading order; the first of the shortest usable length wins.
    let best: DoorChoice | undefined;
    let bestLength = LOOP_MAX_LENGTH + 1;
    for (const end of ends) {
      if (visit[end.index] !== stamp) {
        continue;
      }
      const length = dist[end.index] + 1;
      if (length < LOOP_MIN_LENGTH || length > LOOP_MAX_LENGTH || length >= bestLength) {
        continue;
      }
      best = end;
      bestLength = length;
    }
    if (!best) {
      continue;
    }
    const cells: Position[] = [];
    for (let at = best.index; at !== -1; at = prev[at]) {
      cells.push({ x: (at % pad) - 1, y: Math.floor(at / pad) - 1 });
    }
    cells.reverse();
    routes.push({
      fromDoor: { cell: start.cell, side: start.side },
      toDoor: { cell: best.cell, side: best.side },
      heading: start.side,
      length: cells.length,
      cells
    });
    if (firstOnly) {
      return routes;
    }
  }
  return routes;
};

/** The pairs that can take a loop route, in (from, to) index order. */
const candidatePairs = (search: LoopSearch): { from: number; to: number }[] => {
  const pairs: { from: number; to: number }[] = [];
  for (let from = 1; from < search.rooms.length; from += 1) {
    for (let to = from + 1; to < search.rooms.length; to += 1) {
      if (search.linked.has(pairKey(from, to))) {
        continue;
      }
      if (routesOfPair(search, from, to, true).length > 0) {
        pairs.push({ from, to });
      }
    }
  }
  return pairs;
};

const pick = <T>(items: readonly T[], r: number): T =>
  items[Math.min(items.length - 1, Math.floor(r * items.length))];

/**
 * The pairs of rooms a loop can join (docs/spec/rooms-and-floors.md "輪"): neither is room 0 (the start room), they
 * are not joined yet, and a path of `LOOP_MIN_LENGTH`..`LOOP_MAX_LENGTH` cells joins a facing wall of one to a
 * facing wall of the other while keeping the placement apart. Pairs come in (from, to) index order; each pair's
 * routes come in reading order of the from door.
 */
export const loopCandidates = (
  rooms: readonly PlacedRoom[],
  placement: FloorPlacement,
  graph: FloorGraph
): LoopCandidate[] => {
  const search = buildSearch(rooms, placement, graph);
  const result: LoopCandidate[] = [];
  for (let from = 1; from < rooms.length; from += 1) {
    for (let to = from + 1; to < rooms.length; to += 1) {
      if (search.linked.has(pairKey(from, to))) {
        continue;
      }
      const routes = routesOfPair(search, from, to, false);
      if (routes.length > 0) {
        result.push({ from, to, routes });
      }
    }
  }
  return result;
};

/**
 * The loop a candidate list and two draws give: the pair `floor(r1 * pairs)`, then its route `floor(r2 * routes)`
 * (docs/spec/rooms-and-floors.md "輪"). The rooms and placement are kept in the signature for callers.
 */
export const chooseLoop = (
  _rooms: readonly PlacedRoom[],
  _placement: FloorPlacement,
  candidates: readonly LoopCandidate[],
  r1: number,
  r2: number
): PlacedLoop => {
  const pair = pick(candidates, r1);
  const route = pick(pair.routes, r2);
  return { from: pair.from, to: pair.to, ...route };
};

/** What `placeLoops` makes of a floor's tree layout: the loops and the placement, rooms and graph with them added. */
export type LoopedFloor = {
  loops: PlacedLoop[];
  placement: FloorPlacement;
  rooms: PlacedRoom[];
  graph: FloorGraph;
};

/**
 * Places the floor's loops (docs/spec/rooms-and-floors.md "ルール" step 9): one draw gives how many are tried
 * (`LOOP_COUNT_MAX` at most); each takes two more draws (the pair, then its route) from `rng`; with no candidate
 * left the rest are dropped. Each loop adds one door at the end of both rooms' door lists and one corridor at the
 * end of the graph and of the placement (the floor's bounding rectangle does not change: a loop path stays inside it).
 */
export const placeLoops = (
  rooms: readonly PlacedRoom[],
  placement: FloorPlacement,
  graph: FloorGraph,
  rng: Rng,
  maxLoops: number = LOOP_COUNT_MAX
): LoopedFloor => {
  let placedRooms = rooms.map((room) => ({ ...room, doors: [...room.doors] }));
  let nextPlacement = placement;
  let nextGraph = graph;
  const loops: PlacedLoop[] = [];
  const count = loopCountFromDraw(rng(), maxLoops);
  for (let n = 0; n < count; n += 1) {
    const search = buildSearch(placedRooms, nextPlacement, nextGraph);
    const pairs = candidatePairs(search);
    if (pairs.length === 0) {
      break;
    }
    const pair = pick(pairs, rng());
    const routes = routesOfPair(search, pair.from, pair.to, false);
    const route = pick(routes, rng());
    const loop: PlacedLoop = { from: pair.from, to: pair.to, ...route };
    nextGraph = {
      startRoom: nextGraph.startRoom,
      corridors: [
        ...nextGraph.corridors,
        {
          from: { room: loop.from, door: placedRooms[loop.from].doors.length },
          to: { room: loop.to, door: placedRooms[loop.to].doors.length }
        }
      ]
    };
    placedRooms = placedRooms.map((room, i) => {
      if (i === loop.from) {
        return { ...room, doors: [...room.doors, loop.fromDoor] };
      }
      return i === loop.to ? { ...room, doors: [...room.doors, loop.toDoor] } : room;
    });
    nextPlacement = { ...nextPlacement, corridors: [...nextPlacement.corridors, loop.cells] };
    loops.push(loop);
  }
  return { loops, placement: nextPlacement, rooms: placedRooms, graph: nextGraph };
};

/**
 * The doors of `room` the player may come into it through first (docs/spec/rooms-and-floors.md "入口になりうる扉"):
 * those whose corridor leads to a room that is reachable from the start room without passing through `room`.
 * Door indices, ascending. The start room has none (the player begins in it).
 */
export const enterableDoors = (graph: FloorGraph, room: number): number[] => {
  if (room === graph.startRoom) {
    return [];
  }
  const reached = new Set<number>([graph.startRoom]);
  const queue = [graph.startRoom];
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head];
    for (const link of graph.corridors) {
      for (const [near, far] of [[link.from, link.to], [link.to, link.from]] as const) {
        if (near.room === at && far.room !== room && !reached.has(far.room)) {
          reached.add(far.room);
          queue.push(far.room);
        }
      }
    }
  }
  const doors = new Set<number>();
  for (const link of graph.corridors) {
    for (const [near, far] of [[link.from, link.to], [link.to, link.from]] as const) {
      if (near.room === room && reached.has(far.room)) {
        doors.add(near.door);
      }
    }
  }
  return [...doors].sort((a, b) => a - b);
};
