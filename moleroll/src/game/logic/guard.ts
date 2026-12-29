// Which key presses count (docs/spec.md "ドラッグとタップ" の末尾).

/**
 * Whether a key press counts: an auto-repeat does not (so Space held from the previous Scene, or held down,
 * never acts again). A key pressed in Title or Result is not a tap in Game for the same reason.
 */
export function shouldHandleKey(repeat: boolean): boolean {
    return !repeat;
}
