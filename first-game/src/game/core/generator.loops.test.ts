import { describe, expect, it } from 'vitest';
import { indexOf, neighbors8 } from './board';
import { HEADING_VECTOR, placementFitsApart } from './floorLayout';
import { corridorFrom } from './floorGraph';
import { LOOP_COUNT_MAX, LOOP_DOOR_MIN_DISTANCE, LOOP_MAX_LENGTH, LOOP_MIN_LENGTH, enterableDoors } from './floorLoops';
import { generateFloor, type Floor } from './generator';
import { analyzeSolvability } from './solver';
import type { Position, Stage } from './types';

// docs/spec/rooms-and-floors.md "輪": loops, the rooms they make again, and what they must not move.
const makeFloor = (stageNo: number, seed: number, maxLoops?: number): Floor =>
  generateFloor(stageNo, { seed, maxGenerationMs: 600_000, ...(maxLoops === undefined ? {} : { maxLoops }) });

const STAGES = [1, 5, 10];
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
const floors = STAGES.flatMap((stageNo) =>
  SEEDS.map((seed) => ({ stageNo, seed, floor: makeFloor(stageNo, seed), plain: makeFloor(stageNo, seed, 0) }))
);
const withLoops = floors.filter(({ floor }) => floor.loops.length > 0);

const bombsOf = (room: Stage): number[] => room.cells.flatMap((cell, i) => (cell.hasBomb ? [i] : []));
const cheb = (a: Position, b: Position) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const touchesWall = (room: Stage, p: Position, side: string) =>
  (side === 'E' && p.x === room.width - 1) ||
  (side === 'W' && p.x === 0) ||
  (side === 'S' && p.y === room.height - 1) ||
  (side === 'N' && p.y === 0);

/** The index of the room whose rectangle holds `cell` on the floor grid, or -1 when none does. */
const roomAtCell = (floor: Floor, cell: Position): number =>
  floor.rooms.findIndex((room, index) => {
    const origin = floor.layout.roomOrigin[index];
    return cell.x >= origin.x && cell.x < origin.x + room.width && cell.y >= origin.y && cell.y < origin.y + room.height;
  });

describe('generateFloor with loops', () => {
  it('produces loops: some floors have none, some one, some two (never more than LoopCountMax)', () => {
    const counts = floors.map(({ floor }) => floor.loops.length);

    expect(counts.filter((n) => n === 0).length).toBeGreaterThan(5);
    expect(counts.filter((n) => n === 1).length).toBeGreaterThan(5);
    expect(counts.filter((n) => n === 2).length).toBeGreaterThan(0);
    expect(Math.max(...counts)).toBeLessThanOrEqual(LOOP_COUNT_MAX);
  });

  it('adds one corridor per loop after the tree\'s, in the layout and in the graph, with both doors at the end of the lists', () => {
    for (const { floor, plain } of withLoops) {
      const treeEdges = floor.tree.parent.length - 1;

      expect(floor.layout.corridors).toHaveLength(treeEdges + floor.loops.length);
      expect(floor.graph.corridors).toHaveLength(treeEdges + floor.loops.length);
      expect(floor.layout.corridors.slice(0, treeEdges)).toEqual(plain.layout.corridors);
      floor.loops.forEach((loop, n) => {
        const link = floor.graph.corridors[treeEdges + n];

        expect(link.from.room).toBe(loop.from);
        expect(link.to.room).toBe(loop.to);
        expect(floor.rooms[loop.from].doors![link.from.door]).toEqual(loop.fromDoor);
        expect(floor.rooms[loop.to].doors![link.to.door]).toEqual(loop.toDoor);
        expect(floor.layout.corridors[treeEdges + n]).toEqual(loop.cells);
      });
    }
  });

  it('lays each loop as a 1-cell-wide path of 3..26 cells from a facing wall to the other room\'s facing wall, inside the floor', () => {
    let bent = 0;
    for (const { floor } of withLoops) {
      for (const loop of floor.loops) {
        const fromOrigin = floor.layout.roomOrigin[loop.from];
        const toOrigin = floor.layout.roomOrigin[loop.to];
        const fromCell = { x: fromOrigin.x + loop.fromDoor.cell.x, y: fromOrigin.y + loop.fromDoor.cell.y };
        const toCell = { x: toOrigin.x + loop.toDoor.cell.x, y: toOrigin.y + loop.toDoor.cell.y };
        const out = HEADING_VECTOR[loop.fromDoor.side];
        const back = HEADING_VECTOR[loop.toDoor.side];

        expect(loop.cells.length).toBe(loop.length);
        expect(loop.length).toBeGreaterThanOrEqual(LOOP_MIN_LENGTH);
        expect(loop.length).toBeLessThanOrEqual(LOOP_MAX_LENGTH);
        expect(loop.heading).toBe(loop.fromDoor.side);
        expect(loop.cells[0]).toEqual({ x: fromCell.x + out.x, y: fromCell.y + out.y });
        const last = loop.cells[loop.cells.length - 1];
        expect(last).toEqual({ x: toCell.x + back.x, y: toCell.y + back.y });
        expect(touchesWall(floor.rooms[loop.from], loop.fromDoor.cell, loop.fromDoor.side)).toBe(true);
        expect(touchesWall(floor.rooms[loop.to], loop.toDoor.cell, loop.toDoor.side)).toBe(true);
        // Doors are on the walls facing the other room (both separated axes when the rooms lie diagonally).
        const fromWalls: string[] = [];
        const toWalls: string[] = [];
        if (fromCell.x < toCell.x) { fromWalls.push('E'); toWalls.push('W'); }
        if (toCell.x < fromCell.x) { fromWalls.push('W'); toWalls.push('E'); }
        if (fromCell.y < toCell.y) { fromWalls.push('S'); toWalls.push('N'); }
        if (toCell.y < fromCell.y) { fromWalls.push('N'); toWalls.push('S'); }
        expect(fromWalls.length).toBeGreaterThan(0);
        expect(fromWalls).toContain(loop.fromDoor.side);
        expect(toWalls).toContain(loop.toDoor.side);
        // A simple path: consecutive cells touch by a side, other cells do not touch by a side.
        loop.cells.forEach((cell, i) => {
          expect(cell.x).toBeGreaterThanOrEqual(0);
          expect(cell.x).toBeLessThan(floor.layout.cols);
          expect(cell.y).toBeGreaterThanOrEqual(0);
          expect(cell.y).toBeLessThan(floor.layout.rows);
          expect(roomAtCell(floor, cell)).toBe(-1);
          loop.cells.forEach((other, j) => {
            if (j === i + 1) {
              expect(Math.abs(cell.x - other.x) + Math.abs(cell.y - other.y)).toBe(1);
            } else if (j > i + 1) {
              expect(Math.abs(cell.x - other.x) + Math.abs(cell.y - other.y)).toBeGreaterThan(1);
            }
          });
        });
        const steps = new Set<string>();
        loop.cells.slice(1).forEach((cell, i) => {
          steps.add(`${cell.x - loop.cells[i].x},${cell.y - loop.cells[i].y}`);
        });
        if (steps.size > 1) {
          bent += 1;
        }
      }
    }
    // A loop corridor can bend (and in these seeds some do).
    expect(bent).toBeGreaterThan(0);
  });

  it('keeps every room and corridor (loops included) apart', () => {
    for (const { floor } of floors) {
      expect(
        placementFitsApart(floor.layout, floor.rooms.map((r) => ({ width: r.width, height: r.height })), floor.graph)
      ).toBe(true);
    }
  });

  it('never joins room A, a parent and its child, or the same pair twice, and keeps a loop door 2 from earlier doors', () => {
    expect(LOOP_DOOR_MIN_DISTANCE).toBe(2);
    for (const { floor } of withLoops) {
      const pairs = new Set<string>();
      for (const loop of floor.loops) {
        expect(loop.from).toBeGreaterThan(0);
        expect(loop.to).toBeGreaterThan(loop.from);
        expect(floor.tree.parent[loop.to]).not.toBe(loop.from);
        expect(floor.tree.parent[loop.from]).not.toBe(loop.to);
        pairs.add(`${loop.from}-${loop.to}`);
      }
      expect(pairs.size).toBe(floor.loops.length);
      expect(floor.rooms[0].doors).toHaveLength(2);
      for (const room of floor.rooms) {
        const doors = room.doors!;
        doors.forEach((a, i) => {
          doors.slice(i + 1).forEach((b) => {
            expect(cheb(a.cell, b.cell)).toBeGreaterThanOrEqual(1);
          });
        });
      }
      floor.loops.forEach((_, n) => {
        const link = floor.graph.corridors[floor.tree.parent.length - 1 + n];
        for (const end of [link.from, link.to]) {
          const doors = floor.rooms[end.room].doors!;
          doors.forEach((other, i) => {
            // A loop door added later may sit nearer to an earlier loop door only if it was placed before it: the
            // rule holds against every door that was already there when it was placed (a lower index).
            if (i < end.door) {
              expect(cheb(other.cell, doors[end.door].cell)).toBeGreaterThanOrEqual(LOOP_DOOR_MIN_DISTANCE);
            }
          });
        }
      });
    }
  });

  it('keeps every door cell of every room, and its neighbours, free of bombs (loop doors included)', () => {
    for (const { floor } of floors) {
      for (const room of floor.rooms) {
        for (const door of room.doors!) {
          expect(room.cells[indexOf(room, door.cell)].hasBomb).toBe(false);
          for (const n of neighbors8(room, door.cell)) {
            expect(room.cells[indexOf(room, n)].hasBomb).toBe(false);
          }
        }
      }
    }
  });

  it('makes every room solvable from each door the player may enter it through', () => {
    let checked = 0;
    for (const { floor } of withLoops) {
      floor.rooms.forEach((room, index) => {
        for (const door of enterableDoors(floor.graph, index)) {
          expect(analyzeSolvability({ ...room, start: room.doors![door].cell }).solvable).toBe(true);
          checked += door === 0 ? 0 : 1;
        }
      });
    }
    // Doors other than the entry were checked (the guard against a run that proves nothing).
    expect(checked).toBeGreaterThan(20);
  });

  it('makes 4-room and 8-room floors (B1 and B25) connected, with ▼ in one leaf, solvable from every enterable door (loops included)', () => {
    let loopedEight = 0;
    let otherDoors = 0;
    for (const [stageNo, roomCount] of [[1, 4], [25, 8]] as const) {
      for (const seed of [1, 2]) {
        const floor = makeFloor(stageNo, seed);

        expect(floor.rooms).toHaveLength(roomCount);
        expect(floor.graph.corridors).toHaveLength(roomCount - 1 + floor.loops.length);
        const reach = new Set<number>([floor.graph.startRoom]);
        let grew = true;
        while (grew) {
          grew = false;
          for (const corridor of floor.graph.corridors) {
            const ends = [corridor.from.room, corridor.to.room];
            if (ends.some((room) => reach.has(room)) && ends.some((room) => !reach.has(room))) {
              ends.forEach((room) => reach.add(room));
              grew = true;
            }
          }
        }
        expect(reach.size).toBe(roomCount);
        expect(floor.tree.children[floor.downRoom]).toEqual([]);
        expect(floor.rooms.filter((room) => room.goalKind === 'down')).toHaveLength(1);
        expect(floor.rooms[floor.downRoom].goalKind).toBe('down');
        floor.rooms.forEach((room, index) => {
          for (const door of enterableDoors(floor.graph, index)) {
            expect(analyzeSolvability({ ...room, start: room.doors![door].cell }).solvable).toBe(true);
            if (door > 0) {
              otherDoors += 1;
            }
          }
        });
        if (stageNo === 25 && floor.loops.length > 0) {
          loopedEight += 1;
        }
      }
    }
    // A loop door and an exit door were tried (the guard against a run that proves nothing).
    expect(otherDoors).toBeGreaterThan(0);
    expect(loopedEight).toBeGreaterThan(0);
  });

  it('leaves the tree, the tree corridors and room A as they are without loops (a loop adds, it does not move)', () => {
    for (const { floor, plain } of floors) {
      expect(floor.tree).toEqual(plain.tree);
      expect(floor.extensions).toEqual(plain.extensions);
      expect(floor.layout.roomOrigin).toEqual(plain.layout.roomOrigin);
      expect(floor.rooms[0].doors).toEqual(plain.rooms[0].doors);
      expect(bombsOf(floor.rooms[0])).toEqual(bombsOf(plain.rooms[0]));
      expect(floor.rooms[0].cells.map((c) => c.revealed)).toEqual(plain.rooms[0].cells.map((c) => c.revealed));
    }
  });

  it('keeps start, doors and down-stairs of every room; only the bombs of a room with a loop door or two ways in change', () => {
    let unchanged = 0;
    let remade = 0;
    for (const { floor, plain } of withLoops) {
      floor.rooms.forEach((room, index) => {
        const was = plain.rooms[index];

        expect(room.start).toEqual(was.start);
        expect(room.goal).toEqual(was.goal);
        expect(room.doors!.slice(0, was.doors!.length)).toEqual(was.doors);
        const remadeRoom = index > 0 && (room.doors!.length > was.doors!.length || enterableDoors(floor.graph, index).length >= 2);
        if (remadeRoom) {
          remade += 1;
        } else {
          expect(bombsOf(room)).toEqual(bombsOf(was));
          unchanged += 1;
        }
      });
    }
    expect(remade).toBeGreaterThan(10);
    expect(unchanged).toBeGreaterThan(10);
  });

  it('makes a remade room different from the plain one in at least some floors (the loop door\'s zone is bomb-free)', () => {
    const differs = withLoops.some(({ floor, plain }) =>
      floor.rooms.some((room, index) => index > 0 && bombsOf(room).join() !== bombsOf(plain.rooms[index]).join())
    );

    expect(differs).toBe(true);
  });

  it('never puts a door cell on the down-stairs (the stairs are an inside cell, a door cell touches the wall)', () => {
    for (const { floor } of floors) {
      const down = floor.rooms[floor.downRoom];

      for (const door of down.doors!) {
        expect(door.cell).not.toEqual(down.goal);
      }
    }
  });

  it('leaves every room other than A closed, with the player on its entry cell', () => {
    for (const { floor } of floors) {
      // Room A opens from its up-stairs as always.
      expect(floor.rooms[0].cells.some((cell) => cell.revealed)).toBe(true);
      for (const room of floor.rooms.slice(1)) {
        expect(room.cells.some((cell) => cell.revealed || cell.flagged)).toBe(false);
        expect(room.player).toEqual(room.start);
      }
    }
  });

  it('is reproducible: the same seed and stage give the same tree, loops, doors, bombs and layout', () => {
    const { stageNo, seed, floor: first } = withLoops[0];
    const again = makeFloor(stageNo, seed);

    expect(first.loops.length).toBeGreaterThan(0);
    expect(again.tree).toEqual(first.tree);
    expect(again.extensions).toEqual(first.extensions);
    expect(again.graph).toEqual(first.graph);
    expect(again.loops).toEqual(first.loops);
    expect(again.rooms.map(bombsOf)).toEqual(first.rooms.map(bombsOf));
    expect(again.layout).toEqual(first.layout);
  });

  it('walks a loop back: from the far room\'s loop door the corridor runs last cell to first and ends at the near door', () => {
    for (const { floor } of withLoops) {
      floor.loops.forEach((loop, n) => {
        const at = floor.tree.parent.length - 1 + n;
        const link = floor.graph.corridors[at];

        expect(corridorFrom(floor.graph, link.from)).toEqual({ corridor: at, forward: true, to: link.to });
        expect(corridorFrom(floor.graph, link.to)).toEqual({ corridor: at, forward: false, to: link.from });
        expect(loop.to).toBe(link.to.room);
      });
    }
  });
});
