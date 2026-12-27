import { describe, expect, it } from 'vitest';
import { inBounds } from './board';
import { boardArea, cameraScrollRange, centerScroll, roomFits } from './boardFit';
import { placementFitsApart, placeFloor, type PlacedRoom } from './floorLayout';
import { roomLevels } from './floorTree';
import { generateFloor, generateStage, roomAspectFor, roomParams, type Floor } from './generator';
import { mapShapes, mapView } from './mapOverlay';
import { ROOM_ASPECTS, aspectDimensions, type RoomAspect } from './roomAspect';
import { analyzeSolvability } from './solver';
import type { Stage, StageDoor } from './types';

// docs/spec/rooms-and-floors.md "部屋の縦横比" / "部屋の難しさ" (rect-rooms).
const BIG = 600_000;
const makeFloor = (stageNo: number, seed: number, extra: object = {}): Floor =>
  generateFloor(stageNo, { seed, maxGenerationMs: BIG, maxLoops: 0, ...extra });

const aspectOfDims = (side: number, width: number, height: number): RoomAspect => {
  const match = ROOM_ASPECTS.find((aspect) => {
    const dims = aspectDimensions(side, aspect);
    return dims.width === width && dims.height === height;
  });
  if (!match) {
    throw new Error(`${width}x${height} is no aspect of side ${side}`);
  }
  return match;
};

describe('rooms with an aspect (rect-rooms)', () => {
  it('makes room A square and every other room one of the five aspects; the same seed and stage give the same size and board', () => {
    const seen = new Set<RoomAspect>();
    let rectangles = 0;
    let comparedAspects = 0;
    for (const stageNo of [1, 5, 10]) {
      for (let seed = 1; seed <= 10; seed += 1) {
        const floor = makeFloor(stageNo, seed);
        const levels = roomLevels(floor.tree.parent);
        floor.rooms.forEach((room, index) => {
          const deep = levels[index] >= 2;
          const side = 7 + stageNo + (deep ? 1 : 0);
          if (index === 0) {
            expect([room.width, room.height]).toEqual([7 + stageNo, 7 + stageNo]);
            return;
          }
          const aspect = aspectOfDims(side, room.width, room.height);
          seen.add(aspect);
          if (room.width !== room.height) {
            rectangles += 1;
          }
          // A floor drawn again (a reroll) takes its aspects from the derived seed; the others match the seed's own draw.
          if (floor.rerolls === 0) {
            expect(aspect).toBe(roomAspectFor(seed, stageNo, index));
            comparedAspects += 1;
          }
        });

        const again = makeFloor(stageNo, seed);
        expect(again.rooms.map((room) => [room.width, room.height])).toEqual(
          floor.rooms.map((room) => [room.width, room.height])
        );
        expect(again.rooms.map((room) => room.cells.map((cell) => cell.hasBomb))).toEqual(
          floor.rooms.map((room) => room.cells.map((cell) => cell.hasBomb))
        );
      }
    }
    expect([...seen].sort()).toEqual([...ROOM_ASPECTS].sort());
    expect(rectangles).toBeGreaterThan(30);
    expect(comparedAspects).toBeGreaterThan(100);
    expect(roomAspectFor(1, 1, 0)).toBe('1:1');
    expect(roomAspectFor(1, 5, 0)).toBe('1:1');
  });

  it('keeps a rectangle room\'s area within one column of the formula value, with the formula\'s bombs and depth target', () => {
    let rectangles = 0;
    for (const stageNo of [1, 5, 10]) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const floor = makeFloor(stageNo, seed);
        const levels = roomLevels(floor.tree.parent);
        floor.rooms.forEach((room, index) => {
          if (index === 0 || room.width === room.height) {
            return;
          }
          rectangles += 1;
          const deep = levels[index] >= 2;
          const side = 7 + stageNo + (deep ? 1 : 0);
          const params = roomParams(stageNo, deep, aspectOfDims(side, room.width, room.height));

          expect(Math.abs(room.width * room.height - side * side)).toBeLessThanOrEqual(Math.max(room.width, room.height));
          expect(params.width).toBe(room.width);
          expect(params.height).toBe(room.height);
          // Stages 1-10 accept a room long before the 250-retry bomb penalty, so the boards follow the formulas.
          expect(room.generation.retries).toBeLessThan(250);
          expect(room.cells.filter((cell) => cell.hasBomb)).toHaveLength(params.bombCount);
          expect(room.generation.depthTarget).toBe(params.depthTarget);
        });
      }
    }
    expect(rectangles).toBeGreaterThan(10);
  });

  it('generates solvable rectangle rooms with the stairs and doors inside the board at B1F, B5F, B10F, B20F and B30F', () => {
    let rectangles = 0;
    for (const stageNo of [1, 5, 10, 20, 30]) {
      for (const seed of [1, 2, 3]) {
        const floor = makeFloor(stageNo, seed);
        const levels = roomLevels(floor.tree.parent);

        floor.rooms.forEach((room, index) => {
          expect(analyzeSolvability(room).solvable).toBe(true);
          expect(inBounds(room, room.start)).toBe(true);
          expect(inBounds(room, room.goal)).toBe(true);
          for (const door of room.doors ?? []) {
            expect(inBounds(room, door.cell)).toBe(true);
          }
          if (index === 0 || room.width !== room.height) {
            rectangles += 1;
          }
          if (index === 0) {
            // ▲ (the up-stairs) is on the interior.
            expect(room.start.x >= 1 && room.start.x < room.width - 1).toBe(true);
            expect(room.start.y >= 1 && room.start.y < room.height - 1).toBe(true);
          }
          if (levels[index] >= 2) {
            // A deep room's baseline side is one cell bigger (8 + stageNo, not 7 + stageNo).
            expect(aspectOfDims(8 + stageNo, room.width, room.height)).toBeDefined();
          }
        });
        const down = floor.rooms[floor.downRoom];
        expect(down.goalKind).toBe('down');
        // ▼ (the down-stairs) is on the interior.
        expect(down.goal.x >= 1 && down.goal.x < down.width - 1).toBe(true);
        expect(down.goal.y >= 1 && down.goal.y < down.height - 1).toBe(true);
      }
    }
    expect(rectangles).toBeGreaterThan(30);
  });

  it('forces one aspect on every room other than A with the ?aspect= option, leaving room A square', () => {
    for (const aspect of ['3:2', '2:3'] as const) {
      const floor = makeFloor(1, 3, { aspect });
      const levels = roomLevels(floor.tree.parent);

      expect([floor.rooms[0].width, floor.rooms[0].height]).toEqual([8, 8]);
      floor.rooms.slice(1).forEach((room, i) => {
        const side = 7 + 1 + (levels[i + 1] >= 2 ? 1 : 0);
        const dims = aspectDimensions(side, aspect);
        expect([room.width, room.height]).toEqual([dims.width, dims.height]);
        expect(room.width > room.height).toBe(aspect === '3:2');
      });
    }
  });

  it('a single room uses its aspect option, while room A stays square whatever aspect it is given', () => {
    const a = generateStage(1, { seed: 1, aspect: '3:2', maxGenerationMs: BIG });
    const b = generateStage(1, { seed: 1, role: 'B', heading: 'E', withDown: true, aspect: '3:2', maxGenerationMs: BIG });
    // No retries: the fallback of the floor below keeps the aspect too (stage 1 -> max(1, 0) = 1, side 8).
    const fallback = generateStage(1, { seed: 1, role: 'B', heading: 'E', withDown: true, aspect: '3:2', maxRetries: 0 });

    expect([a.width, a.height]).toEqual([8, 8]);
    expect([b.width, b.height]).toEqual([10, 7]);
    expect([fallback.width, fallback.height]).toEqual([10, 7]);
  });

  it('computes the floor placement, map and camera range from each room\'s own width and height', () => {
    // Hand worked: room A 9x7 at (0, 0) with door A1 (8, 2) E; a straight 6-cell corridor; room B 7x10, entry (0, 4) W.
    const rooms: PlacedRoom[] = [
      { width: 9, height: 7, doors: [{ cell: { x: 8, y: 2 }, side: 'E' }] },
      { width: 7, height: 10, doors: [{ cell: { x: 0, y: 4 }, side: 'W' }] }
    ];
    const graph = { startRoom: 0, corridors: [{ from: { room: 0, door: 0 }, to: { room: 1, door: 0 } }] };
    const shape = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0 }));
    const placement = placeFloor(rooms, graph, [shape]);

    // Corridor cells (9,2)..(14,2); room B's top-left = (14,2)+(1,0)-(0,4) = (15,-2); shifted down by 2.
    expect(placement.roomOrigin).toEqual([{ x: 0, y: 2 }, { x: 15, y: 0 }]);
    expect(placement.corridors[0]).toEqual(Array.from({ length: 6 }, (_, i) => ({ x: 9 + i, y: 4 })));
    expect([placement.cols, placement.rows]).toEqual([22, 10]);
    expect(placementFitsApart(placement, rooms, graph)).toBe(true);

    const room = (width: number, height: number, doors: StageDoor[], extra: Partial<Stage> = {}): Stage =>
      ({ width, height, doors, start: { x: 0, y: 0 }, goal: { x: 0, y: 0 }, ...extra }) as unknown as Stage;
    const stages = [
      room(9, 7, [{ cell: { x: 8, y: 2 }, side: 'E' }], { goalKind: 'door' }),
      room(7, 10, [{ cell: { x: 0, y: 4 }, side: 'W' }], { start: { x: 0, y: 4 }, goal: { x: 3, y: 5 }, goalKind: 'down' })
    ];
    // 390x844, band 52: area 358 x 768 at (16, 60); 22 x 10 floor -> cell 6, origin (129, 414).
    const view = mapView(22, 10, 390, 844, 52);
    expect([view.cell, view.originX, view.originY]).toEqual([6, 129, 414]);
    const shapes = mapShapes({
      roomOrigin: placement.roomOrigin,
      corridors: placement.corridors,
      rooms: stages,
      graph,
      entered: [true, true],
      walked: [true],
      current: 1,
      player: { x: 15, y: 4 },
      view
    });
    expect(shapes.rooms).toEqual([
      { x: 129, y: 426, width: 54, height: 42, current: false },
      { x: 219, y: 414, width: 42, height: 60, current: true }
    ]);
    // Door A1: room cell (8, 2) on the floor at (8, 4), its mark half a cell out towards E -> screen (183, 441).
    expect(shapes.doors[0]).toEqual({ x: 180, y: 438, size: 6 });

    // Camera: the rooms have different sizes; each one's centre scroll is computed from its own width and height.
    const area = boardArea(390, 844);
    expect([area.left, area.top, area.width, area.height]).toEqual([20, 80, 350, 644]);
    const cellSize = 30;
    expect(roomFits(9, 7, cellSize, area)).toBe(true);
    expect(roomFits(7, 10, cellSize, area)).toBe(true);
    expect(roomFits(12, 9, cellSize, area)).toBe(false);
    const originA = { x: 20, y: 80 + 2 * cellSize };
    const originB = { x: 20 + 15 * cellSize, y: 80 };
    const centerA = centerScroll(originA, 9, 7, cellSize, area);
    const centerB = centerScroll(originB, 7, 10, cellSize, area);
    expect(centerA).toEqual({ x: -40, y: -157 });
    expect(centerB).toEqual({ x: 380, y: -172 });
    const margins = { side: 20, top: 80, bottom: 40 };
    expect(cameraScrollRange(22, 10, cellSize, margins, { width: 390, height: 844 }, [centerA, centerB])).toEqual({
      minX: -40,
      maxX: 380,
      minY: -172,
      maxY: 0
    });
  });
});
