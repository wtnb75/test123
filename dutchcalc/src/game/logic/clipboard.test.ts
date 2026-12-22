import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from './clipboard';

afterEach(() => vi.unstubAllGlobals());

describe('copyText', () => {
    it('hands the text to navigator.clipboard.writeText and reports success', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        await expect(copyText('result')).resolves.toBe(true);
        expect(writeText).toHaveBeenCalledExactlyOnceWith('result');
    });

    it('reports failure when there is no navigator.clipboard', async () => {
        vi.stubGlobal('navigator', {});
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure when there is no navigator at all', async () => {
        vi.stubGlobal('navigator', undefined);
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure when writeText is missing from the clipboard', async () => {
        vi.stubGlobal('navigator', { clipboard: {} });
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure when the write is refused', async () => {
        vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure when writeText throws at once', async () => {
        vi.stubGlobal('navigator', {
            clipboard: {
                writeText: () => {
                    throw new Error('blocked');
                }
            }
        });
        await expect(copyText('x')).resolves.toBe(false);
    });
});
