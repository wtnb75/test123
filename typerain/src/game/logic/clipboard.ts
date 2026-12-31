/**
 * Writes `text` to the clipboard. Returns false, never throws, when there is no `navigator.clipboard`
 * or the write fails, so a failing copy never stops the game (docs/spec.md "操作仕様").
 */
export async function copyText(text: string): Promise<boolean> {
    try {
        const clipboard = globalThis.navigator?.clipboard;
        if (typeof clipboard?.writeText !== 'function') return false;
        await clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}
