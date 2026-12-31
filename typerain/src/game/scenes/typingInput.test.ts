import { describe, expect, it } from 'vitest';
import { createTrace } from '../logic/trace';
import { TypingInput } from './typingInput';

/** A tiny DOM stand-in for the hidden `<input>` (TypingInput reads and listens to a few members). */
function fakeDom() {
    const listeners = new Map<string, Set<(event: unknown) => void>>();
    const fire = (type: string, event: unknown) => {
        for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    };
    const input = {
        value: '',
        style: { cssText: '' },
        ownerDocument: null as unknown,
        setAttribute: (_name: string, _value: string) => undefined,
        addEventListener: (type: string, fn: (event: unknown) => void) => {
            const set = listeners.get(type) ?? new Set<(event: unknown) => void>();
            set.add(fn);
            listeners.set(type, set);
        },
        focus: (_options?: unknown) => undefined,
        blur: () => undefined,
    };
    const doc = {
        activeElement: null as unknown,
        body: { appendChild: (_el: unknown) => undefined },
        createElement: (_tag: string) => input,
    };
    input.ownerDocument = doc;
    return { doc, input, fire };
}

describe('TypingInput trace', () => {
    it('records keydown, input and counted chars with trace=1, and still passes the letters on', () => {
        const { doc, input, fire } = fakeDom();
        const trace = createTrace('?trace=1', () => 7);
        const typing = new TypingInput(doc as unknown as Document, trace);
        const typed: string[] = [];
        typing.setHandler((ch) => typed.push(ch));

        fire('keydown', { key: 'a', code: 'KeyA', isComposing: false });
        input.value = 'a';
        fire('input', { inputType: 'insertText', data: 'a', isComposing: false });

        expect(typed).toEqual(['a']);
        expect(trace.entries).toEqual([
            { t: 7, kind: 'keydown', key: 'a', code: 'KeyA', isComposing: false },
            { t: 7, kind: 'input', inputType: 'insertText', data: 'a', isComposing: false, value: 'a' },
            { t: 7, kind: 'chars', chars: ['a'], clear: false },
        ]);
    });

    it('records nothing and still counts letters when trace is off', () => {
        const { doc, input, fire } = fakeDom();
        const trace = createTrace('');
        const typing = new TypingInput(doc as unknown as Document, trace);
        const typed: string[] = [];
        typing.setHandler((ch) => typed.push(ch));

        fire('keydown', { key: 'a', code: 'KeyA', isComposing: false });
        input.value = 'a';
        fire('input', { inputType: 'insertText', data: 'a', isComposing: false });

        expect(typed).toEqual(['a']);
        expect(trace.entries).toEqual([]);
        expect(trace.toJson()).toBe('');
    });

    it('records an input with no new letter (a deletion) but adds no chars entry for it', () => {
        const { doc, input, fire } = fakeDom();
        const trace = createTrace('?trace=1', () => 3);
        const typing = new TypingInput(doc as unknown as Document, trace);
        const typed: string[] = [];
        typing.setHandler((ch) => typed.push(ch));

        input.value = 'ab';
        fire('input', { inputType: 'insertText', data: 'ab', isComposing: false });
        input.value = 'a';
        fire('input', { inputType: 'deleteContentBackward', data: null, isComposing: false });

        expect(typed).toEqual(['a', 'b']);
        expect(trace.entries).toEqual([
            { t: 3, kind: 'input', inputType: 'insertText', data: 'ab', isComposing: false, value: 'ab' },
            { t: 3, kind: 'chars', chars: ['a', 'b'], clear: false },
            { t: 3, kind: 'input', inputType: 'deleteContentBackward', data: null, isComposing: false, value: 'a' },
        ]);
    });

    it('records the clear even when no letters were counted (value past 24 with only filtered characters)', () => {
        const { doc, input, fire } = fakeDom();
        const trace = createTrace('?trace=1', () => 5);
        const typing = new TypingInput(doc as unknown as Document, trace);
        const typed: string[] = [];
        typing.setHandler((ch) => typed.push(ch));

        const longDigits = '1'.repeat(25);
        input.value = longDigits;
        fire('input', { inputType: 'insertText', data: '1', isComposing: false });

        expect(typed).toEqual([]);
        expect(input.value).toBe('');
        expect(trace.entries).toEqual([
            { t: 5, kind: 'input', inputType: 'insertText', data: '1', isComposing: false, value: longDigits },
            { t: 5, kind: 'chars', chars: [], clear: true },
        ]);
    });

    it('records empty/neutral values when an event leaves the newer fields undefined', () => {
        const { doc, input, fire } = fakeDom();
        const trace = createTrace('?trace=1', () => 0);
        new TypingInput(doc as unknown as Document, trace);

        fire('keydown', {});
        input.value = 'x';
        fire('input', {});

        expect(trace.entries.slice(0, 2)).toEqual([
            { t: 0, kind: 'keydown', key: '', code: '', isComposing: false },
            { t: 0, kind: 'input', inputType: '', data: null, isComposing: false, value: 'x' },
        ]);
    });
});
