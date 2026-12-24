import { describe, expect, it } from 'vitest';
import { allocate } from './allocate';
import { buildResultText } from './resultText';

const BREAK_EVEN_OK = '理論上は元本割れを避けられます（口数が整数のため、表の配分では元本割れが残ることがあります）';
const BREAK_EVEN_NG = 'どの配分でも、少なくとも 1 つの候補が元本割れになります（円未満の丸めを除く）';

describe('buildResultText', () => {
    it('writes rows, totals, the leftover budget and the verdict in the fixed format', () => {
        const result = allocate({ odds: [2, 4], totalUnits: 10, unitPrice: 100 });

        expect(buildResultText(result, 100, 50)).toBe(
            [
                'dutchcalc の配分結果',
                '倍率 2: 7口 / 払戻 1400円 / 回収率 140.0% / 損益 +400円',
                '倍率 4: 3口 / 払戻 1200円 / 回収率 120.0% / 損益 +200円',
                '合計投資額: 1000円',
                '最小払戻: 1200円 / 最大払戻: 1400円 / バランス度(差): 200円 / 余り 50 円',
                '理論回収率 133.3%',
                BREAK_EVEN_OK
            ].join('\n')
        );
    });

    it('marks losing rows and omits the leftover without a budget', () => {
        const result = allocate({ odds: [1.5, 1.5], totalUnits: 10, unitPrice: 100 });

        expect(buildResultText(result, 100)).toBe(
            [
                'dutchcalc の配分結果',
                '倍率 1.5: 5口 / 払戻 750円 / 回収率 75.0% / 損益 -250円（元本割れ）',
                '倍率 1.5: 5口 / 払戻 750円 / 回収率 75.0% / 損益 -250円（元本割れ）',
                '合計投資額: 1000円',
                '最小払戻: 750円 / 最大払戻: 750円 / バランス度(差): 0円',
                '理論回収率 75.0%',
                BREAK_EVEN_NG
            ].join('\n')
        );
    });

    it('uses the payout cut down to 10 yen and keeps a zero leftover', () => {
        const result = allocate({ odds: [2.35, 2.35], totalUnits: 2, unitPrice: 200 });
        const lines = buildResultText(result, 200, 0).split('\n');

        expect(lines[1]).toBe('倍率 2.35: 1口 / 払戻 460円 / 回収率 115.0% / 損益 +60円');
        expect(lines[4]).toBe('最小払戻: 460円 / 最大払戻: 460円 / バランス度(差): 0円 / 余り 0 円');
    });
});
