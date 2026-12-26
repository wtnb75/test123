import { Scene } from 'phaser';
import { MAX_CANDIDATES, MAX_TOTAL_UNITS, MIN_CANDIDATES } from '../logic/allocate';
import { buildResultHtml } from '../logic/resultHtml';
import { buildResultText } from '../logic/resultText';
import { copyText } from '../logic/clipboard';
import { budgetTextFromUnits, parseBudget, unitsFromBudget } from '../logic/budget';
import { decideCalc, type CalcMode } from '../logic/liveCalc';
import { focusIndexAfterRemove } from '../logic/rows';
import { clearInput, initialInput, loadInput, saveInput } from '../logic/savedInput';
import { buildProposalHtml, buildRemovedHtml, parseOddsTexts, proposeSubset } from '../logic/subset';

// Rows dropped by "apply the proposal": their original positions (ascending) and odds texts.
type RemovedRows = { positions: number[]; texts: string[] };

type UiRefs = {
    root: HTMLDivElement;
    candidateList: HTMLDivElement;
    addBtn: HTMLButtonElement;
    totalUnitsInput: HTMLInputElement;
    budgetInput: HTMLInputElement;
    unitPriceInput: HTMLInputElement;
    calculateBtn: HTMLButtonElement;
    clearBtn: HTMLButtonElement;
    error: HTMLDivElement;
    staleNote: HTMLDivElement;
    result: HTMLDivElement;
    subset: HTMLDivElement;
    copy: HTMLDivElement;
    copyBtn: HTMLButtonElement;
    copyStatus: HTMLDivElement;
    copyText: HTMLTextAreaElement;
};

export class Game extends Scene {
    private oddsValues: string[] = initialInput().odds;
    // candidate row elements, in the same order as oddsValues
    private rowEls: HTMLDivElement[] = [];
    private ui?: UiRefs;
    // true while a result is on screen (a failed auto calculation keeps it and shows a notice)
    private hasResult = false;
    // odds of the result on screen (the proposal is computed from these)
    private shownOdds: number[] = [];
    private removed: RemovedRows | null = null;
    // text of the result on screen (null without a result); the copy button writes this
    private shownText: string | null = null;

    constructor() {
        super('Game');
    }

    create() {
        this.cameras.main.setBackgroundColor(0xf4f1e8);

        const el = this.add.dom(0, 0).createFromHTML(this.buildRootHtml()) as Phaser.GameObjects.DOMElement;
        el.setOrigin(0, 0);
        el.setDepth(10);

        const root = el.node as HTMLDivElement;
        this.ui = {
            root,
            candidateList: root.querySelector('[data-role="candidate-list"]') as HTMLDivElement,
            addBtn: root.querySelector('[data-role="add-candidate"]') as HTMLButtonElement,
            totalUnitsInput: root.querySelector('[data-role="total-units"]') as HTMLInputElement,
            budgetInput: root.querySelector('[data-role="budget"]') as HTMLInputElement,
            unitPriceInput: root.querySelector('[data-role="unit-price"]') as HTMLInputElement,
            calculateBtn: root.querySelector('[data-role="calculate"]') as HTMLButtonElement,
            clearBtn: root.querySelector('[data-role="clear"]') as HTMLButtonElement,
            error: root.querySelector('[data-role="error"]') as HTMLDivElement,
            staleNote: root.querySelector('[data-role="stale-note"]') as HTMLDivElement,
            result: root.querySelector('[data-role="result"]') as HTMLDivElement,
            subset: root.querySelector('[data-role="subset"]') as HTMLDivElement,
            copy: root.querySelector('[data-role="copy"]') as HTMLDivElement,
            copyBtn: root.querySelector('[data-role="copy-result"]') as HTMLButtonElement,
            copyStatus: root.querySelector('[data-role="copy-status"]') as HTMLDivElement,
            copyText: root.querySelector('[data-role="copy-text"]') as HTMLTextAreaElement
        };

        this.bindUiEvents();
        const saved = loadInput();
        const input = saved ?? initialInput();
        this.oddsValues = input.odds;
        this.setFields(input);
        this.buildInitialRows();
        if (saved) {
            this.runCalculation('auto');
        }
        this.onResize();
        this.scale.on('resize', this.onResize, this);
    }

    private buildRootHtml(): string {
        return `
        <div class="dutchcalc-root" data-role="root">
          <div class="dutchcalc-panel">
            <h1>dutchcalc</h1>
            <div class="dutchcalc-candidates" data-role="candidate-list"></div>
            <button class="dutchcalc-btn" data-role="add-candidate">候補を追加</button>
            <div class="dutchcalc-row">
              <label>合計口数</label>
              <input data-role="total-units" type="number" min="1" max="${MAX_TOTAL_UNITS}" step="1" />
            </div>
            <div class="dutchcalc-row">
              <label>予算（円）</label>
              <input data-role="budget" type="number" min="0" step="100" />
            </div>
            <div class="dutchcalc-row">
              <label>1口あたり金額</label>
              <input data-role="unit-price" type="number" min="100" step="100" />
            </div>
            <div class="dutchcalc-actions">
              <button class="dutchcalc-btn dutchcalc-btn-primary" data-role="calculate">計算</button>
              <button class="dutchcalc-btn" data-role="clear">入力をクリア</button>
            </div>
            <div class="dutchcalc-error" data-role="error"></div>
            <div class="dutchcalc-stale" data-role="stale-note" hidden>入力が無効です。下は直前の有効な入力の結果です</div>
            <div class="dutchcalc-result" data-role="result"></div>
            <div class="dutchcalc-subset" data-role="subset"></div>
            <div class="dutchcalc-copy" data-role="copy" hidden>
              <button type="button" class="dutchcalc-btn" data-role="copy-result">結果をコピー</button>
              <div class="dutchcalc-copy-status" data-role="copy-status" role="status"></div>
              <textarea class="dutchcalc-copy-text" data-role="copy-text" aria-label="結果のテキスト" readonly hidden></textarea>
            </div>
          </div>
        </div>`;
    }

    private bindUiEvents(): void {
        if (!this.ui) {
            return;
        }

        this.ui.addBtn.addEventListener('click', () => {
            if (this.oddsValues.length >= MAX_CANDIDATES) {
                return;
            }
            this.clearSubsetOnEdit();
            this.insertRow(this.oddsValues.length, '');
            this.persist();
            this.focusOdds(this.oddsValues.length - 1);
        });

        this.ui.subset.addEventListener('click', (event) => {
            const target = event.target as HTMLElement;
            if (target.closest('.dutchcalc-subset-apply')) {
                this.applySubset();
            } else if (target.closest('.dutchcalc-subset-undo')) {
                this.undoSubset();
            }
        });

        this.ui.copyBtn.addEventListener('click', () => {
            void this.copyResult();
        });

        this.ui.calculateBtn.addEventListener('click', () => {
            this.runCalculation('button');
        });

        this.ui.clearBtn.addEventListener('click', () => {
            this.clearForm();
        });

        // Every edit of a field recalculates; the budget and units links below also recalculate.
        for (const input of [this.ui.totalUnitsInput, this.ui.budgetInput, this.ui.unitPriceInput]) {
            input.addEventListener('input', () => {
                this.persist();
                this.runCalculation('auto');
            });
        }

        // Budget and units are linked both ways when either changes (the link itself does not calculate).
        this.ui.budgetInput.addEventListener('change', () => {
            const budget = parseBudget(this.ui?.budgetInput.value ?? '');
            const unitPrice = Number(this.ui?.unitPriceInput.value);
            if (budget === null || this.ui === undefined) {
                return;
            }
            const units = unitsFromBudget(budget, unitPrice);
            if (units !== null) {
                this.ui.totalUnitsInput.value = String(units);
                this.persist();
                this.runCalculation('auto');
            }
        });

        this.ui.totalUnitsInput.addEventListener('change', () => {
            const units = parseBudget(this.ui?.totalUnitsInput.value ?? '');
            if (units === null || this.ui === undefined) {
                return;
            }
            // A blank or unusable unit price empties the budget instead of writing 0.
            this.ui.budgetInput.value = budgetTextFromUnits(units, this.ui.unitPriceInput.value);
            this.persist();
            this.runCalculation('auto');
        });

        // The budget's upper limit follows the unit price (the unit count's limit times the price).
        this.ui.unitPriceInput.addEventListener('change', () => {
            this.updateBudgetMax();
        });
    }

    private updateBudgetMax(): void {
        if (!this.ui) {
            return;
        }
        const unitPrice = Number(this.ui.unitPriceInput.value);
        if (Number.isFinite(unitPrice) && unitPrice > 0) {
            this.ui.budgetInput.max = String(MAX_TOTAL_UNITS * unitPrice);
        }
    }

    private setFields(values: { totalUnits: string; budget: string; unitPrice: string }): void {
        if (!this.ui) {
            return;
        }
        this.ui.totalUnitsInput.value = values.totalUnits;
        this.ui.budgetInput.value = values.budget;
        this.ui.unitPriceInput.value = values.unitPrice;
        this.updateBudgetMax();
    }

    // Saves the field texts; called after every change of the input.
    private persist(): void {
        if (!this.ui) {
            return;
        }
        saveInput({
            odds: this.oddsValues,
            totalUnits: this.ui.totalUnitsInput.value,
            budget: this.ui.budgetInput.value,
            unitPrice: this.ui.unitPriceInput.value
        });
    }

    // Back to the initial form. Extra rows are removed one by one, so the first rows keep their DOM.
    private clearForm(): void {
        if (!this.ui) {
            return;
        }
        const initial = initialInput();
        while (this.rowEls.length > initial.odds.length) {
            this.removeRowAt(this.rowEls.length - 1);
        }
        this.rowEls.forEach((row, i) => {
            (row.querySelector('[data-role="odds-input"]') as HTMLInputElement).value = initial.odds[i];
        });
        this.oddsValues = initial.odds;
        this.setFields(initial);
        this.ui.error.textContent = '';
        this.ui.staleNote.hidden = true;
        this.ui.result.innerHTML = '';
        this.hasResult = false;
        this.shownOdds = [];
        this.setShownText(null);
        this.clearSubsetOnEdit();
        clearInput();
    }

    // Builds the rows for the initial values once. Later changes add or remove single rows
    // (insertRow / removeRowAt), so the other rows keep their DOM and any half-typed value in them.
    private buildInitialRows(): void {
        if (!this.ui) {
            return;
        }
        this.rowEls = [];
        for (const value of this.oddsValues) {
            const row = this.createRow(value);
            this.ui.candidateList.appendChild(row);
            this.rowEls.push(row);
        }
        this.updateRowControls();
    }

    // The only place a row is made. Handlers look up the row's current position when they run.
    private createRow(value: string): HTMLDivElement {
        const row = document.createElement('div');
        row.className = 'dutchcalc-candidate-row';

        const label = document.createElement('label');
        label.textContent = '倍率';

        const input = document.createElement('input');
        input.type = 'number';
        input.step = '0.1';
        input.min = '1.01';
        input.value = value;
        input.dataset.role = 'odds-input';
        input.addEventListener('input', () => {
            this.clearSubsetOnEdit();
            this.oddsValues[this.rowEls.indexOf(row)] = input.value;
            this.persist();
            this.runCalculation('auto');
        });
        input.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.isComposing) {
                return;
            }
            event.preventDefault();
            this.focusNextOdds(this.rowEls.indexOf(row));
        });

        const removeBtn = document.createElement('button');
        removeBtn.textContent = '削除';
        removeBtn.dataset.role = 'remove-candidate';
        removeBtn.addEventListener('click', () => {
            if (this.oddsValues.length <= MIN_CANDIDATES) {
                return;
            }
            const index = this.rowEls.indexOf(row);
            this.clearSubsetOnEdit();
            this.removeRowAt(index);
            this.persist();
            this.runCalculation('auto');
            this.focusOdds(focusIndexAfterRemove(index, this.rowEls.length));
        });

        row.appendChild(label);
        row.appendChild(input);
        row.appendChild(removeBtn);
        return row;
    }

    // Inserts one row at `position` (the end when it is past the last row).
    private insertRow(position: number, value: string): void {
        if (!this.ui) {
            return;
        }
        const row = this.createRow(value);
        this.ui.candidateList.insertBefore(row, this.rowEls[position] ?? null);
        this.rowEls.splice(position, 0, row);
        this.oddsValues.splice(position, 0, value);
        this.updateRowControls();
    }

    private removeRowAt(position: number): void {
        this.rowEls[position]?.remove();
        this.rowEls.splice(position, 1);
        this.oddsValues.splice(position, 1);
        this.updateRowControls();
    }

    // Row count changed: refresh every delete button and the add button.
    private updateRowControls(): void {
        if (!this.ui) {
            return;
        }
        const atMin = this.oddsValues.length <= MIN_CANDIDATES;
        for (const row of this.rowEls) {
            (row.querySelector('[data-role="remove-candidate"]') as HTMLButtonElement).disabled = atMin;
        }
        this.ui.addBtn.disabled = this.oddsValues.length >= MAX_CANDIDATES;
    }

    private focusOdds(index: number): void {
        this.rowEls[index]?.querySelector<HTMLInputElement>('[data-role="odds-input"]')?.focus();
    }

    // Enter in an odds field: move to the next row, or add a row after the last one (up to the limit).
    private focusNextOdds(index: number): void {
        if (index === this.oddsValues.length - 1) {
            if (this.oddsValues.length >= MAX_CANDIDATES) {
                return;
            }
            this.clearSubsetOnEdit();
            this.insertRow(this.oddsValues.length, '');
            this.persist();
        }
        this.focusOdds(index + 1);
    }

    // `auto` (every edit) leaves the screen alone while a field is blank and keeps the last result when
    // the input is invalid; `button` always shows the error and clears the result.
    private runCalculation(mode: CalcMode): void {
        if (!this.ui) {
            return;
        }

        const outcome = decideCalc(
            {
                oddsTexts: this.oddsValues,
                totalUnitsText: this.ui.totalUnitsInput.value,
                unitPriceText: this.ui.unitPriceInput.value,
                budgetText: this.ui.budgetInput.value
            },
            mode
        );

        if (outcome.kind === 'incomplete') {
            return;
        }
        if (outcome.kind === 'ok') {
            this.ui.error.textContent = '';
            this.ui.staleNote.hidden = true;
            this.ui.result.innerHTML = buildResultHtml(outcome.result, outcome.unitPrice, outcome.remainder);
            this.hasResult = true;
            this.shownOdds = outcome.result.candidates.map((candidate) => candidate.odds);
            this.setShownText(buildResultText(outcome.result, outcome.unitPrice, outcome.remainder));
            this.renderSubset();
            return;
        }

        this.ui.error.textContent = outcome.message;
        if (mode === 'button') {
            this.ui.result.innerHTML = '';
            this.hasResult = false;
            this.removed = null;
            this.setShownText(null);
        }
        this.ui.staleNote.hidden = !this.hasResult;
        this.renderSubset();
    }

    // The result on screen changed: show the copy button only with a result, and drop the old feedback.
    private setShownText(text: string | null): void {
        this.shownText = text;
        if (!this.ui) {
            return;
        }
        this.ui.copy.hidden = text === null;
        this.ui.copyStatus.textContent = '';
        this.ui.copyText.hidden = true;
        this.ui.copyText.value = '';
    }

    // Copies the shown result; when the clipboard cannot be written, shows the text already selected.
    private async copyResult(): Promise<void> {
        const text = this.shownText;
        if (text === null) {
            return;
        }
        const copied = await copyText(text);
        // the result may have changed while the write was pending
        if (!this.ui || this.shownText !== text) {
            return;
        }
        this.ui.copyStatus.textContent = copied
            ? 'コピーしました'
            : 'コピーできませんでした。下のテキストを選んでコピーしてください';
        this.ui.copyText.hidden = copied;
        if (copied) {
            return;
        }
        const area = this.ui.copyText;
        area.value = text;
        // fit the height to the wrapped lines, so no part of the text is left behind an inner scroll
        area.style.height = 'auto';
        area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
        area.focus();
        area.select();
        area.setSelectionRange(0, text.length); // select() alone is not enough on iOS
    }

    // A row edit drops the record of removed rows and empties the proposal line at once.
    private clearSubsetOnEdit(): void {
        this.removed = null;
        if (this.ui) {
            this.ui.subset.innerHTML = '';
        }
    }

    // The proposal line sits under the result; it is hidden without a result or while the notice shows.
    private renderSubset(): void {
        if (!this.ui) {
            return;
        }
        if (!this.hasResult || !this.ui.staleNote.hidden) {
            this.ui.subset.innerHTML = '';
            return;
        }
        this.ui.subset.innerHTML = this.removed
            ? buildRemovedHtml(this.removed.texts)
            : buildProposalHtml(proposeSubset(this.shownOdds));
    }

    // Recomputes the proposal from the odds fields as they are now, then drops those rows.
    private applySubset(): void {
        const odds = parseOddsTexts(this.oddsValues);
        if (odds === null) {
            return;
        }
        const proposal = proposeSubset(odds);
        if (proposal.kind !== 'propose') {
            return;
        }
        const positions = proposal.removeIndexes;
        this.removed = { positions, texts: positions.map((position) => this.oddsValues[position]) };
        for (const position of [...positions].reverse()) {
            this.removeRowAt(position);
        }
        this.persist();
        this.runCalculation('auto');
        // Needed when the calculation was incomplete (it leaves the screen alone): the spec still shows
        // the "removed" line right after an apply.
        this.renderSubset();
    }

    // Puts the removed rows back at their original positions (ascending, so each index is final).
    private undoSubset(): void {
        if (!this.removed || !this.ui) {
            return;
        }
        const { positions, texts } = this.removed;
        positions.forEach((position, i) => {
            this.insertRow(position, texts[i]);
        });
        this.removed = null;
        this.ui.subset.innerHTML = '';
        this.persist();
        this.runCalculation('auto');
    }

    private onResize(): void {
        if (!this.ui) {
            return;
        }
        this.ui.root.style.width = `${this.scale.width}px`;
        this.ui.root.style.height = `${this.scale.height}px`;
    }
}
