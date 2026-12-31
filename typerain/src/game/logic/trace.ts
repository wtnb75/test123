// Investigation log of the hidden input, recorded only with ?trace=1 (docs/spec.md "操作仕様").
import { TRACE_MAX } from '../params';

export { TRACE_MAX };

/** One recorded event; `t` is milliseconds since the page started (the injected clock). */
export type TraceEntry =
    | { t: number; kind: 'keydown'; key: string; code: string; isComposing: boolean }
    | { t: number; kind: 'input'; inputType: string; data: string | null; isComposing: boolean; value: string }
    | { t: number; kind: 'chars'; chars: string[]; clear: boolean };

/** A clock returning milliseconds; tests pass their own so timestamps are deterministic. */
export type Clock = () => number;

const pageClock: Clock = () => Math.round(performance.now());

/** True only when the page URL's query has `trace=1`. */
export function traceEnabled(search: string): boolean {
    return new URLSearchParams(search).get('trace') === '1';
}

/** The capped in-memory list of recorded entries; the oldest go first past `max`. */
export class TraceLog {
    private items: TraceEntry[] = [];

    constructor(
        private readonly now: Clock = pageClock,
        private readonly max: number = TRACE_MAX,
    ) {}

    get entries(): readonly TraceEntry[] {
        return this.items;
    }

    keydown(key: string, code: string, isComposing: boolean): void {
        this.add({ t: this.now(), kind: 'keydown', key, code, isComposing });
    }

    input(inputType: string, data: string | null, isComposing: boolean, value: string): void {
        this.add({ t: this.now(), kind: 'input', inputType, data, isComposing, value });
    }

    chars(chars: readonly string[], clear: boolean): void {
        this.add({ t: this.now(), kind: 'chars', chars: [...chars], clear });
    }

    /** The JSON text the COPY LOG button puts on the clipboard. */
    toJson(): string {
        return JSON.stringify({ entries: this.items }, null, 2);
    }

    private add(entry: TraceEntry): void {
        this.items.push(entry);
        if (this.items.length > this.max) this.items.splice(0, this.items.length - this.max);
    }
}

/** The recording side of the trace: a no-op when tracing is off, so callers need no branch. */
export class TraceRecorder {
    constructor(private readonly log: TraceLog | null) {}

    get enabled(): boolean {
        return this.log !== null;
    }

    get entries(): readonly TraceEntry[] {
        return this.log?.entries ?? [];
    }

    keydown(key: string, code: string, isComposing: boolean): void {
        this.log?.keydown(key, code, isComposing);
    }

    input(inputType: string, data: string | null, isComposing: boolean, value: string): void {
        this.log?.input(inputType, data, isComposing, value);
    }

    chars(chars: readonly string[], clear: boolean): void {
        this.log?.chars(chars, clear);
    }

    toJson(): string {
        return this.log?.toJson() ?? '';
    }
}

/** A recorder that records only when the page URL's search has `trace=1`. */
export function createTrace(search: string, now: Clock = pageClock): TraceRecorder {
    return new TraceRecorder(traceEnabled(search) ? new TraceLog(now) : null);
}
