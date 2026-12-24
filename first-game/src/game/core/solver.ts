import { indexOf, neighbors8 } from './board';
import type { SolvabilityResult, Stage } from './types';

export type LogicalAnalysis = {
  knownBombs: Set<number>;
  knownSafe: Set<number>;
};

export const analyzeSolvability = (stage: Stage): SolvabilityResult => {
  const width = stage.width;
  const height = stage.height;
  const cells = stage.cells;
  const cellCount = width * height;
  const revealed = new Uint8Array(cellCount);
  const knownBomb = new Uint8Array(cellCount);

  // BFS zero-cascade reveal from a given cell index (simulates actual gameplay).
  const revealFrom = (startIdx: number, out: number[]): void => {
    const queue: number[] = [startIdx];
    let head = 0;
    while (head < queue.length) {
      const idx = queue[head];
      head += 1;
      const cell = cells[idx];
      if (cell.hasBomb || revealed[idx]) {
        continue;
      }
      revealed[idx] = 1;
      out.push(idx);
      if (cell.hint === 0) {
        const y = (idx / width) | 0;
        const x = idx - y * width;
        const y0 = y > 0 ? y - 1 : y;
        const y1 = y + 1 < height ? y + 1 : y;
        const x0 = x > 0 ? x - 1 : x;
        const x1 = x + 1 < width ? x + 1 : x;
        for (let ny = y0; ny <= y1; ny += 1) {
          const row = ny * width;
          for (let nx = x0; nx <= x1; nx += 1) {
            if (ny !== y || nx !== x) {
              queue.push(row + nx);
            }
          }
        }
      }
    }
  };

  // Simulate: start from the start position only
  let wave: number[] = [];
  revealFrom(indexOf(stage, stage.start), wave);

  let changed = true;
  let depth = 0;
  let decidedBombs = 0;

  // A cell only needs another look when it, a neighbor's revealed state, or a neighbor's bomb state changed.
  const seenWave = new Int32Array(cellCount);
  const inNext = new Uint8Array(cellCount);
  const heap: number[] = [];
  const undecided: number[] = [];

  const heapPush = (value: number): void => {
    let i = heap.length;
    heap.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent] <= value) {
        break;
      }
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = value;
  };

  const heapPop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      let i = 0;
      const len = heap.length;
      for (;;) {
        const left = 2 * i + 1;
        if (left >= len) {
          break;
        }
        const right = left + 1;
        const child = right < len && heap[right] < heap[left] ? right : left;
        if (heap[child] >= last) {
          break;
        }
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = last;
    }

    return top;
  };

  while (changed) {
    changed = false;
    depth += 1;

    heap.length = 0;
    for (const idx of wave) {
      if (seenWave[idx] !== depth) {
        seenWave[idx] = depth;
        heapPush(idx);
      }
    }

    const nextWave: number[] = [];
    const addNext = (idx: number): void => {
      if (!inNext[idx]) {
        inNext[idx] = 1;
        nextWave.push(idx);
      }
    };

    const newlySafe: number[] = [];

    while (heap.length > 0) {
      const idx = heapPop();
      if (!revealed[idx] || cells[idx].hasBomb) {
        continue;
      }
      const cell = cells[idx];
      const y = (idx / width) | 0;
      const x = idx - y * width;
      const y0 = y > 0 ? y - 1 : y;
      const y1 = y + 1 < height ? y + 1 : y;
      const x0 = x > 0 ? x - 1 : x;
      const x1 = x + 1 < width ? x + 1 : x;

      let bombsKnown = 0;
      undecided.length = 0;
      for (let ny = y0; ny <= y1; ny += 1) {
        const row = ny * width;
        for (let nx = x0; nx <= x1; nx += 1) {
          if (ny === y && nx === x) {
            continue;
          }
          const nIdx = row + nx;
          if (knownBomb[nIdx]) {
            bombsKnown += 1;
          } else if (!revealed[nIdx]) {
            undecided.push(nIdx);
          }
        }
      }

      const bombsNeeded = cell.hint - bombsKnown;
      if (bombsNeeded < 0) {
        continue;
      }

      if (bombsNeeded === 0) {
        for (const nIdx of undecided) {
          newlySafe.push(nIdx);
        }
      }

      if (bombsNeeded === undecided.length && bombsNeeded > 0) {
        for (const nIdx of undecided) {
          if (!knownBomb[nIdx]) {
            knownBomb[nIdx] = 1;
            decidedBombs += 1;
            changed = true;
            // Neighbors of the new bomb may deduce something: later cells this wave, earlier cells next wave.
            const by = (nIdx / width) | 0;
            const bx = nIdx - by * width;
            const by0 = by > 0 ? by - 1 : by;
            const by1 = by + 1 < height ? by + 1 : by;
            const bx0 = bx > 0 ? bx - 1 : bx;
            const bx1 = bx + 1 < width ? bx + 1 : bx;
            for (let ny = by0; ny <= by1; ny += 1) {
              const row = ny * width;
              for (let nx = bx0; nx <= bx1; nx += 1) {
                if (ny === by && nx === bx) {
                  continue;
                }
                const m = row + nx;
                if (!revealed[m]) {
                  continue;
                }
                if (m > idx) {
                  if (seenWave[m] !== depth) {
                    seenWave[m] = depth;
                    heapPush(m);
                  }
                } else {
                  addNext(m);
                }
              }
            }
          }
        }
      }
    }

    // Reveal all logically safe cells and cascade zeros
    const justRevealed: number[] = [];
    for (const nIdx of newlySafe) {
      if (!revealed[nIdx] && !knownBomb[nIdx]) {
        revealFrom(nIdx, justRevealed);
        changed = true;
      }
    }
    for (const idx of justRevealed) {
      addNext(idx);
      const y = (idx / width) | 0;
      const x = idx - y * width;
      const y0 = y > 0 ? y - 1 : y;
      const y1 = y + 1 < height ? y + 1 : y;
      const x0 = x > 0 ? x - 1 : x;
      const x1 = x + 1 < width ? x + 1 : x;
      for (let ny = y0; ny <= y1; ny += 1) {
        const row = ny * width;
        for (let nx = x0; nx <= x1; nx += 1) {
          if (ny === y && nx === x) {
            continue;
          }
          const nIdx = row + nx;
          if (revealed[nIdx]) {
            addNext(nIdx);
          }
        }
      }
    }

    if (depth > cellCount) {
      break;
    }
    for (const idx of nextWave) {
      inNext[idx] = 0;
    }
    wave = nextWave;
  }

  let totalBombs = 0;
  for (const cell of cells) {
    if (cell.hasBomb) {
      totalBombs += 1;
    }
  }

  return {
    solvable: decidedBombs === totalBombs,
    depth: Math.max(1, depth - 1),
    decidedBombs
  };
};

/**
 * 現在のゲーム状態（開示済みマスのヒントのみ）から、論理的に確定できるマスを返す。
 * ゲームオーバー時のヒント表示などに使用する。
 */
export const analyzeCurrentState = (stage: Stage): LogicalAnalysis => {
  const knownBomb = new Set<number>();
  const knownSafe = new Set<number>();

  let changed = true;
  let iterations = 0;

  while (changed) {
    changed = false;
    iterations += 1;

    for (let y = 0; y < stage.height; y += 1) {
      for (let x = 0; x < stage.width; x += 1) {
        const pos = { x, y };
        const cell = stage.cells[indexOf(stage, pos)];

        // 開示済みかつ非爆弾マスのヒントのみを制約として使用する
        if (!cell.revealed || cell.hasBomb) {
          continue;
        }

        const neighbors = neighbors8(stage, pos);
        let bombKnown = 0;
        const undecided: number[] = [];

        for (const n of neighbors) {
          const nIdx = indexOf(stage, n);
          const nCell = stage.cells[nIdx];

          if (nCell.revealed && !nCell.hasBomb) {
            // 開示済み安全マス → スキップ
          } else if (knownBomb.has(nIdx)) {
            bombKnown += 1;
          } else if (knownSafe.has(nIdx)) {
            // 既に安全確定 → スキップ
          } else {
            undecided.push(nIdx);
          }
        }

        const bombsNeeded = cell.hint - bombKnown;
        if (bombsNeeded < 0) {
          continue;
        }

        if (bombsNeeded === 0) {
          for (const nIdx of undecided) {
            if (!knownSafe.has(nIdx)) {
              knownSafe.add(nIdx);
              changed = true;
            }
          }
        }

        if (bombsNeeded === undecided.length && bombsNeeded > 0) {
          for (const nIdx of undecided) {
            if (!knownBomb.has(nIdx)) {
              knownBomb.add(nIdx);
              changed = true;
            }
          }
        }
      }
    }

    if (iterations > stage.width * stage.height) {
      break;
    }
  }

  return { knownBombs: knownBomb, knownSafe: knownSafe };
};
