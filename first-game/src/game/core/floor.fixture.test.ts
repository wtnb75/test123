/// <reference types="node" />
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import floors from './__fixtures__/floors.json';
import beforeRoomCount from './__fixtures__/floors.before-room-count.json';
import beforeDownRoom from './__fixtures__/floors.before-down-room.json';
import threeRooms from './__fixtures__/floors.three-rooms.json';
import { enterableDoors } from './floorLoops';
import { buildFloorTree, roomCountFor, roomLevels } from './floorTree';
import { floorHeadings, generateFloor, type Floor } from './generator';
import { createRng } from './random';
import { ROOM_ASPECTS, aspectDimensions } from './roomAspect';
import type { Position } from './types';

/**
 * Regression for docs/spec/rooms-and-floors.md "旧実装との一致": `__fixtures__/floors.json` records the floors of the
 * room tree with loops (seeds 1-50 at stages 1, 5, 10 and 20; `seed` is the floor's seed value); the same seed and
 * stage must give the same floor. `floors.before-down-room.json` is the record of the floors before the down-stairs
 * room became bigger: the tree (when the floor was not drawn again) and room A are the same, and so are the square
 * rooms A, B and C (rooms B and C now pick an aspect ratio, so an old board is only comparable when it is 1:1).
 * `floors.three-rooms.json` is the record of the three-room floors before that: room A of a floor whose room A was
 * not made again is the same room. `floors.json` was recorded again for the rectangle rooms (`rect-rooms`) and for
 * the room count by floor (`room-count`: 4, 5, 6 and 7 rooms at stages 1, 5, 10 and 20), and again for the deep room
 * density multiplier (`density-bump`). `floors.before-room-count.json` is the record of the five-room floors at stage 5
 * before the room count by floor: every item of those floors but the deep rooms' boards is the same. The older records
 * (five rooms) keep their tree and their square rooms only where the room count is the same (stage 5); room A does not
 * depend on the room count. Write `floors.json` again only for an intended change of behavior (`WRITE_FIXTURE=1`,
 * from the implementation that is to be the reference).
 */
const NO_TIME_LIMIT = 10 * 60 * 1000;

type RoomRecord = {
  width: number;
  height: number;
  start: Position;
  goal: Position;
  goalKind?: string;
  startKind?: string;
  doors?: { cell: Position; side: string }[];
  bombs: number[];
};

type FloorRecord = {
  seed: number;
  stageNo: number;
  parent: number[];
  exitHeadings: string[][];
  downRoom: number;
  extensions: number[];
  roomOrigin: Position[];
  corridors: Position[][];
  cols: number;
  rows: number;
  rooms: RoomRecord[];
};

type LoopFloorRecord = FloorRecord & {
  loops: { from: number; to: number; heading: string; length: number }[];
  /** How many times the whole floor was drawn again (0: the first draw of the tree was used). */
  rerolls: number;
  /** The door indices of each room the player may come into it through first. */
  enterable: number[][];
};

const roomRecord = (room: Floor['rooms'][number]): RoomRecord => ({
  width: room.width,
  height: room.height,
  start: { ...room.start },
  goal: { ...room.goal },
  startKind: room.startKind,
  goalKind: room.goalKind,
  doors: room.doors?.map((d) => ({ cell: { ...d.cell }, side: d.side })),
  bombs: room.cells.flatMap((cell, index) => (cell.hasBomb ? [index] : []))
});

const record = (seed: number, stageNo: number, floor: Floor): LoopFloorRecord => ({
  seed,
  stageNo,
  parent: floor.tree.parent,
  exitHeadings: floor.tree.exitHeadings,
  downRoom: floor.downRoom,
  extensions: floor.extensions,
  roomOrigin: floor.layout.roomOrigin.map((p) => ({ ...p })),
  corridors: floor.layout.corridors.map((c) => c.map((p) => ({ ...p }))),
  cols: floor.layout.cols,
  rows: floor.layout.rows,
  rooms: floor.rooms.map(roomRecord),
  loops: floor.loops.map(({ from, to, heading, length }) => ({ from, to, heading, length })),
  rerolls: floor.rerolls,
  enterable: floor.rooms.map((_, room) => enterableDoors(floor.graph, room))
});

const recorded = floors as LoopFloorRecord[];
const make = (stageNo: number, seed: number): Floor => generateFloor(stageNo, { seed, maxGenerationMs: NO_TIME_LIMIT });

describe('floor fixture (the rooms, corridors and loops of a seed and stage do not change)', () => {
  it('has the floors of seeds 1-50 at stages 1, 5, 10 and 20, 4-7 rooms by stage, a corridor per tree edge and per loop', () => {
    expect(recorded).toHaveLength(200);
    expect(new Set(recorded.map((floor) => floor.stageNo))).toEqual(new Set([1, 5, 10, 20]));
    expect(
      recorded.every(
        (floor) =>
          floor.rooms.length === roomCountFor(floor.stageNo) &&
          floor.corridors.length === floor.rooms.length - 1 + floor.loops.length
      )
    ).toBe(true);
    expect([...new Set(recorded.map((floor) => `${floor.stageNo}:${floor.rooms.length}`))].sort()).toEqual([
      '10:6',
      '1:4',
      '20:7',
      '5:5'
    ]);
  });

  // Only with WRITE_FIXTURE=1 (an intended change of behavior): records floors.json again; the comparison is skipped then.
  it.skipIf(!process.env.WRITE_FIXTURE)('writes the recorded floors again', () => {
    const all = recorded.map((expected) => record(expected.seed, expected.stageNo, make(expected.stageNo, expected.seed)));
    writeFileSync(new URL('./__fixtures__/floors.json', import.meta.url), `${JSON.stringify(all)}\n`);
  }, 20 * 60 * 1000);

  it.skipIf(!!process.env.WRITE_FIXTURE)('matches the recorded floors for every seed and stage', () => {
    const mismatched = recorded.filter(
      (expected) =>
        JSON.stringify(record(expected.seed, expected.stageNo, make(expected.stageNo, expected.seed))) !==
        JSON.stringify(expected)
    );
    expect(mismatched.map((m) => `${m.seed}@${m.stageNo}`)).toEqual([]);
  }, 20 * 60 * 1000);

  it('keeps the tree, room sizes and the unchanged baseline rooms of the five-room floors at stage 5 before the room count by floor (deep rooms keep their sizes; their boards may change)', () => {
    const before = beforeRoomCount as LoopFloorRecord[];
    const mismatched: string[] = [];

    expect(before).toHaveLength(50);
    expect(before.every((floor) => floor.stageNo === 5 && floor.rooms.length === 5)).toBe(true);
    for (const expected of before) {
      const now = record(expected.seed, expected.stageNo, make(expected.stageNo, expected.seed));
      const levels = roomLevels(now.parent);
      const id = `${expected.seed}@${expected.stageNo}`;
      const shape = (floor: LoopFloorRecord) => [
        floor.parent,
        floor.exitHeadings,
        floor.downRoom,
        floor.rooms.map((room) => [room.width, room.height])
      ];

      // Room A always has the same board; a deep room's board changes with the density multiplier
      // (docs/spec/rooms-and-floors.md "部屋の難しさ").
      if (JSON.stringify(shape(now)) !== JSON.stringify(shape(expected))) {
        mismatched.push(`${id} tree/size`);
      }
      if (JSON.stringify(now.rooms[0]) !== JSON.stringify(expected.rooms[0])) {
        mismatched.push(`${id} roomA`);
      }
      // A loop door can remake a room; without a loop the baseline rooms B and C keep their boards.
      if (now.loops.length === 0 && expected.loops.length === 0) {
        for (const index of [1, 2]) {
          if (levels[index] < 2 && JSON.stringify(now.rooms[index]) !== JSON.stringify(expected.rooms[index])) {
            mismatched.push(`${id} room${index}`);
          }
        }
      }
    }
    expect(mismatched).toEqual([]);
  }, 20 * 60 * 1000);

  it('covers floors with no loop, one loop and two loops, and loops of every heading kind (across and down)', () => {
    const counts = recorded.map((floor) => floor.loops.length);
    expect(counts.filter((n) => n === 0).length).toBeGreaterThan(20);
    expect(counts.filter((n) => n === 1).length).toBeGreaterThan(20);
    expect(counts.filter((n) => n === 2).length).toBeGreaterThan(0);
    // The spec's range (測定: 60 / 58 / 68 / 66% have a loop, 6 / 18 / 28 / 24% have two; stages 1 / 5 / 10 / 20 with 4-7 rooms).
    for (const stageNo of [1, 5, 10, 20]) {
      const own = recorded.filter((floor) => floor.stageNo === stageNo);
      const some = own.filter((floor) => floor.loops.length >= 1).length / own.length;
      const two = own.filter((floor) => floor.loops.length === 2).length / own.length;

      expect(some).toBeGreaterThanOrEqual(0.15);
      expect(some).toBeLessThanOrEqual(0.75);
      expect(two).toBeLessThanOrEqual(0.35);
    }
    const headings = new Set(recorded.flatMap((floor) => floor.loops.map((loop) => loop.heading)));
    expect(headings.has('E') || headings.has('W')).toBe(true);
    expect(headings.has('S') || headings.has('N')).toBe(true);
  });

  it('covers floors with a lengthened corridor, and floors where an exit was moved to another wall (a rebuild)', () => {
    expect(recorded.some((floor) => floor.extensions.some((x) => x > 0))).toBe(true);
    // The exit walls of an untouched floor are the first draw: rebuilt ones differ from a fresh tree.
    const rebuilt = recorded.filter((floor) => {
      const fresh = buildFloorTree(createRng(floor.seed + floor.stageNo * 9973 + 3), roomCountFor(floor.stageNo));
      return fresh.exitHeadings.flat().join() !== floor.exitHeadings.flat().join();
    });
    expect(rebuilt.length).toBeGreaterThan(0);
  });

  it('keeps the tree and the down-stairs room where the room count is the same, and room A where it was not made again', () => {
    let compared = 0;
    let roomA = 0;
    for (const now of recorded.filter((floor) => floor.rerolls === 0)) {
      const before = (beforeDownRoom as LoopFloorRecord[]).find((old) => old.seed === now.seed && old.stageNo === now.stageNo);

      expect(before).toBeDefined();
      if (now.rooms.length === (before as LoopFloorRecord).rooms.length) {
        expect(now.parent).toEqual((before as LoopFloorRecord).parent);
        expect(now.downRoom).toBe((before as LoopFloorRecord).downRoom);
        compared += 1;
      }
      const drawn = floorHeadings(now.seed, now.stageNo).headings.join();
      if (now.exitHeadings[0].join() === drawn && (before as LoopFloorRecord).exitHeadings[0].join() === drawn) {
        expect(now.rooms[0]).toEqual((before as LoopFloorRecord).rooms[0]);
        roomA += 1;
      }
    }
    expect(compared).toBeGreaterThan(40);
    expect(roomA).toBeGreaterThan(150);
  });

  it('keeps the board of the square rooms A, B and C (a down-stairs room at level 1 included: it is the baseline again) where the room count is the same and nothing was made again (no loop, same exit walls)', () => {
    let compared = 0;
    for (const now of recorded.filter((floor) => floor.rerolls === 0 && floor.loops.length === 0)) {
      const before = (beforeDownRoom as LoopFloorRecord[]).find((old) => old.seed === now.seed && old.stageNo === now.stageNo);
      if (
        !before ||
        before.rooms.length !== now.rooms.length ||
        before.loops.length > 0 ||
        before.exitHeadings.flat().join() !== now.exitHeadings.flat().join()
      ) {
        continue;
      }
      [0, 1, 2].forEach((index) => {
        // Rooms B and C pick an aspect ratio (1:1..3:2); only a square one has the shape of the old record.
        if (now.rooms[index].width !== now.rooms[index].height) {
          return;
        }
        expect(now.rooms[index]).toEqual(before.rooms[index]);
        compared += 1;
      });
    }
    expect(compared).toBeGreaterThan(20);
  });

  it('gives a room 2 or more tree steps from room A one more cell on the baseline side, with room A square and an aspect ratio for the others', () => {
    let downAtLevelOne = 0;
    let downDeep = 0;
    for (const floor of recorded) {
      const levels = roomLevels(floor.parent);
      floor.rooms.forEach((room, index) => {
        const side = 7 + floor.stageNo + (levels[index] >= 2 ? 1 : 0);
        const fits = ROOM_ASPECTS.some((aspect) => {
          const dims = aspectDimensions(side, aspect);
          return dims.width === room.width && dims.height === room.height;
        });
        expect(fits).toBe(true);
        if (index === 0) {
          expect([room.width, room.height]).toEqual([7 + floor.stageNo, 7 + floor.stageNo]);
        }
      });
      downAtLevelOne += levels[floor.downRoom] === 1 ? 1 : 0;
      downDeep += levels[floor.downRoom] >= 2 ? 1 : 0;
    }
    // Both kinds of floors are in the record (the guard against a loop that checks one kind only): B1-3 (4 rooms) can put ▼ at level 1.
    expect(downAtLevelOne).toBeGreaterThan(20);
    expect(downDeep).toBeGreaterThan(100);
  });

  it('keeps room A of the three-room floors when room A was not made again (same seed and stage)', () => {
    let compared = 0;
    for (const old of threeRooms as { seed: number; stageNo: number; headings: string[]; rooms: RoomRecord[] }[]) {
      const drawn = floorHeadings(old.seed, old.stageNo).headings;
      const now = recorded.find((floor) => floor.seed === old.seed && floor.stageNo === old.stageNo);
      if (!now || old.headings.join() !== drawn.join() || now.exitHeadings[0].join() !== drawn.join()) {
        continue;
      }
      expect(now.rooms[0]).toEqual(JSON.parse(JSON.stringify(old.rooms[0])));
      compared += 1;
    }
    expect(compared).toBeGreaterThan(100);
  });
});
