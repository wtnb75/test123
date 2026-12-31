import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from './clipboard';

describe('copyText', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('hands the text to navigator.clipboard.writeText and reports success', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        await expect(copyText('{"entries":[]}')).resolves.toBe(true);
        expect(writeText).toHaveBeenCalledWith('{"entries":[]}');
    });

    it('reports failure without throwing when there is no navigator', async () => {
        vi.stubGlobal('navigator', undefined);
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure without throwing when navigator.clipboard is missing', async () => {
        vi.stubGlobal('navigator', {});
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure without throwing when writeText is not a function', async () => {
        vi.stubGlobal('navigator', { clipboard: { writeText: 'nope' } });
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure without throwing when the write is rejected', async () => {
        vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
        await expect(copyText('x')).resolves.toBe(false);
    });

    it('reports failure without throwing when writeText throws synchronously', async () => {
        const writeText = vi.fn(() => {
            throw new Error('boom');
        });
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        await expect(copyText('x')).resolves.toBe(false);
    });
});
