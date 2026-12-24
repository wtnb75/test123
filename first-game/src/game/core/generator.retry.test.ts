import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateStage, stageParams } from './generator';
import { analyzeSolvability } from './solver';
import type { Position } from './types';

vi.mock('./solver', () => ({ analyzeSolvability: vi.fn() }));

const countBombs = (stage: { cells: { hasBomb: boolean }[] }): number =>
  stage.cells.filter((cell) => cell.hasBomb).length;

describe('generateStage retry policy', () => {
  beforeEach(() => {
    vi.mocked(analyzeSolvability).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the first solvable stage that reaches the depth target', () => {
    vi.mocked(analyzeSolvability).mockReturnValue({ solvable: true, depth: 4, decidedBombs: 0 });

    const stage = generateStage(6, { seed: 7, maxRetries: 50 });

    expect(analyzeSolvability).toHaveBeenCalledTimes(1);
    expect(stage.generation).toMatchObject({ retries: 1, solverDepth: 4, depthTarget: 3 });
  });

  it('lowers the depth target every 250 retries and then removes one bomb per further 250 retries', () => {
    let depth = 0;
    vi.mocked(analyzeSolvability).mockImplementation(() => {
      depth += 1;
      // Strictly increasing depth makes the latest stage the "best" one, and it is never solvable.
      return { solvable: false, depth, decidedBombs: 0 };
    });

    const stage = generateStage(6, { seed: 7, maxRetries: 800, maxGenerationMs: 1_000_000 });

    // depthTarget: 3 -> 2 (retry 250) -> 1 (retry 500, first bomb removed) -> stays 1 (retry 750, second bomb removed)
    expect(stage.generation).toMatchObject({ retries: 800, depthTarget: 1, solverDepth: 800 });
    expect(countBombs(stage)).toBe(stageParams(6, 1).bombCount - 2);
  });

  it('keeps the best-scoring stage when no candidate is solvable', () => {
    vi.mocked(analyzeSolvability)
      .mockReturnValueOnce({ solvable: false, depth: 2, decidedBombs: 0 })
      .mockReturnValueOnce({ solvable: false, depth: 5, decidedBombs: 0 })
      .mockReturnValue({ solvable: false, depth: 3, decidedBombs: 0 });

    const stage = generateStage(1, { seed: 7, maxRetries: 10, maxGenerationMs: 1_000_000 });

    expect(analyzeSolvability).toHaveBeenCalledTimes(10);
    expect(stage.generation).toMatchObject({ retries: 2, solverDepth: 5 });
  });

  type Candidate = {
    solvable: boolean;
    depth: number;
    /** Solvability from each of the other doors, in `altStarts` order (default: solvable). */
    alts?: boolean[];
  };

  /** Scripts the solver: a call from the stage's own start takes the next candidate; an alternative start reads its `alts`. */
  const scriptSolver = (candidates: Candidate[], altStarts: Position[] = []): void => {
    let index = -1;
    vi.mocked(analyzeSolvability).mockImplementation((stage) => {
      const alt = altStarts.indexOf(stage.start);
      if (alt === -1) {
        index += 1;
      }
      const { solvable, depth, alts } = candidates[index];
      return { solvable: alt === -1 ? solvable : (alts?.[alt] ?? true), depth, decidedBombs: 0 };
    });
  };

  // Stage 6 aims at depth 3, so candidates shallower than that are never accepted early.
  const generateToLimit = (candidates: Candidate[], altStarts: Position[] = []) => {
    scriptSolver(candidates, altStarts);
    return generateStage(6, {
      seed: 7,
      maxRetries: candidates.length,
      maxGenerationMs: 1_000_000,
      ...(altStarts.length > 0 ? { role: 'B' as const, altStarts } : {})
    });
  };

  it('prefers a shallow solvable candidate to a deeper unsolvable one found later', () => {
    const stage = generateToLimit([
      { solvable: true, depth: 1 },
      { solvable: false, depth: 5 }
    ]);

    expect(stage.generation).toMatchObject({ retries: 1, solverDepth: 1 });
  });

  it('prefers a shallow solvable candidate to a deeper unsolvable one found earlier', () => {
    const stage = generateToLimit([
      { solvable: false, depth: 5 },
      { solvable: true, depth: 1 }
    ]);

    expect(stage.generation).toMatchObject({ retries: 2, solverDepth: 1 });
  });

  it('takes the deepest solvable candidate, and the first one of equal depth', () => {
    const stage = generateToLimit([
      { solvable: true, depth: 1 },
      { solvable: true, depth: 2 },
      { solvable: true, depth: 2 },
      { solvable: true, depth: 1 }
    ]);

    expect(stage.generation).toMatchObject({ retries: 2, solverDepth: 2 });
  });

  it('takes the deepest candidate, and the first one of equal depth, when none is solvable', () => {
    const stage = generateToLimit([
      { solvable: false, depth: 2 },
      { solvable: false, depth: 4 },
      { solvable: false, depth: 4 }
    ]);

    expect(stage.generation).toMatchObject({ retries: 2, solverDepth: 4 });
  });

  it('prefers a remade room that is solvable from every door to deeper ones that fail from any of them', () => {
    const altStarts = [{ x: 0, y: 0 }, { x: 1, y: 0 }];

    const stage = generateToLimit(
      [
        { solvable: true, depth: 2, alts: [false, true] },
        { solvable: true, depth: 1 },
        { solvable: true, depth: 5, alts: [true, false] },
        { solvable: false, depth: 6 }
      ],
      altStarts
    );

    expect(stage.generation).toMatchObject({ retries: 2, solverDepth: 1 });
  });

  it('falls back to the deepest candidate when a remade room is never solvable from every door', () => {
    const altStarts = [{ x: 0, y: 0 }];

    const stage = generateToLimit(
      [
        { solvable: true, depth: 1, alts: [false] },
        { solvable: false, depth: 4 },
        { solvable: true, depth: 4, alts: [false] }
      ],
      altStarts
    );

    expect(stage.generation).toMatchObject({ retries: 2, solverDepth: 4 });
  });

  it('checks the other doors only for a candidate that could be accepted or become the best solvable one', () => {
    const altStarts = [{ x: 0, y: 0 }];

    generateToLimit(
      [
        { solvable: true, depth: 2 },
        { solvable: true, depth: 1 },
        { solvable: false, depth: 5 }
      ],
      altStarts
    );

    // Three starts of its own, plus the other door for the first candidate only.
    expect(analyzeSolvability).toHaveBeenCalledTimes(4);
  });

  it('accepts a later solvable candidate that meets the lowered target, though no deeper than the fallback held', () => {
    // Depth 2 is held while the target is 3; the target drops to 2 at retry 250, and retry 251 reaches it.
    const stage = generateToLimit([
      { solvable: true, depth: 2 },
      ...Array.from({ length: 249 }, () => ({ solvable: false, depth: 1 })),
      { solvable: true, depth: 2 }
    ]);

    expect(stage.generation).toMatchObject({ retries: 251, depthTarget: 2, solverDepth: 2 });
  });

  it('stops retrying once the generation time budget is spent', () => {
    let clock = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => {
      clock += 1;
      return clock;
    });
    vi.mocked(analyzeSolvability).mockReturnValue({ solvable: false, depth: 1, decidedBombs: 0 });

    const stage = generateStage(1, { seed: 7, maxRetries: 1000, maxGenerationMs: 5 });

    const attempts = vi.mocked(analyzeSolvability).mock.calls.length;
    expect(attempts).toBeGreaterThan(1);
    expect(attempts).toBeLessThan(10);
    expect(stage.generation.retries).toBe(1);
  });
});
