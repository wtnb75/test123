import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTrace, TRACE_MAX, traceEnabled } from './trace';

/** A clock that hands out 0, 1, 2, ... in order. */
function tickClock(): () => number {
    let t = 0;
    return () => t++;
}

describe('traceEnabled', () => {
    it('is true only when the query has trace=1', () => {
        expect(traceEnabled('?trace=1')).toBe(true);
        expect(traceEnabled('?foo=bar&trace=1')).toBe(true);
        expect(traceEnabled('?trace=1&x=2')).toBe(true);
    });

    it('is false without trace=1 (missing, other values, folded into a value)', () => {
        for (const search of ['', '?', '?trace=0', '?trace=true', '?trace=', '?trace', '?trace=11', '?x=trace=1']) {
            expect(traceEnabled(search)).toBe(false);
        }
    });
});

describe('createTrace', () => {
    it('records nothing when the search has no trace=1', () => {
        const trace = createTrace('');
        expect(trace.enabled).toBe(false);
        trace.keydown('a', 'KeyA', false);
        trace.input('insertText', 'a', false, 'a');
        trace.chars(['a'], false);
        expect(trace.entries).toEqual([]);
        expect(trace.toJson()).toBe('');
    });

    it('records keydown, input and counted chars in order with timestamps', () => {
        const trace = createTrace('?trace=1', tickClock());
        expect(trace.enabled).toBe(true);
        trace.keydown('a', 'KeyA', false);
        trace.input('insertText', 'a', false, 'a');
        trace.chars(['a'], false);
        expect(trace.entries).toEqual([
            { t: 0, kind: 'keydown', key: 'a', code: 'KeyA', isComposing: false },
            { t: 1, kind: 'input', inputType: 'insertText', data: 'a', isComposing: false, value: 'a' },
            { t: 2, kind: 'chars', chars: ['a'], clear: false },
        ]);
    });

    it('records the composing state and a null data (deletion) as given', () => {
        const trace = createTrace('?trace=1', tickClock());
        trace.keydown('Enter', 'Enter', true);
        trace.input('insertCompositionText', null, true, 'か');
        expect(trace.entries).toEqual([
            { t: 0, kind: 'keydown', key: 'Enter', code: 'Enter', isComposing: true },
            { t: 1, kind: 'input', inputType: 'insertCompositionText', data: null, isComposing: true, value: 'か' },
        ]);
    });

    it('keeps the newest 200 entries and drops the oldest', () => {
        const trace = createTrace('?trace=1', tickClock());
        expect(TRACE_MAX).toBe(200);
        for (let i = 0; i < TRACE_MAX + 5; i++) trace.keydown(`k${i}`, 'KeyK', false);
        const entries = trace.entries;
        expect(entries).toHaveLength(200);
        expect(entries[0]).toMatchObject({ key: 'k5', t: 5 });
        expect(entries[199]).toMatchObject({ key: 'k204', t: 204 });
    });

    it('copies the chars array so later changes by the caller do not alter the entry', () => {
        const trace = createTrace('?trace=1', tickClock());
        const chars = ['a'];
        trace.chars(chars, false);
        chars.push('b');
        expect(trace.entries[0]).toEqual({ t: 0, kind: 'chars', chars: ['a'], clear: false });
    });

    it('serializes the entries as JSON under "entries"', () => {
        const trace = createTrace('?trace=1', tickClock());
        trace.keydown('z', 'KeyZ', false);
        trace.chars(['z'], true);
        const parsed = JSON.parse(trace.toJson()) as { entries: unknown[] };
        expect(parsed).toEqual({ entries: trace.entries });
        expect(parsed.entries).toHaveLength(2);
    });

    it('works with the real clock when none is given', () => {
        const trace = createTrace('?trace=1');
        trace.keydown('a', 'KeyA', false);
        const entry = trace.entries[0];
        expect(entry.kind).toBe('keydown');
        expect(Number.isFinite(entry.t)).toBe(true);
        expect(entry.t).toBeGreaterThanOrEqual(0);
    });
});

describe('when trace is off', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('never adds entries, whatever is recorded', () => {
        const trace = createTrace('?trace=0');
        trace.keydown('a', 'KeyA', true);
        trace.input('insertText', 'a', true, 'a');
        trace.chars(['a'], true);
        expect(trace.enabled).toBe(false);
        expect(trace.entries).toEqual([]);
        expect(trace.toJson()).toBe('');
        expect(typeof window).toBe('undefined'); // the node test environment has no location either
    });
});
