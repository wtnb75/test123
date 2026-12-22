// Measures how reliable the floor generator is at high stages (docs/spec/rooms-and-floors.md "測定").
// Not a test: it is slow (stages 50+ always hit the generation time limit) and runs outside `core/`'s tests.
// The same harness is meant to be reused to compare a faster generator.
//
// Run time: from stage 40 on one floor takes about 7-8 s, so 50 seeds of one stage take several minutes and the
// default five stages in one process take over 30 minutes. Run one process per stage in parallel instead
// (`--stages 100`, `--stages 70`, ...). The numbers depend on the 1500 ms limit, so compare runs only under the same
// conditions (machine, number of parallel processes).
//
// Usage (from first-game/):
//   npm run measure:generator -- [--stages 30,40,50,70,100] [--seeds 50] [--first-seed 1] [--json]
//
// For each stage it generates `--seeds` floors (seeds first-seed .. first-seed + seeds - 1, `generateFloor` with the
// default options) and prints:
//   - the share of floors whose every room is solvable by deduction (from the room's start and from every door it
//     may be entered through, the same condition the generator checks) and the share of rooms that are;
//   - the share of rooms that hit the generation limit (1000 tries or 1500 ms): the generator then returns its
//     deepest solvable candidate, or, when none is solvable, its deepest candidate (not solvable). A room returned early satisfies the
//     generator's own acceptance (solvable from every start and depth >= target), so a room that fails it is
//     a limit fallback; `limit but solvable` counts those that happen to be solvable anyway;
//   - the generation time of a floor (median / 95th percentile / max) and of the rooms that were accepted early.
//     `generation.generationMs` of a limit room is the time of its best candidate, not the real time (>= 1500 ms
//     or 1000 tries), so those rooms are not mixed into the room time;
//   - the same for deep rooms (the +1 size rooms), for floors with a loop, and the share of floors that rebuilt
//     a parent and child or drew the whole floor again.
import { createServer } from 'vite';

const argValue = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};

const stages = argValue('stages', '30,40,50,70,100').split(',').map(Number);
const seedCount = Number(argValue('seeds', '50'));
const firstSeed = Number(argValue('first-seed', '1'));
if (stages.some((s) => !Number.isInteger(s) || s < 1) || !Number.isInteger(seedCount) || seedCount < 1 || !Number.isInteger(firstSeed)) {
  console.error('Invalid --stages (comma-separated positive integers), --seeds (positive integer) or --first-seed (integer).');
  process.exit(1);
}
const asJson = process.argv.includes('--json');

const percentile = (values, p) => {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
};

const share = (count, total) => (total === 0 ? 0 : (100 * count) / total);

const summarize = (values) => ({
  median: percentile(values, 50),
  p95: percentile(values, 95),
  max: values.length === 0 ? 0 : Math.max(...values)
});

const server = await createServer({
  configFile: false,
  logLevel: 'silent',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }
});

try {
  const { generateFloor } = await server.ssrLoadModule('/src/game/core/generator.ts');
  const { analyzeSolvability } = await server.ssrLoadModule('/src/game/core/solver.ts');
  const { enterableDoors } = await server.ssrLoadModule('/src/game/core/floorLoops.ts');
  const { roomLevels, DEEP_ROOM_MIN_LEVEL } = await server.ssrLoadModule('/src/game/core/floorTree.ts');

  const roomSolvable = (floor, index) => {
    const room = floor.rooms[index];
    const alts = enterableDoors(floor.graph, index)
      .filter((door) => door !== 0)
      .map((door) => room.doors[door].cell);
    return (
      analyzeSolvability(room).solvable &&
      alts.every((alt) => analyzeSolvability({ ...room, start: alt }).solvable)
    );
  };

  const results = [];
  for (const stageNo of stages) {
    const floorMs = [];
    const roomMs = [];
    const deepMs = [];
    let floorsSolvable = 0;
    let floorsHitLimit = 0;
    let floorsWithLoop = 0;
    let floorsWithLoopSolvable = 0;
    let floorsRebuilt = 0;
    let floorsRerolled = 0;
    let rooms = 0;
    let roomsSolvable = 0;
    let roomsHitLimit = 0;
    let roomsHitSolvable = 0;
    let deepRooms = 0;
    let deepSolvable = 0;
    let deepHitLimit = 0;

    for (let seed = firstSeed; seed < firstSeed + seedCount; seed += 1) {
      const startedAt = performance.now();
      const floor = generateFloor(stageNo, { seed });
      floorMs.push(performance.now() - startedAt);

      const levels = roomLevels(floor.tree.parent);
      let allSolvable = true;
      let anyHit = false;
      floor.rooms.forEach((room, index) => {
        const solvable = roomSolvable(floor, index);
        const hit = !(solvable && room.generation.solverDepth >= room.generation.depthTarget);
        const deep = levels[index] >= DEEP_ROOM_MIN_LEVEL;
        rooms += 1;
        roomsSolvable += solvable ? 1 : 0;
        roomsHitLimit += hit ? 1 : 0;
        roomsHitSolvable += hit && solvable ? 1 : 0;
        if (!hit) {
          roomMs.push(room.generation.generationMs);
        }
        if (deep) {
          deepRooms += 1;
          deepSolvable += solvable ? 1 : 0;
          deepHitLimit += hit ? 1 : 0;
          if (!hit) {
            deepMs.push(room.generation.generationMs);
          }
        }
        allSolvable = allSolvable && solvable;
        anyHit = anyHit || hit;
      });
      floorsSolvable += allSolvable ? 1 : 0;
      floorsHitLimit += anyHit ? 1 : 0;
      if (floor.loops.length > 0) {
        floorsWithLoop += 1;
        floorsWithLoopSolvable += allSolvable ? 1 : 0;
      }
      floorsRebuilt += floor.rebuilds > 0 ? 1 : 0;
      floorsRerolled += floor.rerolls > 0 ? 1 : 0;
    }

    results.push({
      stage: stageNo,
      floors: seedCount,
      floorsSolvablePct: share(floorsSolvable, seedCount),
      floorsHitLimitPct: share(floorsHitLimit, seedCount),
      roomsSolvablePct: share(roomsSolvable, rooms),
      roomsHitLimitPct: share(roomsHitLimit, rooms),
      roomsHitSolvablePct: share(roomsHitSolvable, rooms),
      acceptedRooms: roomMs.length,
      deepRooms,
      deepSolvablePct: share(deepSolvable, deepRooms),
      deepHitLimitPct: share(deepHitLimit, deepRooms),
      floorsWithLoop,
      floorsWithLoopSolvablePct: share(floorsWithLoopSolvable, floorsWithLoop),
      floorsRebuiltPct: share(floorsRebuilt, seedCount),
      floorsRerolledPct: share(floorsRerolled, seedCount),
      floorMs: summarize(floorMs),
      roomMs: summarize(roomMs),
      deepRoomMs: summarize(deepMs)
    });
  }

  if (asJson) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    const pct = (value) => `${value.toFixed(0)}%`;
    const ms = (s) => `${s.median.toFixed(0)} / ${s.p95.toFixed(0)} / ${s.max.toFixed(0)}`;
    for (const r of results) {
      console.log(`stage ${r.stage} (${r.floors} floors, seeds ${firstSeed}-${firstSeed + seedCount - 1})`);
      console.log(`  floors solvable: ${pct(r.floorsSolvablePct)}  floors that hit the limit: ${pct(r.floorsHitLimitPct)}`);
      console.log(`  rooms solvable: ${pct(r.roomsSolvablePct)}  rooms that hit the limit: ${pct(r.roomsHitLimitPct)} (limit but solvable: ${pct(r.roomsHitSolvablePct)})`);
      console.log(
        `  deep rooms (${r.deepRooms}): solvable ${pct(r.deepSolvablePct)}, hit the limit ${pct(r.deepHitLimitPct)}, ` +
          `accepted time ms (median / p95 / max) ${ms(r.deepRoomMs)}`
      );
      console.log(`  floors with a loop (${r.floorsWithLoop}): solvable ${pct(r.floorsWithLoopSolvablePct)}`);
      console.log(`  floors that rebuilt a room pair: ${pct(r.floorsRebuiltPct)}  that drew the floor again: ${pct(r.floorsRerolledPct)}`);
      console.log(`  accepted room time ms (${r.acceptedRooms} rooms; median / p95 / max): ${ms(r.roomMs)}`);
      console.log(`  floor time ms (median / p95 / max): ${ms(r.floorMs)}`);
    }
  }
} finally {
  await server.close();
}
