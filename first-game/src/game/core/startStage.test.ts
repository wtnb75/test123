import { describe, expect, it } from 'vitest';
import { resolveStage, stageFromQuery } from 'dev-stage';
import { STAGE_MAX } from './startStage';

describe('the dev stage selection of this game', () => {
  it('accepts floors up to 100 and clamps higher ones', () => {
    expect(STAGE_MAX).toBe(100);
    expect(stageFromQuery('?stage=101', STAGE_MAX)).toBe(100);
    expect(resolveStage(7, STAGE_MAX)).toBe(7);
  });

  it('ignores a floor below 1', () => {
    expect(stageFromQuery('?stage=0', STAGE_MAX)).toBeNull();
  });
});
