/**
 * Game screen text sizes and the log's placement (docs/spec.md "NEXT and log text").
 * Logical px; the width is 540 and the height varies (880-1170), see the offsets below; all values are pure so they can be tested without Phaser.
 */

/** NEXT label size: a main piece of information (>= 14 px after FIT on the smallest phone). */
export const NEXT_FONT_PX = 26;
/** Log text size: an auxiliary text (>= 11 px after FIT on the smallest phone). */
export const LOG_FONT_PX = 20;
/** The log's top is `height - LOG_TOP_OFFSET`. */
export const LOG_TOP_OFFSET = 376;
/** Gap between log items (Phaser `lineSpacing`). */
export const LOG_LINE_SPACING = 8;
/** The most items the log shows (newest first). */
export const LOG_LIMIT = 4;
/** The log block must end at least this far above the boxes' top. */
export const LOG_BOX_GAP = 8;

/** Top y of the log block. */
export const logTop = (height: number): number => height - LOG_TOP_OFFSET;

/** The lowest y the log block may reach: `LOG_BOX_GAP` above the boxes' top. */
export const logBottomLimit = (height: number, boxRegionHeight: number): number =>
    height - boxRegionHeight - LOG_BOX_GAP;

/**
 * How many items (counted from the newest, at most `limit`) fit when stacked from `top`
 * and ending at or above `bottomLimit`. `itemHeights` are the rendered heights of the
 * items, newest first, and `gap` is the spacing between items. The newest item is always
 * kept (a single item taller than the room is still shown).
 */
export const countFittingItems = (
    itemHeights: readonly number[],
    gap: number,
    top: number,
    bottomLimit: number,
    limit: number = LOG_LIMIT
): number => {
    const max = Math.min(limit, itemHeights.length);
    let bottom = top;
    let count = 0;

    for (let i = 0; i < max; i += 1) {
        const next = bottom + itemHeights[i] + (i > 0 ? gap : 0);

        if (i > 0 && next > bottomLimit) {
            break;
        }

        bottom = next;
        count += 1;
    }

    return count;
};
