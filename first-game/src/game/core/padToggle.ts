// The Title's touch-controls toggle as a picture (docs/spec/title.md "パッドの表示切り替え"): pure, no Phaser.

/** What the toggle shows for the current setting: a pad figure and an eye, dimmed and slashed when the pad is hidden. */
export type PadToggleVisual = {
  /** Whether the virtual pad is shown (the pad figure has no slash and keeps its bright alpha). */
  padShown: boolean;
  /** Opacity of the two figures (1 when shown, dimmed when hidden). */
  figureAlpha: number;
  /** A slash is drawn across the pad figure. */
  padSlash: boolean;
  /** The state mark: an open eye when shown, an eye with a slash when hidden. */
  eye: 'open' | 'slashed';
};

/** Opacity of the figures when the pad and FLAG are hidden. */
export const PAD_TOGGLE_HIDDEN_ALPHA = 0.45;

export const padToggleVisual = (hidden: boolean): PadToggleVisual =>
  hidden
    ? { padShown: false, figureAlpha: PAD_TOGGLE_HIDDEN_ALPHA, padSlash: true, eye: 'slashed' }
    : { padShown: true, figureAlpha: 1, padSlash: false, eye: 'open' };
