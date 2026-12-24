import type { AllocationResult } from './allocate';
import { formatRemainder } from './budget';
import { formatPercent, formatProfit, isLoss, payoutFor, profitOf, theoreticalReturnRate, verdictOf } from './profit';

// The shown result as plain text, for copying into a memo or a chat. It takes the same arguments as
// `buildResultHtml` and shows the same values.
export function buildResultText(result: AllocationResult, unitPrice: number, remainder?: number): string {
    const { totalInvestment } = result;
    const payouts = result.candidates.map((c) => payoutFor(c.odds, c.units, unitPrice));
    const rows = result.candidates.map((c, i) => {
        const profit = profitOf(payouts[i], totalInvestment);
        const mark = isLoss(profit) ? '（元本割れ）' : '';
        return (
            `倍率 ${c.odds}: ${c.units}口 / 払戻 ${payouts[i]}円 / ` +
            `回収率 ${formatPercent(payouts[i] / totalInvestment)}% / 損益 ${formatProfit(profit)}円${mark}`
        );
    });
    const minPayout = Math.min(...payouts);
    const maxPayout = Math.max(...payouts);
    const leftover = remainder === undefined ? '' : ` / ${formatRemainder(remainder)}`;
    const rate = theoreticalReturnRate(result.candidates.map((c) => c.odds));

    return [
        'dutchcalc の配分結果',
        ...rows,
        `合計投資額: ${totalInvestment}円`,
        `最小払戻: ${minPayout}円 / 最大払戻: ${maxPayout}円 / バランス度(差): ${maxPayout - minPayout}円${leftover}`,
        `理論回収率 ${formatPercent(rate)}%`,
        verdictOf(rate)
    ].join('\n');
}
