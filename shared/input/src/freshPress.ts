/** What the gate reads of a key (Phaser's `Key` fits). */
export interface HeldKey {
    readonly isDown: boolean;
    readonly keyCode: number;
}

/**
 * Keeps a key held through a pause from acting until it is pressed again. The browser forgets nothing: after a
 * resume it goes on sending auto-repeat for a held key, which marks the key down again. Until the first pause
 * every held key counts, so play without a pause is unchanged.
 */
export class FreshPressGate {
    private closed = false;
    private readonly pressed = new Set<number>();

    /** A pause began: from now on a key counts only after a fresh press. */
    requireFreshPress(): void {
        this.closed = true;
        this.pressed.clear();
    }

    /** Offer every keydown here; auto-repeat (`repeat`) is not a fresh press. */
    noteKeyDown(keyCode: number, repeat: boolean): void {
        if (!repeat) this.pressed.add(keyCode);
    }

    /** True when the key is down and counts. */
    isHeld(key: HeldKey): boolean {
        return key.isDown && (!this.closed || this.pressed.has(key.keyCode));
    }
}
