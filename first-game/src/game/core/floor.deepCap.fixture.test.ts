/// <reference types="node" />
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import beforeDeepCap from './__fixtures__/floors.before-deep-cap.json';
import { enterableDoors } from './floorLoops';
import { generateFloor, type Floor } from './generator';
import type { Position } from './types';

/**
 * Regression for docs/spec/rooms-and-floors.md "部屋の難しさ" (deep-floor cap): `__fixtures__/floors.before-deep-cap.json`
 * records the floors at stage 30 (the cap boundary) before `min(n, 30)` was introduced; the same seed and stage must
 * still give the same tree, room sizes and room A (the tables below stage 31 use the same formula as before), except
 * the deep rooms' boards, which change with the deep room density multiplier (B-142). The multiplier is applied to
 * the deep rooms' bombs on the anchors drawn before it, so the floor's layout and rerolls also stay the same. Write
 * the record only with `WRITE_FIXTURE=1` from the implementation before the change.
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
  loops: { from: number; to: number; heading: string; length: number }[];
  rerolls: number;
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

const record = (seed: number, stageNo: number, floor: Floor): FloorRecord => ({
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

const recorded = beforeDeepCap as FloorRecord[];
const make = (stageNo: number, seed: number): Floor => generateFloor(stageNo, { seed, maxGenerationMs: NO_TIME_LIMIT });

describe('floor fixture at stage 30 (unchanged by the deep-floor cap)', () => {
  it('has the floors of seeds 1-50 at stage 30 with 8 rooms each', () => {
    expect(recorded).toHaveLength(50);
    expect(recorded.every((floor) => floor.stageNo === 30 && floor.rooms.length === 8)).toBe(true);
  });

  it.skipIf(!process.env.WRITE_FIXTURE)('writes the recorded floors again', () => {
    const all = Array.from({ length: 50 }, (_, index) => {
      const seed = index + 1;
      return record(seed, 30, make(30, seed));
    });
    writeFileSync(new URL('./__fixtures__/floors.before-deep-cap.json', import.meta.url), `${JSON.stringify(all)}\n`);
  }, 20 * 60 * 1000);

  it.skipIf(!!process.env.WRITE_FIXTURE)('keeps the tree, room sizes and room A for every recorded floor (deep rooms keep their sizes; their boards may change)', () => {
    // A deep room's board changes with the density multiplier (docs/spec/rooms-and-floors.md "部屋の難しさ"); its
    // size and doors stay those drawn before the multiplier, so the floor's placement and rerolls also stay the same.
    const mismatched: string[] = [];
    for (const expected of recorded) {
      const now = record(expected.seed, expected.stageNo, make(expected.stageNo, expected.seed));
      const id = `${expected.seed}@${expected.stageNo}`;
      const shape = (floor: FloorRecord) => [
        floor.parent,
        floor.exitHeadings,
        floor.downRoom,
        floor.rooms.map((room) => [room.width, room.height])
      ];

      if (now.rerolls !== expected.rerolls) {
        mismatched.push(`${id} rerolls ${expected.rerolls}->${now.rerolls}`);
      }
      if (JSON.stringify(shape(now)) !== JSON.stringify(shape(expected))) {
        mismatched.push(`${id} tree/size`);
      }
      if (JSON.stringify(now.rooms[0]) !== JSON.stringify(expected.rooms[0])) {
        mismatched.push(`${id} roomA`);
      }
    }
    expect(mismatched).toEqual([]);
  }, 20 * 60 * 1000);
});
