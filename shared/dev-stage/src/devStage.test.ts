import { describe, expect, it } from 'vitest';
import { resolveStage, stageFromQuery } from './devStage';

describe('stageFromQuery', () => {
    it.each([
        ['stage=1', 3, 1],
        ['stage=2', 3, 2],
        ['?stage=3', 3, 3],
        ['?stage=2&foo=1', 12, 2],
    ])('reads a valid stage from %s (max %i)', (search, max, expected) => {
        expect(stageFromQuery(search, max)).toBe(expected);
    });

    it('clamps a stage above the maximum to the maximum', () => {
        expect(stageFromQuery('?stage=99', 3)).toBe(3);
        expect(stageFromQuery('?stage=1000000000000000000000', 12)).toBe(12);
    });

    it.each(['0', '-1', 'abc', '', '  ', '1.5', '2.5', 'Infinity', '-Infinity', 'NaN'])(
        'ignores %s',
        (raw) => {
            expect(stageFromQuery(`?stage=${raw}`, 3)).toBeNull();
        },
    );

    it('ignores a missing stage parameter', () => {
        expect(stageFromQuery('', 3)).toBeNull();
        expect(stageFromQuery('?foo=2', 3)).toBeNull();
    });

    it('uses the first value when the parameter is repeated', () => {
        expect(stageFromQuery('?stage=2&stage=3', 3)).toBe(2);
    });

    it('ignores an invalid stage count', () => {
        expect(stageFromQuery('?stage=1', 0)).toBeNull();
        expect(stageFromQuery('?stage=1', 1.5)).toBeNull();
    });
});

describe('resolveStage', () => {
    it('returns a valid integer in 1..max', () => {
        expect(resolveStage(1, 3)).toBe(1);
        expect(resolveStage(2, 3)).toBe(2);
        expect(resolveStage(3, 3)).toBe(3);
    });

    it('clamps a value above the maximum to the maximum', () => {
        expect(resolveStage(4, 3)).toBe(3);
        expect(resolveStage(999, 12)).toBe(12);
    });

    it('accepts a numeric string like the query value', () => {
        expect(resolveStage('2', 3)).toBe(2);
        expect(resolveStage(' 3 ', 3)).toBe(3);
        expect(resolveStage('99', 3)).toBe(3);
    });

    it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, null, undefined, '', 'abc', '1.5', true, {}, []])(
        'ignores %s',
        (value) => {
            expect(resolveStage(value, 3)).toBeNull();
        },
    );

    it('ignores an invalid stage count', () => {
        expect(resolveStage(2, 0)).toBeNull();
        expect(resolveStage(2, 1.5)).toBeNull();
        expect(resolveStage(2, Number.NaN)).toBeNull();
    });
});
