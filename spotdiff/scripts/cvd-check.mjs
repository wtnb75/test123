// Measures how visible the colour-changing differences are under normal vision and simulated
// protanopia / deuteranopia / tritanopia (docs/spec/tone-diff.md). Measurement only: it changes no game value.
//
// For every (stage, vision kind, difference kind) it prints how many differences were measured, the median and
// 10th-percentile CIEDE2000 between the left and right shape colours, and the share of differences whose CIEDE2000
// is below HARD_TO_SEE_DELTA_E ("hard to see"). The colours are the fills the game draws (hslToHex).
//
// Usage (from spotdiff/):
//   npm run cvd-check -- [--date 20261231] [--first-set 1] [--sets 300] [--stages 1,2,3,4,5]
//
// With the fixed defaults (date 20261231, sets 1-300, stages 1-5) the output is reproducible.
import { createServer } from 'vite';

// CIEDE2000 below which a difference is counted as hard to see. See docs/spec/tone-diff.md for the rationale.
const HARD_TO_SEE_DELTA_E = 5;

// Only the differences that change a shape's fill colour: the other kinds keep both fills identical and are found by
// shape, position, size or pattern rather than by colour.
const MEASURED_KINDS = ['color', 'tone', 'sat'];

const argValue = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
};

const date = Number(argValue('date', '20261231'));
const firstSet = Number(argValue('first-set', '1'));
const setCount = Number(argValue('sets', '300'));
const stages = argValue('stages', '1,2,3,4,5').split(',').map(Number);
const valid = Number.isInteger(date) && Number.isInteger(firstSet) && Number.isInteger(setCount) && setCount >= 1;
const validStages =
  stages.length >= 1 &&
  stages.every((s) => Number.isInteger(s) && s >= 1 && s <= 5) &&
  new Set(stages).size === stages.length;
if (!valid || !validStages) {
  console.error('Invalid --date, --first-set, --sets (integers, sets >= 1) or --stages (comma-separated unique stage numbers 1-5).');
  process.exit(1);
}

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[Math.max(0, index)];
};

const server = await createServer({
  configFile: false,
  logLevel: 'silent',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { CVD_KINDS, hslToLab, deltaE2000 } = await server.ssrLoadModule('/src/game/logic/cvd.ts');
  const { makeStageFor } = await server.ssrLoadModule('/src/game/logic/set.ts');

  const values = new Map();
  const key = (stage, vision, kind) => `${stage}|${vision}|${kind}`;
  for (const stage of stages) {
    for (const vision of CVD_KINDS) {
      for (const kind of MEASURED_KINDS) values.set(key(stage, vision, kind), []);
    }
  }

  for (let setNo = firstSet; setNo < firstSet + setCount; setNo++) {
    const make = makeStageFor(date, setNo);
    for (const stage of stages) {
      const current = make(stage);
      for (const diff of current.diffs) {
        if (!MEASURED_KINDS.includes(diff.kind)) continue;
        const left = current.left[diff.index];
        const right = current.right[diff.index];
        if (!left || !right) {
          throw new Error(`set ${setNo} stage ${stage}: ${diff.kind} difference has no shape on both sides`);
        }
        for (const vision of CVD_KINDS) {
          const a = hslToLab(left.hue, left.sat, left.light, vision);
          const b = hslToLab(right.hue, right.sat, right.light, vision);
          values.get(key(stage, vision, diff.kind)).push(deltaE2000(a, b));
        }
      }
    }
  }

  console.log(`date ${date}, sets ${firstSet}-${firstSet + setCount - 1} (${setCount} sets), stages ${stages.join(', ')}`);
  console.log(`CIEDE2000 (D65, simulated in linear sRGB); hard to see: CIEDE2000 < ${HARD_TO_SEE_DELTA_E.toFixed(1)}`);
  console.log('stage  vision   kind   n     median  p10     hard to see');
  for (const stage of stages) {
    for (const vision of CVD_KINDS) {
      for (const kind of MEASURED_KINDS) {
        const list = values.get(key(stage, vision, kind));
        if (list.length === 0) {
          console.log(`${String(stage).padEnd(6)} ${vision.padEnd(8)} ${kind.padEnd(6)} 0     -       -       -`);
          continue;
        }
        const median = percentile(list, 50);
        const p10 = percentile(list, 10);
        const hard = (100 * list.filter((v) => v < HARD_TO_SEE_DELTA_E).length) / list.length;
        console.log(
          `${String(stage).padEnd(6)} ${vision.padEnd(8)} ${kind.padEnd(6)} ${String(list.length).padEnd(5)} ` +
            `${median.toFixed(2).padEnd(7)} ${p10.toFixed(2).padEnd(7)} ${hard.toFixed(1)}%`,
        );
      }
    }
  }
} finally {
  await server.close();
}
