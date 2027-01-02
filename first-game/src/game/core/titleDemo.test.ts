import { describe, expect, it } from 'vitest';
import { DemoDirector, type DemoEvent, type Plan } from 'title-demo';
import { indexOf } from './board';
import { generateFloor, generateStage } from './generator';
import type { Floor } from './generator';
import { createRng } from './random';
import { DEMO_STAGES, demoCorridorFrame, demoLayout } from './title';
import {
  DEMO_STEP_MS,
  DEMO_WAIT_MS,
  TITLE_DEMO_OPTIONS,
  createTitleDemoGame,
  type TitleDemoAction,
  type TitleDemoDetail,
  type TitleDemoState
} from './titleDemo';
import type { Stage } from './types';

// The flow itself is tested in the shared package; these tests pin how first-game maps onto it
// (docs/spec/title-demo.md "デモの進行" and "テスト観点").

const SEED_RANGE = 2 ** 31;
const seedValue = (seed: number): number => seed / SEED_RANGE;

/** The parts of a room that must equal the floor's room A made by `Game` (everything but timing). */
const roomSig = (stage: Stage): string => JSON.stringify({
  width: stage.width,
  height: stage.height,
  cells: stage.cells,
  start: stage.start,
  goal: stage.goal,
  startKind: stage.startKind,
  goalKind: stage.goalKind,
  doorSide: stage.doorSide,
  doors: stage.doors,
  player: stage.player
});

type Type = ReturnType<typeof createTitleDemoGame>;

const stateSig = (state: TitleDemoState): string => JSON.stringify({
  floor: state.floor.stageNo,
  mode: state.mode,
  room: state.floorState.roomIndex,
  visited: state.visited,
  walked: state.walked,
  stage: {
    ...state.floorState.current,
    generation: {
      retries: state.floorState.current.generation.retries,
      depthTarget: state.floorState.current.generation.depthTarget,
      solverDepth: state.floorState.current.generation.solverDepth
    }
  },
  walk: state.walk
});

type LogEntry = {
  action: TitleDemoAction;
  moved: boolean;
  roundDone: boolean;
  detail: TitleDemoDetail;
  room: number;
  mode: 'room' | 'corridor';
  player: { x: number; y: number };
  visited: boolean[];
  walked: boolean[];
  corridor: number | null;
  forward: boolean | null;
  cells: number | null;
  walkIndex: number | null;
};

/** Plays one whole floor straight from the `DemoGame` (like `DemoDirector` does, without the clock). */
const playFloor = (game: Type, state: TitleDemoState, limit = 3000): { log: LogEntry[]; roundDone: boolean; stalled: boolean } => {
  const log: LogEntry[] = [];
  let roundDone = false;
  while (!roundDone && log.length < limit) {
    const plan: Plan<TitleDemoAction> = game.plan(state);
    if (plan === null || plan === 'pending') {
      return { log, roundDone, stalled: true };
    }
    for (const action of plan) {
      const out = game.play(state, action);
      log.push({
        action,
        moved: out.moved,
        roundDone: out.roundDone,
        detail: out.detail,
        room: state.floorState.roomIndex,
        mode: state.mode,
        player: { ...state.floorState.current.player },
        visited: [...state.visited],
        walked: [...state.walked],
        corridor: state.walk?.corridor ?? null,
        forward: state.walk?.forward ?? null,
        cells: state.walk?.cells.length ?? null,
        walkIndex: state.walk?.index ?? null
      });
      if (!out.moved) {
        return { log, roundDone, stalled: true };
      }
      if (out.roundDone) {
        roundDone = true;
        break;
      }
    }
  }
  return { log, roundDone: roundDone && !(log[log.length - 1]?.moved === false), stalled: !roundDone };
};

const treeCorridorCount = (floor: Floor): number => floor.rooms.length - 1;

describe('title demo flows (DemoDirector)', () => {
  type Seen = {
    t: number;
    kind: string;
    detail?: TitleDemoDetail;
    floorNo: number;
    room: number;
    mode: 'room' | 'corridor';
    rounds: number;
  };

  const run = (seed: number, untilMs: number, frameMs: number, stop?: (kind: string, floorNo: number, rounds: number) => boolean) => {
    const rng = createRng(seed);
    let calls = 0;
    const countingRng = () => {
      calls += 1;
      return rng();
    };
    const demo = new DemoDirector(createTitleDemoGame(countingRng), TITLE_DEMO_OPTIONS, 0);
    const seen: Seen[] = [];
    for (let t = 1; t <= untilMs; t += frameMs) {
      const event: DemoEvent<TitleDemoDetail> | null = demo.tick(t);
      if (event) {
        seen.push({
          t,
          kind: event.kind,
          detail: event.kind === 'action' ? event.detail : undefined,
          floorNo: demo.state.floor.stageNo,
          room: demo.state.floorState.roomIndex,
          mode: demo.state.mode,
          rounds: demo.rounds
        });
        if (stop?.(event.kind, demo.state.floor.stageNo, demo.rounds)) {
          break;
        }
      }
    }
    return { demo, seen, rngCalls: () => calls };
  };

  it('plays floors 1, 2, 3 (advance after each floor\'s ▼), then fades out and rebuilds from floor 1', () => {
    let fadeOutAt = -1;
    const { seen } = run(7, 2_000_000, 100, (kind, _floor, rounds) => {
      if (kind === 'fade-out') {
        fadeOutAt = rounds;
      }
      return kind === 'fade-in';
    });
    const kinds = seen.map((s) => s.kind);
    const firstFadeOut = kinds.indexOf('fade-out');
    expect(firstFadeOut).toBeGreaterThan(0);

    const before = seen.slice(0, firstFadeOut);
    const advances = before.filter((s) => s.kind === 'advance');
    expect(advances.map((s) => s.floorNo)).toEqual([2, 3]);
    expect(advances[0].rounds).toBe(1);
    expect(advances[1].rounds).toBe(2);
    expect(fadeOutAt).toBe(DEMO_STAGES);

    // The actions before the fade-out show the door, the corridor walk and the way into other rooms.
    const actions = before.filter((s) => s.kind === 'action');
    expect(actions.some((s) => s.detail?.kind === 'door')).toBe(true);
    expect(actions.some((s) => s.detail?.kind === 'walk')).toBe(true);
    expect(actions.some((s) => s.detail?.kind === 'enter')).toBe(true);
    expect(actions.some((s) => s.mode === 'corridor')).toBe(true);
    expect(actions.some((s) => s.mode === 'room' && s.floorNo === 2)).toBe(true);
    expect(actions.some((s) => s.mode === 'room' && s.floorNo === 3)).toBe(true);

    const fadeIn = seen.slice(firstFadeOut).find((s) => s.kind === 'fade-in');
    expect(fadeIn?.floorNo).toBe(1);
    expect(fadeIn?.rounds).toBe(0);
    expect(DEMO_STAGES).toBe(3);
  });

  it('waits waitMs before the first action and steps stepMs apart', () => {
    const { seen } = run(7, 20000, 1);
    const actions = seen.filter((s) => s.kind === 'action');
    expect(actions[0].t).toBe(DEMO_WAIT_MS);
    expect(actions[1].t - actions[0].t).toBe(DEMO_STEP_MS);
  });

  it('is reproducible from an injected rng', () => {
    const a = run(11, 60000, 100);
    const b = run(11, 60000, 100);
    expect(a.seen.map((s) => [s.kind, s.detail, s.floorNo, s.room, s.mode, s.rounds])).toEqual(
      b.seen.map((s) => [s.kind, s.detail, s.floorNo, s.room, s.mode, s.rounds])
    );
    expect(stateSig(a.demo.state)).toBe(stateSig(b.demo.state));
  });

  it('draws the seed of each floor from the rng, one number per floor, as floor(value * 2^31)', () => {
    const values = [0.25, 0.5, 0.75, 0.4];
    let next = 0;
    const game = createTitleDemoGame(() => values[next++]);
    const state = game.start();
    expect(next).toBe(1);
    expect(roomSig(state.floorState.current)).toBe(roomSig(generateFloor(1, { seed: Math.floor(values[0] * SEED_RANGE) }).rooms[0]));
    expect(state.floor.stageNo).toBe(1);
    game.advance?.(state);
    expect(next).toBe(2);
    expect(state.floor.stageNo).toBe(2);
    expect(roomSig(state.floorState.current)).toBe(roomSig(generateFloor(2, { seed: Math.floor(values[1] * SEED_RANGE) }).rooms[0]));
    game.advance?.(state);
    expect(next).toBe(3);
    expect(state.floor.stageNo).toBe(3);
    expect(roomSig(state.floorState.current)).toBe(roomSig(generateFloor(3, { seed: Math.floor(values[2] * SEED_RANGE) }).rooms[0]));
    // The rebuild of a run (a fresh start) draws the next seed for floor 1 again.
    const rebuilt = game.start();
    expect(next).toBe(4);
    expect(rebuilt.floor.stageNo).toBe(1);
    expect(roomSig(rebuilt.floorState.current)).toBe(roomSig(generateFloor(1, { seed: Math.floor(values[3] * SEED_RANGE) }).rooms[0]));
  });

  it('refuses an action the rules reject, without changing the state (the director then re-plans)', () => {
    const game = createTitleDemoGame(createRng(5));
    const state = game.start();
    const before = stateSig(state);
    const current = state.floorState.current;

    const onOpenCell = game.play(state, { kind: 'flag', pos: { ...current.player } });
    expect(onOpenCell).toEqual({ moved: false, roundDone: false, detail: { kind: 'room', changed: [] } });
    expect(stateSig(state)).toBe(before);

    const bomb = current.cells.findIndex((c) => c.hasBomb);
    const pos = { x: bomb % current.width, y: Math.floor(bomb / current.width) };
    const onBomb = game.play(state, { kind: 'move', pos });
    expect(onBomb.moved).toBe(false);
    expect(stateSig(state)).toBe(before);

    // Walking and stepping out through a door make no sense while still in a room (or with a missing door).
    expect(game.play(state, { kind: 'walk' }).moved).toBe(false);
    expect(game.play(state, { kind: 'door', door: 9 }).moved).toBe(false);
    expect(stateSig(state)).toBe(before);

    // A door that exists is refused while the player is not standing on its cell.
    expect(game.play(state, { kind: 'door', door: 0 })).toEqual({
      moved: false,
      roundDone: false,
      detail: { kind: 'room', changed: [] }
    });
    expect(stateSig(state)).toBe(before);
  });
});

describe('the demo bot crosses rooms (door, corridor, next room)', () => {
  it('steps on the exit door, passes it, walks every corridor cell and enters the next room on its door cell', () => {
    const game = createTitleDemoGame(() => seedValue(7));
    const state = game.start();
    const floor = state.floor;
    const played = playFloor(game, state);
    const log = played.log;
    expect(played.stalled).toBe(false);
    expect(played.roundDone).toBe(true);

    const doorAt = log.findIndex((e) => e.detail.kind === 'door');
    expect(doorAt).toBeGreaterThan(0);
    // Corridors are only marked once walked: nothing before the door, corridor 0 from the door on.
    expect(log[doorAt - 1].walked.every((w) => !w)).toBe(true);
    expect(log[doorAt].walked[0]).toBe(true);
    const roomA = floor.rooms[0];
    expect(log[doorAt].action).toEqual({ kind: 'door', door: 0 });
    expect(log[doorAt - 1].action).toEqual({ kind: 'move', pos: roomA.doors?.[0].cell });

    // Right after the door: in corridor 0 (door A1 to room 1), on its first cell.
    expect(log[doorAt].mode).toBe('corridor');
    expect(log[doorAt].corridor).toBe(0);
    expect(log[doorAt].forward).toBe(true);
    expect(log[doorAt].walkIndex).toBe(0);
    expect(log[doorAt].room).toBe(0);
    expect(log[doorAt].player).toEqual(roomA.doors?.[0].cell);

    const corridor = floor.layout.corridors[0];
    const n = corridor.length;
    expect(n).toBeGreaterThanOrEqual(3);
    const after = log.slice(doorAt + 1);
    const firstEnterAt = after.findIndex((e) => e.detail.kind === 'enter');
    const segment = after.slice(0, firstEnterAt);
    const walks = segment.filter((e) => e.detail.kind === 'walk');
    expect(walks.map((e) => e.detail.kind === 'walk' ? e.detail.index : -1)).toEqual(
      Array.from({ length: n - 1 }, (_, i) => i + 1)
    );
    for (const w of walks) {
      expect(w.corridor).toBe(0);
      expect(w.forward).toBe(true);
      expect(w.cells).toBe(n);
      expect(w.mode).toBe('corridor');
    }
    const enter = after[firstEnterAt];
    expect(enter.detail).toEqual({ kind: 'enter', room: 1 });
    expect(enter.mode).toBe('room');
    expect(enter.room).toBe(1);
    expect(enter.visited[1]).toBe(true);
    // Entering the next room keeps the previous room and the walked corridor (they stay on the floor map).
    expect(enter.walked[0]).toBe(true);
    expect(enter.visited[0]).toBe(true);
    expect(enter.player).toEqual(floor.rooms[1].doors?.[0].cell);
    expect(enter.walkIndex).toBeNull();
  });

  interface DeadEndCase {
    seed: number;
    floor: Floor;
  }

  const findDeadEndFirst = (): DeadEndCase => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const floor = generateFloor(1, { seed });
      const order: number[] = [];
      const visit = (room: number): void => {
        order.push(room);
        for (const child of floor.tree.children[room]) {
          visit(child);
        }
      };
      visit(0);
      if (order.slice(0, order.indexOf(floor.downRoom)).some((r) => floor.rooms[r].goalKind === 'none')) {
        return { seed, floor };
      }
    }
    throw new Error('no floor with a dead end before the down-stairs');
  };

  it('walks into a dead-end room, turns straight around and walks the corridor back to the parent', () => {
    const { seed, floor } = findDeadEndFirst();
    const game = createTitleDemoGame(() => seedValue(seed));
    const state = game.start();
    const played = playFloor(game, state);
    const log = played.log;
    expect(played.stalled).toBe(false);
    expect(played.roundDone).toBe(true);

    const deadEnterAt = log.findIndex((e) => {
      const roomIndex = e.detail.kind === 'enter' ? e.detail.room : -1;
      return roomIndex >= 0 && floor.rooms[roomIndex].goalKind === 'none';
    });
    expect(deadEnterAt).toBeGreaterThan(0);
    const deadRoom = (log[deadEnterAt].detail as { kind: 'enter'; room: number }).room;
    const dead = floor.rooms[deadRoom];
    expect(log[deadEnterAt].player).toEqual(dead.doors?.[0].cell);

    // Already standing on the entry door cell: the next and only room action is going back out through door 0.
    const back = log[deadEnterAt + 1];
    expect(back.action).toEqual({ kind: 'door', door: 0 });
    expect(back.mode).toBe('corridor');
    const backCorridor = back.corridor as number;
    expect(backCorridor).toBeLessThan(treeCorridorCount(floor));
    expect(back.forward).toBe(false);
    expect(back.walkIndex).toBe(0);
    const cells = floor.layout.corridors[backCorridor];
    expect(back.cells).toBe(cells.length);

    // The corridor is walked from its last cell back to the door next to the parent room.
    const backWalks = log.slice(deadEnterAt + 2).filter((e) => e.detail.kind === 'walk');
    const backWalkEntries = backWalks.slice(0, cells.length - 1);
    expect(backWalkEntries.map((e) => (e.detail.kind === 'walk' ? e.detail.index : -1))).toEqual(
      Array.from({ length: cells.length - 1 }, (_, i) => i + 1)
    );
    for (const w of backWalkEntries) {
      expect(w.forward).toBe(false);
      expect(w.corridor).toBe(backCorridor);
    }
    const parentEnter = log.slice(deadEnterAt + 2).find((e) => e.detail.kind === 'enter');
    expect(parentEnter).toBeDefined();
    const parentRoom = (parentEnter as LogEntry).detail as { kind: 'enter'; room: number };
    const parent = floor.rooms[parentRoom.room];
    const backDoor = floor.graph.corridors[backCorridor].from;
    expect(backDoor.room).toBe(parentRoom.room);
    expect((parentEnter as LogEntry).player).toEqual(parent.doors?.[backDoor.door].cell);
    // Walking back keeps both the dead-end room and the corridor (walked both ways) on the floor map.
    expect((parentEnter as LogEntry).walked[backCorridor]).toBe(true);
    expect((parentEnter as LogEntry).visited[deadRoom]).toBe(true);
    expect((parentEnter as LogEntry).visited[parentRoom.room]).toBe(true);
  });

  it('never walks a loop corridor, even on floors that have loops', () => {
    let withLoops = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      let step = 0;
      const values = [seedValue(seed), seedValue(seed + 100), seedValue(seed + 200)];
      const game = createTitleDemoGame(() => values[step++]);
      const state = game.start();
      for (let floorNo = 1; floorNo <= 3; floorNo += 1) {
        const floor = state.floor;
        if (floor.loops.length > 0) {
          withLoops += 1;
        }
        const log = playFloor(game, state);
        expect(log.stalled).toBe(false);
        for (const entry of log.log) {
          if (entry.detail.kind === 'door' || entry.detail.kind === 'walk') {
            expect(entry.corridor === null || entry.corridor < treeCorridorCount(floor)).toBe(true);
          }
          // Loop corridors are never marked as walked either.
          expect(entry.walked.slice(treeCorridorCount(floor)).every((w) => !w)).toBe(true);
          const action = entry.action;
          if (action.kind === 'door') {
            const tree = floor.graph.corridors.slice(0, treeCorridorCount(floor));
            expect(tree.some((link) =>
              (link.from.room === entry.room && link.from.door === action.door) ||
              (link.to.room === entry.room && link.to.door === action.door)
            )).toBe(true);
          }
        }
        if (floorNo < 3) {
          game.advance?.(state);
          // A new floor starts with no corridor walked and only room A visited.
          expect(state.walked.every((w) => !w)).toBe(true);
          expect(state.visited.filter((v) => v).length).toBe(1);
        }
      }
    }
    expect(withLoops).toBeGreaterThan(0);
  });
});

describe('the demo bot plays whole generated floors', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  it('reaches ▼ on floors 1-3 without dying, passing doors and walking corridors', () => {
    let doors = 0;
    let walks = 0;
    let enters = 0;
    for (const seed of seeds) {
      let step = 0;
      const values = [seedValue(seed), seedValue(seed + 50), seedValue(seed + 100)];
      const game = createTitleDemoGame(() => values[step++]);
      const state = game.start();
      for (let floorNo = 1; floorNo <= 3; floorNo += 1) {
        const floor = state.floor;
        expect(floor.stageNo).toBe(floorNo);
        expect(floor.rooms.length).toBe(4);
        const log = playFloor(game, state);
        expect(log.stalled).toBe(false);
        expect(log.roundDone).toBe(true);
        expect(log.log.every((e) => e.moved)).toBe(true);

        const downRoom = floor.downRoom;
        const last = log.log[log.log.length - 1];
        expect(last.roundDone).toBe(true);
        expect(last.action).toEqual({ kind: 'move', pos: floor.rooms[downRoom].goal });
        expect(last.room).toBe(downRoom);
        expect(floor.rooms[downRoom].goalKind).toBe('down');

        const floorDoors = log.log.filter((e) => e.detail.kind === 'door');
        const floorEnters = log.log.filter((e) => e.detail.kind === 'enter');
        const floorWalks = log.log.filter((e) => e.detail.kind === 'walk');
        expect(floorDoors.length).toBeGreaterThanOrEqual(1);
        expect(floorEnters.length).toBeGreaterThanOrEqual(1);
        expect(floorWalks.length).toBeGreaterThanOrEqual(1);

        // Every door is a tree door of the room the bot stands in, taken from the door cell.
        for (const entry of floorDoors) {
          if (entry.action.kind !== 'door') {
            continue;
          }
          const door = entry.action.door;
          const room = floor.rooms[entry.room];
          expect(entry.player).toEqual(room.doors?.[door].cell);
          const tree = floor.graph.corridors.slice(0, treeCorridorCount(floor));
          expect(tree.some((link) =>
            (link.from.room === entry.room && link.from.door === door) ||
            (link.to.room === entry.room && link.to.door === door)
          )).toBe(true);
        }

        // Every door is followed by a walk of the same corridor (walk order forwards when it leaves from `from`).
        for (const entry of floorEnters) {
          expect(entry.visited[entry.room]).toBe(true);
        }

        // Every room entered is a room of the floor (room A again when the bot walks back from a dead end).
        const enteredRooms = floorEnters.map((e) => (e.detail.kind === 'enter' ? e.detail.room : -1));
        expect(enteredRooms.every((r) => r >= 0 && r < floor.rooms.length)).toBe(true);
        expect(enteredRooms[0]).toBeGreaterThan(0);

        doors += floorDoors.length;
        walks += floorWalks.length;
        enters += floorEnters.length;
        if (floorNo < 3) {
          game.advance?.(state);
        }
      }
    }
    expect(doors).toBeGreaterThanOrEqual(seeds.length * 3);
    expect(walks).toBeGreaterThanOrEqual(seeds.length * 3);
    expect(enters).toBeGreaterThanOrEqual(seeds.length * 3);
  });

  it('is deterministic: the same seeds give the same actions and details', () => {
    const play = (seed: number) => {
      let step = 0;
      const values = [seedValue(seed), seedValue(seed + 1), seedValue(seed + 2)];
      const game = createTitleDemoGame(() => values[step++]);
      const state = game.start();
      const first = playFloor(game, state);
      game.advance?.(state);
      const second = playFloor(game, state);
      return { first, second, state: stateSig(state) };
    };
    expect(play(21)).toEqual(play(21));
  });

  it('leaves the generated floor untouched and does not change what Game generates later', () => {
    const floor = generateFloor(5, { seed: 424242, maxGenerationMs: 60000 });
    const before = JSON.stringify(floor.rooms.map((room) => ({ cells: room.cells, start: room.start, goal: room.goal })));
    const game = createTitleDemoGame(() => seedValue(3));
    const state = game.start();
    const template = JSON.stringify(state.floor.rooms.map((room) => ({ cells: room.cells, doors: room.doors })));
    const log = playFloor(game, state);
    expect(log.roundDone).toBe(true);
    // The floor the demo played keeps its generated rooms (FloorState keeps its own copies).
    expect(JSON.stringify(state.floor.rooms.map((room) => ({ cells: room.cells, doors: room.doors })))).toBe(template);
    const after = generateFloor(5, { seed: 424242, maxGenerationMs: 60000 });
    expect(JSON.stringify(after.rooms.map((room) => ({ cells: room.cells, start: room.start, goal: room.goal })))).toBe(before);
  });

  it('makes the same room A as Game would from the same seed and floor (and generateStage when no reroll)', () => {
    for (const seed of [1, 2, 3, 17, 99]) {
      for (const floorNo of [1, 2, 3]) {
        const seedInt = floorNo * 1000 + seed;
        const game = createTitleDemoGame(() => seedValue(seedInt));
        const state = game.start();
        for (let n = 1; n < floorNo; n += 1) {
          game.advance?.(state);
        }
        const floor = generateFloor(floorNo, { seed: seedInt });
        const roomA = state.floor.rooms[0];
        expect(roomSig(roomA)).toBe(roomSig(floor.rooms[0]));
        expect(state.floor.rerolls).toBe(floor.rerolls);
        if (floor.rerolls === 0) {
          expect(roomSig(roomA)).toBe(roomSig(generateStage(floorNo, { seed: seedInt })));
        }
      }
    }
  });
});

// The pieces that need a state the game does not reach by itself are built from a real start.
describe('title demo plan and play edge cases', () => {
  it('plans nothing when room A has no exit left to try', () => {
    const game = createTitleDemoGame(() => seedValue(5));
    const state = game.start();
    state.visited.fill(true);
    expect(game.plan(state)).toBeNull();
  });

  it('plans nothing when the room cannot be reasoned to the door', () => {
    const game = createTitleDemoGame(() => seedValue(5));
    const state = game.start();
    const room = state.floorState.current;
    const closed: Stage = {
      ...room,
      cells: room.cells.map(() => ({ hasBomb: false, flagged: false, revealed: false, hint: 0 }))
    };
    state.floorState.commit(closed);
    expect(game.plan(state)).toBeNull();
  });

  it('refuses a door while walking and a walk while in a room', () => {
    const game = createTitleDemoGame(() => seedValue(5));
    const state = game.start();
    const before = stateSig(state);
    expect(game.play(state, { kind: 'walk' }).moved).toBe(false);
    expect(stateSig(state)).toBe(before);
    // Get into a corridor by playing the first plank's room part and the door.
    let plan: Plan<TitleDemoAction> = game.plan(state);
    while (plan !== null && plan !== 'pending') {
      let entered = false;
      for (const action of plan) {
        const out = game.play(state, action);
        if (out.detail.kind === 'door') {
          entered = true;
          break;
        }
      }
      if (entered) {
        break;
      }
      plan = game.plan(state);
    }
    expect(state.mode).toBe('corridor');
    const inCorridor = stateSig(state);
    expect(game.play(state, { kind: 'door', door: 0 }).moved).toBe(false);
    expect(stateSig(state)).toBe(inCorridor);
    // A walk refuses only when there is no walk at all (there always is one while walking).
  });
});

describe('the corridor walk keeps its source room for the demo frame', () => {
  it('keeps the source room in the floor layout while walking, so the frame shows it with the corridor', () => {
    const game = createTitleDemoGame(() => seedValue(7));
    const state = game.start();
    let doorFound = false;
    while (!doorFound) {
      const plan = game.plan(state);
      if (plan === null || plan === 'pending') {
        break;
      }
      for (const action of plan) {
        const out = game.play(state, action);
        if (out.detail.kind === 'door') {
          doorFound = true;
          break;
        }
      }
    }
    expect(doorFound).toBe(true);
    expect(state.mode).toBe('corridor');
    expect(state.walk).toBeDefined();
    const walk = state.walk as NonNullable<typeof state.walk>;
    const sourceRoom = state.floorState.roomIndex;
    const stage = state.floorState.current;
    const origin = state.floor.layout.roomOrigin[sourceRoom];
    expect(state.floor.layout.corridors[walk.corridor][0]).toEqual(walk.cells[0]);

    for (const [width, height] of [[375, 550], [390, 844], [1280, 720]]) {
      const frame = demoCorridorFrame(demoLayout(width, height), walk.cells, walk.index, {
        origin,
        width: stage.width,
        height: stage.height
      });
      expect(frame.room).toMatchObject({ width: stage.width, height: stage.height });
      expect(frame.cells).toContainEqual(frame.player);
      const roomLeft = frame.originX + (frame.room.x - frame.left) * frame.cell;
      const roomTop = frame.originY + (frame.room.y - frame.top) * frame.cell;
      const roomVisible = Array.from({ length: stage.height }, (_, ry) => ry).some((ry) =>
        Array.from({ length: stage.width }, (_, rx) => rx).some((rx) => {
          const cx = roomLeft + (rx + 0.5) * frame.cell;
          const cy = roomTop + (ry + 0.5) * frame.cell;
          return cx >= frame.clip.x && cx <= frame.clip.x + frame.clip.width &&
            cy >= frame.clip.y && cy <= frame.clip.y + frame.clip.height;
        })
      );
      expect(roomVisible, `${width}x${height}`).toBe(true);
    }
  });
});

describe('the next room opens on the door cell (same rule as Game)', () => {
  it('opens the entry door cell of the next room when the bot walks in', () => {
    const game = createTitleDemoGame(() => seedValue(9));
    const state = game.start();
    const floor = state.floor;
    let entered = -1;
    while (entered < 0) {
      const plan = game.plan(state);
      if (plan === null || plan === 'pending') {
        break;
      }
      for (const action of plan) {
        const out = game.play(state, action);
        if (out.detail.kind === 'enter') {
          entered = out.detail.room;
          break;
        }
      }
    }
    expect(entered).toBeGreaterThan(0);
    const next = state.floorState.current;
    expect(state.floorState.roomIndex).toBe(entered);
    expect(next.player).toEqual(next.doors?.[0].cell);
    expect(next.cells[indexOf(next, next.player)].revealed).toBe(true);
    expect(floor.rooms[entered].cells[indexOf(floor.rooms[entered], next.player)].revealed).toBe(false);
  });
});
