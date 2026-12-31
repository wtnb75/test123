import { createRandomStage, type RoomOptions, type RoomRole } from './board';
import { MAX_CORRIDOR_EXTENSION, corridorShape } from './corridor';
import type { FloorGraph } from './floorGraph';
import { HEADINGS, headingPairFromDraw, layoutTree, oppositeHeading, type FloorMap } from './floorLayout';
import { enterableDoors, placeLoops, type PlacedLoop } from './floorLoops';
import { DEEP_ROOM_MIN_LEVEL, buildFloorTree, entryHeadingOf, roomCountFor, roomLevels, type FloorTree } from './floorTree';
import { createRng } from './random';
import { aspectDimensions, aspectFromDraw, type RoomAspect } from './roomAspect';
import { analyzeSolvability } from './solver';
import type { Heading, Position, Stage, StageDoor, StageParams } from './types';
import { roomDoors } from './walls';

const BASE_BOMB_DENSITY = 0.14;
const DENSITY_INCREASE_PER_STAGE = 0.001;
const MAX_BOMB_DENSITY = 0.18;
/**
 * Size, density and the linear bomb term stop growing at this floor (docs/spec/rooms-and-floors.md "部屋の難しさ").
 * Floors above it use the same values as floor 30; the real floor number still drives the depth target and the seeds.
 */
const PARAM_STAGE_CAP = 30;
/** The seed of a stage is the base seed plus the stage number times this; room B and the corridor add an offset. */
const STAGE_SEED_STRIDE = 9973;
const CORRIDOR_SEED_OFFSET = 2;
const HEADING_SEED_OFFSET = 3;
/**
 * The loops' own stream, and the offset of a room made again with its loop doors. Clear of the rooms' offsets
 * (1, 4, 7 ... `3 * room - 2`: 76 at most for the at most 26 rooms of a floor).
 */
const LOOP_SEED_OFFSET = 1000;
const REMADE_ROOM_SEED_OFFSET = 2000;
/** The aspects' own stream (separate from the floor's draws, so an aspect changes no tree, wall or corridor). */
const ROOM_ASPECT_SEED_OFFSET = 3000;
/** Seed offset of room `k`: room A has none; rooms B, C, D ... take 1, 4, 7 ... (clear of the corridor and heading offsets). */
const roomSeedOffset = (room: number): number => (room === 0 ? 0 : 3 * room - 2);
/** The aspect of room A (square, like the Title demo). */
const SQUARE: RoomAspect = '1:1';
/** How many times a corridor's shape is drawn again when the floor does not fit apart (docs/spec/rooms-and-floors.md). */
export const LAYOUT_RETRIES = 8;
/** How many times a parent and child may be made again (the corridor lengthening cap is in `corridor.ts`). */
export { MAX_CORRIDOR_EXTENSION };
export const LAYOUT_REBUILDS = 3;
/** A floor that cannot be placed is drawn again from `seed + n * stride`, at most this many times. */
const FLOOR_REROLL_LIMIT = 100;
const FLOOR_REROLL_STRIDE = 7919;

/**
 * The headings of door A1 and door A2 (two different ones) and whether the down-stairs are in room B, from the floor's
 * own stream: `k = floor(r * 12)` picks the pair (A1: the `floor(k / 3)`-th heading, A2: the `k mod 3`-th of the
 * others), the next draw picks the room. A room made alone (the Title demo) agrees with the floor.
 */
export const floorHeadings = (seed: number, stageNo: number): { headings: [Heading, Heading]; downInB: boolean } => {
  const rng = createRng(seed + stageNo * STAGE_SEED_STRIDE + HEADING_SEED_OFFSET);
  return { headings: headingPairFromDraw(rng()), downInB: rng() < 0.5 };
};

/** The depth target of stage `stageNo` (docs/spec.md "パラメータ表"); a deep room's is one more, at most 5. */
export const baseDepthTarget = (stageNo: number): number => Math.min(5, Math.floor(1 + stageNo / 3));

/** A deep room (`DEEP_ROOM_MIN_LEVEL` tree steps or more from room A) is one cell wider and taller than the baseline and aims one step deeper. */
export const DEEP_ROOM_EXTRA_SIZE = 1;
export const DEEP_ROOM_EXTRA_DEPTH = 1;
/** A deep room's bomb density is this much above the baseline, applied after the density cap (docs/spec/rooms-and-floors.md "部屋の難しさ"). */
export const DEEP_ROOM_DENSITY_SCALE = 1.05;

/**
 * The aspect of room `room` of a floor drawn from `seed` at `stageNo` (docs/spec/rooms-and-floors.md "部屋の難しさ"):
 * room A is always square; every other room picks one of the five aspects (1:1, 4:3, 3:4, 3:2, 2:3) with one draw
 * from its own stream, so the floor's tree, walls, corridors and loops do not depend on it.
 */
export const roomAspectFor = (seed: number, stageNo: number, room: number): RoomAspect => {
  if (room === 0) {
    return SQUARE;
  }
  const rng = createRng(seed + stageNo * STAGE_SEED_STRIDE + ROOM_ASPECT_SEED_OFFSET + roomSeedOffset(room));
  return aspectFromDraw(rng());
};

/** The parameters a room of stage `stageNo` starts from: a deep room is bigger and aims one step deeper. */
export const roomParams = (stageNo: number, deep: boolean, aspect: RoomAspect = SQUARE): StageParams =>
  stageParams(
    stageNo,
    deep ? Math.min(5, baseDepthTarget(stageNo) + DEEP_ROOM_EXTRA_DEPTH) : baseDepthTarget(stageNo),
    deep,
    aspect
  );

/**
 * The parameters of a room of stage `stageNo` (docs/spec/rooms-and-floors.md "部屋の難しさ"). `deep`: a deep room
 * is `DEEP_ROOM_EXTRA_SIZE` bigger and its density is `DEEP_ROOM_DENSITY_SCALE` times the baseline density, applied
 * after the density cap; the linear bomb term stays that of stage `min(stageNo, 30)`. Size, density and the linear
 * term use `min(stageNo, 30)`, so floors above 30 keep the floor 30 values. `aspect`: the room's width:height shape,
 * taken on the baseline side (a deep room's larger side) with both edges rounded to whole cells. `depthTarget` is
 * what the generation starts from.
 */
const stageParamsWithDensity = (
  stageNo: number,
  depthTarget: number,
  deep: boolean,
  aspect: RoomAspect,
  densityScale: number
): StageParams => {
  const paramStage = Math.min(stageNo, PARAM_STAGE_CAP);
  const side = 7 + paramStage + (deep ? DEEP_ROOM_EXTRA_SIZE : 0);
  const { width, height } = aspectDimensions(side, aspect);
  const area = width * height;
  const density = Math.min(MAX_BOMB_DENSITY, BASE_BOMB_DENSITY + paramStage * DENSITY_INCREASE_PER_STAGE);
  const roomDensity = deep ? density * densityScale : density;
  const linearBombs = 4 + paramStage * 4;
  const densityBombs = Math.round(area * roomDensity);
  const bombCount = Math.max(6, Math.max(linearBombs, densityBombs));

  return {
    width,
    height,
    bombCount,
    stageNo,
    depthTarget
  };
};

export const stageParams = (
  stageNo: number,
  depthTarget: number,
  deep = false,
  aspect: RoomAspect = SQUARE
): StageParams => stageParamsWithDensity(stageNo, depthTarget, deep, aspect, DEEP_ROOM_DENSITY_SCALE);

export type GenerateOptions = {
  /** Which kind of room to make (default `A`: the up-stairs and the doors A). */
  role?: RoomRole;
  /** The wall of door A1 (room A) or the wall the room's door is opposite to (default: the seed's first heading). */
  heading?: Heading;
  /** Room A's second door's wall (default: the seed's second heading). */
  heading2?: Heading;
  /** `false`: a dead-end room (no down-stairs). Default `true`. */
  withDown?: boolean;
  /** `true`: a deep room (bigger, aims one step deeper). Default `false`; room A (the Title demo's room) is never deep. */
  deep?: boolean;
  /** The room's aspect (rooms other than A; default square, like room A and the Title demo). */
  aspect?: RoomAspect;
  /** The walls of a branching room's exits (role `C`), in child order. */
  exits?: Heading[];
  /** Anchors to keep (a room made again with the same start, doors and down-stairs). */
  anchors?: RoomOptions['anchors'];
  /** Loop doors added after the room's own: bomb-free like the other doors. */
  extraDoors?: StageDoor[];
  /** Other cells the room must be solvable from (doors the player may enter through), as well as its start. */
  altStarts?: Position[];
  /** How many times a corridor's shape is drawn again when it does not fit apart (default `LAYOUT_RETRIES`). */
  layoutRetries?: number;
  seed?: number;
  maxRetries?: number;
  maxGenerationMs?: number;
};

type StageRunConfig = {
  /** A deep room (`DEEP_ROOM_MIN_LEVEL` tree steps or more from room A). */
  deep: boolean;
  /** The density multiplier applied to a deep room's bombs. */
  densityScale: number;
  /** The stage whose parameters the retry search uses (the structure's size after a fallback: stage `n - 1`). */
  loopStageNo: number;
  /** The stage whose parameters the last-resort fallback uses. */
  fallbackStageNo: number;
  seed: number;
  startedAt: number;
  maxRetries: number;
  maxGenerationMs: number;
};

/** The anchors (start, goal and second goal/door) of a room made again with the same start, doors and down-stairs. */
const anchorsOfStage = (stage: Stage, options: GenerateOptions | undefined): NonNullable<RoomOptions['anchors']> => {
  const role = options?.role ?? 'A';
  const exits = options?.exits ?? [];
  const goal2 = role === 'C' && exits.length > 1 ? stage.doors?.[2]?.cell : undefined;
  return {
    start: { ...stage.start },
    goal: { ...stage.goal },
    ...(goal2 ? { goal2: { ...goal2 } } : {})
  };
};

const generateStageWith = (stageNo: number, options: GenerateOptions | undefined, config: StageRunConfig): Stage => {
  const { maxRetries, maxGenerationMs, seed: baseSeed, startedAt } = config;
  const role = options?.role ?? 'A';
  const floor = floorHeadings(baseSeed, stageNo);
  const heading = options?.heading ?? floor.headings[0];
  const roomOptions: RoomOptions = role === 'A'
    ? { heading2: options?.heading2 ?? floor.headings[1] }
    : {
      withDown: options?.withDown ?? true,
      ...(options?.exits ? { exits: options.exits } : {}),
      ...(options?.anchors ? { anchors: options.anchors } : {}),
      ...(options?.extraDoors ? { extraDoors: options.extraDoors } : {})
    };
  const altStarts = options?.altStarts ?? [];
  const rng = createRng(baseSeed + stageNo * STAGE_SEED_STRIDE);

  // A deep room (the floor's tree decides) is bigger and aims one step deeper; room A is always square.
  const deep = config.deep;
  const aspect: RoomAspect = role === 'A' ? SQUARE : (options?.aspect ?? SQUARE);
  let depthTarget = roomParams(stageNo, deep, aspect).depthTarget;
  let bombPenalty = 0;
  let retries = 0;

  // The fallback when a limit is hit: a solvable candidate (from every start) beats any depth; then the deepest wins,
  // and the first of equal ones stays.
  let bestStage: Stage | null = null;
  let bestSolvable = false;
  let bestDepth = -1;

  while (retries < maxRetries) {
    retries += 1;

    const params = stageParamsWithDensity(config.loopStageNo, depthTarget, deep, aspect, config.densityScale);
    params.stageNo = stageNo;
    params.bombCount = Math.max(1, params.bombCount - bombPenalty);

    const stage = createRandomStage(params, rng, role, heading, roomOptions);
    const analysis = analyzeSolvability(stage);

    // The other doors cost a solver run each: check them only if the candidate could be accepted or kept as solvable.
    const solvable: boolean =
      analysis.solvable &&
      (analysis.depth >= depthTarget || !bestSolvable || analysis.depth > bestDepth) &&
      altStarts.every((alt) => analyzeSolvability({ ...stage, start: alt }).solvable);
    const accepted = solvable && analysis.depth >= depthTarget;
    const better = solvable === bestSolvable ? analysis.depth > bestDepth : solvable;

    if (accepted || better) {
      stage.generation.solverDepth = analysis.depth;
      stage.generation.depthTarget = depthTarget;
      stage.generation.retries = retries;
      stage.generation.generationMs = Date.now() - startedAt;
    }

    if (accepted) {
      return stage;
    }

    if (better) {
      bestStage = stage;
      bestSolvable = solvable;
      bestDepth = analysis.depth;
    }

    if (retries % 250 === 0) {
      depthTarget = Math.max(1, depthTarget - 1);
      if (depthTarget === 1) {
        bombPenalty += 1;
      }
    }

    if (Date.now() - startedAt >= maxGenerationMs) {
      break;
    }
  }

  if (bestStage) {
    return bestStage;
  }

  const fallbackParams = stageParamsWithDensity(config.fallbackStageNo, 1, deep, aspect, config.densityScale);
  fallbackParams.stageNo = stageNo;
  const fallback = createRandomStage(fallbackParams, rng, role, heading, roomOptions);
  fallback.generation.retries = retries;
  fallback.generation.depthTarget = 1;
  fallback.generation.generationMs = Date.now() - startedAt;
  fallback.generation.solverDepth = 1;

  return fallback;
};

export const generateStage = (stageNo: number, options?: GenerateOptions): Stage => {
  const startedAt = Date.now();
  const role = options?.role ?? 'A';
  const deep = role !== 'A' && (options?.deep ?? false);
  const maxRetries = options?.maxRetries ?? 1000;
  const maxGenerationMs = options?.maxGenerationMs ?? 1500;
  const seed = options?.seed ?? Date.now();

  if (!deep) {
    return generateStageWith(stageNo, options, {
      deep: false,
      densityScale: 1,
      loopStageNo: stageNo,
      fallbackStageNo: Math.max(1, stageNo - 1),
      seed,
      startedAt,
      maxRetries,
      maxGenerationMs
    });
  }

  // A deep room's board changes with the density multiplier (docs/spec/rooms-and-floors.md "部屋の難しさ"), which
  // also changes its doors and so the floor's placement. Its size and doors are drawn as before the multiplier
  // (baseline density), then its bombs are placed again with the multiplier on the same anchors (the room made again
  // with the same start, doors and down-stairs) so that the floor's layout, its rebuilds and rerolls and room A stay
  // the same.
  const structure = generateStageWith(stageNo, options, {
    deep: true,
    densityScale: 1,
    loopStageNo: stageNo,
    fallbackStageNo: Math.max(1, stageNo - 1),
    seed,
    startedAt,
    maxRetries,
    maxGenerationMs
  });
  const aspect = options?.aspect ?? SQUARE;
  const full = roomParams(stageNo, true, aspect);
  const loopStageNo = structure.width === full.width && structure.height === full.height ? stageNo : Math.max(1, stageNo - 1);
  return generateStageWith(stageNo, { ...options, anchors: anchorsOfStage(structure, options) }, {
    deep: true,
    densityScale: DEEP_ROOM_DENSITY_SCALE,
    loopStageNo,
    fallbackStageNo: loopStageNo,
    seed,
    startedAt,
    maxRetries,
    maxGenerationMs
  });
};

/** One floor: a tree of rooms (A: up-stairs and two exits; the others: an entry and 0-2 exits; one leaf holds ▼). */
export type Floor = {
  stageNo: number;
  rooms: Stage[];
  /** The leaf room that holds the down-stairs. */
  downRoom: number;
  /** Where the rooms and the corridors sit on the floor's grid. */
  layout: FloorMap;
  /** Which doors the corridors join and which room the player starts in. */
  graph: FloorGraph;
  /** The tree the rooms were made from (parents, children, exit walls). */
  tree: FloorTree;
  /** How many straight cells each tree corridor was lengthened by (0 = the plain shape; loops are not lengthened and have no entry). */
  extensions: number[];
  /** How many times a parent and child were made again, and how many times the whole floor was drawn again. */
  rebuilds: number;
  rerolls: number;
  /** The loops placed after the tree (docs/spec/rooms-and-floors.md "輪"), in the order of the corridors after the tree's. */
  loops: PlacedLoop[];
};

export type FloorOptions = Omit<
  GenerateOptions,
  'role' | 'heading' | 'heading2' | 'withDown' | 'deep' | 'exits' | 'anchors' | 'extraDoors' | 'altStarts' | 'aspect'
> & {
  /** How many times a parent and child may be made again when a corridor cannot be placed (default `LAYOUT_REBUILDS`). */
  layoutRebuilds?: number;
  /** Number of rooms (default `roomCountFor(stageNo)`: 4-8 by floor). */
  roomCount?: number;
  /** The most straight cells a corridor may be lengthened by (default `MAX_CORRIDOR_EXTENSION`). */
  maxExtension?: number;
  /** How many times a floor that cannot be placed is drawn again before the relaxed tries (default 100). */
  rerollLimit?: number;
  /** The most loops a floor gets (default `LOOP_COUNT_MAX`; 0: a plain tree). */
  maxLoops?: number;
  /** Force this aspect on every room other than A (the dev `?aspect=`; default: each room's own aspect from the seed). */
  aspect?: RoomAspect;
};

type FloorTry = Floor | null;

/**
 * One try of a floor from `seed` (docs/spec/rooms-and-floors.md "フロアの生成"): the tree, the rooms in index order
 * (each from its own seed), the corridors laid out in order; a corridor that cannot be placed makes its parent and
 * child again with the exit on another wall (at most `LayoutRebuilds` times). `null`: the floor has to be drawn again.
 */
const tryFloor = (stageNo: number, seed: number, options: FloorOptions | undefined): FloorTry => {
  const roomCount = options?.roomCount ?? roomCountFor(stageNo);
  const maxExtension = options?.maxExtension ?? MAX_CORRIDOR_EXTENSION;
  const layoutRetries = options?.layoutRetries ?? LAYOUT_RETRIES;
  const tree = buildFloorTree(createRng(seed + stageNo * STAGE_SEED_STRIDE + HEADING_SEED_OFFSET), roomCount);
  const childOrder = (room: number): number => tree.children[tree.parent[room]].indexOf(room);
  const levels = roomLevels(tree.parent);

  const make = (room: number, again?: Pick<GenerateOptions, 'anchors' | 'extraDoors' | 'altStarts'>): Stage => {
    const aspect = options?.aspect ?? roomAspectFor(seed, stageNo, room);
    const extra: Partial<GenerateOptions> = { ...again, deep: levels[room] >= DEEP_ROOM_MIN_LEVEL, aspect };
    let role: RoomRole;
    let heading: Heading;
    if (room === 0) {
      role = 'A';
      heading = tree.exitHeadings[0][0];
      extra.heading2 = tree.exitHeadings[0][1];
    } else {
      heading = tree.exitHeadings[tree.parent[room]][childOrder(room)];
      if (tree.children[room].length === 0) {
        role = 'B';
        extra.withDown = room === tree.downRoom;
      } else {
        role = 'C';
        extra.exits = tree.exitHeadings[room];
      }
    }
    const roomSeed = seed + roomSeedOffset(room) + (again ? REMADE_ROOM_SEED_OFFSET : 0);
    return generateStage(stageNo, { ...options, seed: roomSeed, role, heading, ...extra });
  };

  const rooms: Stage[] = Array.from({ length: roomCount }, (_, room) => make(room));
  const corridors = Array.from({ length: roomCount - 1 }, (_, j) => {
    const child = j + 1;
    const parent = tree.parent[child];
    const exit = childOrder(child);
    return { from: { room: parent, door: parent === 0 ? exit : 1 + exit }, to: { room: child, door: 0 } };
  });
  const graph: FloorGraph = { startRoom: 0, corridors };
  const corridorRng = createRng(seed + stageNo * STAGE_SEED_STRIDE + CORRIDOR_SEED_OFFSET);
  const layoutRebuilds = options?.layoutRebuilds ?? LAYOUT_REBUILDS;
  // Step 6: every corridor's base shape, in corridor order, once (a rebuild keeps them; redraws continue the stream).
  const baseShapes = corridors.map(() => corridorShape(corridorRng));

  for (let rebuilds = 0; ; rebuilds += 1) {
    const placed = rooms.map((room) => ({ width: room.width, height: room.height, doors: roomDoors(room) }));
    const result = layoutTree(placed, graph, baseShapes, () => corridorShape(corridorRng), maxExtension, layoutRetries);
    if (result.ok) {
      const layout: FloorMap = {
        headings: [tree.exitHeadings[0][0], tree.exitHeadings[0][1]],
        ...result.placement
      };
      const loopRng = createRng(seed + stageNo * STAGE_SEED_STRIDE + LOOP_SEED_OFFSET);
      const looped = placeLoops(placed, result.placement, graph, loopRng, options?.maxLoops);
      if (looped.loops.length > 0) {
        // A room with a loop door, or one the player may enter through more than one door, gets its bombs again:
        // same start, doors and down-stairs, the loop doors bomb-free, solvable from every door it may be entered by.
        for (let room = 1; room < rooms.length; room += 1) {
          const enterable = enterableDoors(looped.graph, room);
          const extraDoors: StageDoor[] = looped.rooms[room].doors.slice(rooms[room].doors?.length ?? 0);
          if (extraDoors.length === 0 && enterable.length < 2) {
            continue;
          }
          const own = rooms[room];
          const goal2 = own.doors?.[2]?.cell;
          const altStarts: Position[] = enterable
            .filter((door) => door !== 0)
            .map((door) => looped.rooms[room].doors[door].cell);
          rooms[room] = make(room, {
            anchors: { start: own.start, goal: own.goal, ...(goal2 ? { goal2 } : {}) },
            extraDoors,
            altStarts
          });
        }
      }
      // A room other than A is closed until the player comes in (through whichever door): the door they arrive
      // at opens it (docs/spec/rooms-and-floors.md "扉のマスに出たとき").
      for (const room of rooms.slice(1)) {
        for (const cell of room.cells) {
          cell.revealed = false;
        }
      }
      return {
        stageNo,
        rooms,
        downRoom: tree.downRoom,
        layout: { ...layout, ...looped.placement },
        graph: looped.graph,
        tree,
        extensions: result.extensions,
        rebuilds,
        rerolls: 0,
        loops: looped.loops
      };
    }
    if (rebuilds >= layoutRebuilds) {
      return null;
    }
    // The exit of the failed child's parent goes to the next wall that is free (right, down, left, up order).
    const child = result.failedCorridor + 1;
    const parent = tree.parent[child];
    const exit = childOrder(child);
    const entry = entryHeadingOf(tree, parent);
    const used = new Set<Heading>(tree.exitHeadings[parent].filter((_, i) => i !== exit));
    if (entry) {
      used.add(entry);
    }
    const own = new Set(tree.exitHeadings[child]);
    const current = HEADINGS.indexOf(tree.exitHeadings[parent][exit]);
    let next: Heading | undefined;
    for (let step = 1; step < HEADINGS.length && !next; step += 1) {
      const candidate = HEADINGS[(current + step) % HEADINGS.length];
      const opposite = oppositeHeading(candidate);
      if (!used.has(candidate) && !own.has(opposite)) {
        next = candidate;
      }
    }
    if (!next) {
      return null;
    }
    tree.exitHeadings[parent][exit] = next;
    rooms[parent] = make(parent);
    rooms[child] = make(child);
  }
};

/**
 * The rooms of a floor and how they sit (docs/spec/rooms-and-floors.md). A floor that cannot be placed even after
 * rebuilding is drawn again from a derived seed.
 */
export const generateFloor = (stageNo: number, options?: FloorOptions): Floor => {
  const baseSeed = options?.seed ?? Date.now();
  const limit = options?.rerollLimit ?? FLOOR_REROLL_LIMIT;
  for (let reroll = 0; reroll < limit; reroll += 1) {
    const floor = tryFloor(stageNo, baseSeed + reroll * FLOOR_REROLL_STRIDE, options);
    if (floor) {
      return { ...floor, rerolls: reroll };
    }
  }
  // Practically unreachable: keep drawing from further seeds with no practical cap on how far a corridor may be
  // lengthened and more rebuilds; only the end of that (never seen) is an error.
  const relaxed = { ...options, maxExtension: 400, layoutRebuilds: 100 };
  for (let reroll = limit; reroll < limit + FLOOR_REROLL_LIMIT; reroll += 1) {
    const floor = tryFloor(stageNo, baseSeed + reroll * FLOOR_REROLL_STRIDE, relaxed);
    if (floor) {
      return { ...floor, rerolls: reroll };
    }
  }
  throw new Error('The floor could not be placed.');
};
