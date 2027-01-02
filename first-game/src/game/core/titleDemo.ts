// The Title demo as a `DemoGame` for the shared `title-demo` package (docs/spec/title-demo.md).
import type { DemoGame, DemoOptions } from 'title-demo';
import { applyDemoAction, planTo, type DemoAction } from './demoBot';
import { FloorState } from './floor';
import { HEADING_VECTOR } from './floorLayout';
import { generateFloor, type Floor } from './generator';
import { movePlayer } from './rules';
import { DEMO_STAGES } from './title';
import type { Position } from './types';

export const DEMO_STEP_MS = 250;
export const DEMO_WAIT_MS = 700;
export const DEMO_FADE_MS = 400;

export const TITLE_DEMO_OPTIONS: DemoOptions = {
  rounds: DEMO_STAGES,
  timing: { stepMs: DEMO_STEP_MS, waitMs: DEMO_WAIT_MS, fadeMs: DEMO_FADE_MS }
};

/** One hand of the demo: a room action, stepping out through a door, or one cell of a corridor walk. */
export type TitleDemoAction =
  | DemoAction
  | { kind: 'door'; door: number }
  | { kind: 'walk' };

/** The walk in progress: the corridor's cells in walk order, the cell shown now and the door it started from. */
export type DemoWalk = {
  door: number;
  corridor: number;
  forward: boolean;
  cells: Position[];
  index: number;
};

export type TitleDemoState = {
  floor: Floor;
  floorState: FloorState;
  /** Rooms entered so far (room A from the start). */
  visited: boolean[];
  /** Corridors walked so far (a corridor is marked from its first walk; loop corridors stay false). */
  walked: boolean[];
  mode: 'room' | 'corridor';
  walk?: DemoWalk;
};

/** What the Scene needs to draw after one action. */
export type TitleDemoDetail =
  | { kind: 'room'; changed: number[] }
  | { kind: 'door' }
  | { kind: 'walk'; index: number }
  | { kind: 'enter'; room: number };

const SEED_RANGE = 2 ** 31;
const UNSOLVED: TitleDemoDetail = { kind: 'room', changed: [] };

const samePos = (a: Position, b: Position): boolean => a.x === b.x && a.y === b.y;

/** One floor of a run: its generated rooms, the room the bot is in and the rooms it has entered. */
const makeRun = (floor: Floor): TitleDemoState => ({
  floor,
  floorState: new FloorState(floor.rooms, floor.graph),
  visited: floor.rooms.map((_, room) => room === floor.graph.startRoom),
  walked: floor.layout.corridors.map(() => false),
  mode: 'room'
});

/** The exits of `room` through the floor's tree corridors (a loop corridor is never walked), in door order. */
const treeExits = (state: TitleDemoState, room: number): { door: number; to: number }[] => {
  const exits: { door: number; to: number }[] = [];
  const treeCorridors = Math.max(0, state.floor.rooms.length - 1);
  for (let k = 0; k < treeCorridors; k += 1) {
    const link = state.floor.graph.corridors[k];
    if (link.from.room === room) {
      exits.push({ door: link.from.door, to: link.to.room });
    }
  }
  return exits;
};

/** The actions for the room the bot is in, or null when there is no certain way on. */
const planRoom = (state: TitleDemoState): TitleDemoAction[] | null => {
  const room = state.floorState.current;
  if (room.goalKind === 'down') {
    return planTo(room, room.goal);
  }
  const exit = treeExits(state, state.floorState.roomIndex).find((e) => !state.visited[e.to]);
  const door = exit ? exit.door : state.floorState.roomIndex === state.floor.graph.startRoom ? -1 : 0;
  if (door < 0 || !room.doors?.[door]) {
    return null;
  }
  const target = room.doors[door].cell;
  const base = samePos(room.player, target) ? [] : planTo(room, target);
  if (base === null) {
    return null;
  }
  return [...base, { kind: 'door', door }];
};

type PlayOut = {
  moved: boolean;
  roundDone: boolean;
  detail: TitleDemoDetail;
};

const refused = (): PlayOut => ({ moved: false, roundDone: false, detail: UNSOLVED });

const playDoor = (state: TitleDemoState, doorIndex: number): PlayOut => {
  if (state.mode !== 'room') {
    return refused();
  }
  const room = state.floorState.current;
  const door = room.doors?.[doorIndex];
  if (!door) {
    return refused();
  }
  const way = HEADING_VECTOR[door.side];
  const out = movePlayer(room, { x: door.cell.x + way.x, y: door.cell.y + way.y });
  if (out.result.status !== 'door' || out.result.doorIndex !== doorIndex) {
    return refused();
  }
  const route = state.floorState.route(doorIndex);
  const cells = state.floor.layout.corridors[route.corridor];
  const ordered = route.forward ? cells : [...cells].reverse();
  state.walk = {
    door: doorIndex,
    corridor: route.corridor,
    forward: route.forward,
    cells: ordered.map((cell) => ({ ...cell })),
    index: 0
  };
  state.walked[route.corridor] = true;
  state.mode = 'corridor';
  return { moved: true, roundDone: false, detail: { kind: 'door' } };
};

const playWalk = (state: TitleDemoState): PlayOut => {
  const walk = state.walk;
  if (state.mode !== 'corridor' || !walk) {
    return refused();
  }
  if (walk.index < walk.cells.length - 1) {
    walk.index += 1;
    return { moved: true, roundDone: false, detail: { kind: 'walk', index: walk.index } };
  }
  state.floorState.cross(walk.door);
  state.mode = 'room';
  state.walk = undefined;
  state.visited[state.floorState.roomIndex] = true;
  return { moved: true, roundDone: false, detail: { kind: 'enter', room: state.floorState.roomIndex } };
};

const playRoom = (state: TitleDemoState, action: DemoAction): PlayOut => {
  const room = state.floorState.current;
  const out = applyDemoAction(room, action);
  if (out.status === 'invalid' || out.status === 'dead') {
    return refused();
  }
  state.floorState.commit(out.stage);
  const roundDone = out.status === 'goal' && out.stage.goalKind === 'down';
  return { moved: true, roundDone, detail: { kind: 'room', changed: out.changed } };
};

/**
 * The demo of `first-game` for the shared director (docs/spec/title-demo.md): the bot plays floors 1..demoStages
 * from room A to the down-stairs, one room (or its corridor window) at a time. `rng` returns a number in [0, 1);
 * one call picks the seed of each floor, so a run is reproducible from an injected `rng`. It reads no storage and
 * does not look at the start stage.
 */
export const createTitleDemoGame = (rng: () => number = Math.random): DemoGame<TitleDemoState, TitleDemoAction, TitleDemoDetail> => {
  const floorFor = (stageNo: number): Floor => generateFloor(stageNo, { seed: Math.floor(rng() * SEED_RANGE) });

  return {
    start: () => makeRun(floorFor(1)),
    plan: (state) => {
      if (state.mode === 'corridor') {
        const walk = state.walk as DemoWalk;
        const remaining = walk.cells.length - walk.index;
        return Array.from({ length: remaining }, (): TitleDemoAction => ({ kind: 'walk' }));
      }
      return planRoom(state);
    },
    play: (state, action) => {
      if (action.kind === 'door') {
        return playDoor(state, action.door);
      }
      if (action.kind === 'walk') {
        return playWalk(state);
      }
      return playRoom(state, action);
    },
    advance: (state) => {
      const next = makeRun(floorFor(state.floor.stageNo + 1));
      state.floor = next.floor;
      state.floorState = next.floorState;
      state.visited = next.visited;
      state.walked = next.walked;
      state.mode = next.mode;
      state.walk = next.walk;
    }
  };
};
