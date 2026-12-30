import { describe, expect, it } from 'vitest';
import { PAD_TOGGLE_HIDDEN_ALPHA, padToggleVisual } from './padToggle';

describe('the pad toggle icon', () => {
  it('looks different while the pad is shown and while it is hidden', () => {
    const shown = padToggleVisual(false);
    const hidden = padToggleVisual(true);

    expect(shown.padShown).toBe(true);
    expect(shown.figureAlpha).toBe(1);
    expect(shown.padSlash).toBe(false);
    expect(shown.eye).toBe('open');

    expect(hidden.padShown).toBe(false);
    expect(hidden.figureAlpha).toBe(PAD_TOGGLE_HIDDEN_ALPHA);
    expect(hidden.figureAlpha).toBeLessThan(shown.figureAlpha);
    expect(hidden.padSlash).toBe(true);
    expect(hidden.eye).toBe('slashed');
    expect(hidden).not.toEqual(shown);
  });

  it('keeps the figures visible enough to recognise (the dimmed alpha is above 0.3)', () => {
    expect(PAD_TOGGLE_HIDDEN_ALPHA).toBeGreaterThan(0.3);
    expect(PAD_TOGGLE_HIDDEN_ALPHA).toBeLessThan(1);
  });
});
