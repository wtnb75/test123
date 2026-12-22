/**
 * Writes `text` to the clipboard. Returns false, never throws, when there is no `navigator.clipboard`
 * (a page not served over HTTPS, for one) or the write is refused or fails.
 * `writeText` is called before the first await, so it stays inside the user's click (Safari requires it).
 */
export async function copyText(text: string): Promise<boolean> {
    const clipboard = globalThis.navigator?.clipboard;
    if (typeof clipboard?.writeText !== 'function') return false;
    try {
        await clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}
