import { Scale, Scene, Scenes } from 'phaser';
import type { GameConfig, Highlight, KogoEntry } from '../logic/types';
import { findExampleSentences } from '../logic/kogodrop';
import { followCanvas } from '../logic/overlaySync';
import { exampleSentences } from '../data/exampleSentences';
import { isReviewCompact, reviewRetryLabel, uniqueEntries, type RetryGameData } from '../logic/retry';
import { ROTATE_PROMPT_TEXT, rotatePromptScale } from '../logic/screen';

interface ReviewData {
    wrongEntries?: KogoEntry[];
    correctEntries?: KogoEntry[];
    config?: GameConfig;
    isRetry?: boolean;
}

export class Review extends Scene {
    private wrongEntries: KogoEntry[] = [];
    private correctEntries: KogoEntry[] = [];
    private config!: GameConfig;
    private isRetry = false;
    private overlayEl: HTMLElement | null = null;
    private stopFollowing: (() => void) | null = null;
    private rotateNoticeEl: HTMLElement | null = null;
    private stopRotateNotice: (() => void) | null = null;

    constructor() {
        super('Review');
    }

    init(data: ReviewData) {
        // The record may hold a word twice; the list shows each missed word once.
        this.wrongEntries = uniqueEntries(data.wrongEntries ?? []);
        // Same for correct words: a word answered correctly in several laps is listed once.
        this.correctEntries = uniqueEntries(data.correctEntries ?? []);
        this.config = data.config ?? { langMode: { tile: 'kogo', slot: 'jp' }, difficulty: 'normal', questionCount: 20 };
        this.isRetry = data.isRetry ?? false;
    }

    create() {
        this.cameras.main.setBackgroundColor('#1a1a2e');
        // Phaser does not call a shutdown() method by itself: the clean-up has to be subscribed.
        this.events.once(Scenes.Events.SHUTDOWN, this.destroyOverlay, this);
        this.buildDomOverlay();
    }

    private buildDomOverlay() {
        const overlay = document.createElement('div');
        overlay.id = 'review-overlay';
        overlay.style.cssText = [
            `position:fixed`,
            `background:#1a1a2e`,
            `color:#f0f0f0`,
            `font-family:sans-serif`,
            `z-index:100`,
            `display:flex`,
            `flex-direction:column`,
            `box-sizing:border-box`,
            `overflow-y:auto`,
        ].join(';');

        const title = document.createElement('div');
        title.textContent = '復習';
        title.style.cssText = [
            'text-align:center',
            'font-size:20px',
            'font-weight:bold',
            'padding:12px 16px 8px',
            'color:#ffd166',
            'flex-shrink:0',
        ].join(';');
        overlay.appendChild(title);

        // Toggle row — only shown when there are correct entries
        if (this.correctEntries.length > 0) {
            const toggleRow = document.createElement('div');
            toggleRow.style.cssText = [
                'text-align:center',
                'padding:0 16px 8px',
                'border-bottom:1px solid rgba(255,255,255,0.2)',
                'flex-shrink:0',
            ].join(';');

            const toggleLabel = document.createElement('label');
            toggleLabel.style.cssText = 'color:#a8dadc;cursor:pointer;font-size:14px;user-select:none;';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.style.cssText = 'margin-right:6px;cursor:pointer;accent-color:#80ed99;';
            checkbox.addEventListener('change', () => {
                this.renderList(list, checkbox.checked);
            });

            toggleLabel.appendChild(checkbox);
            toggleLabel.appendChild(document.createTextNode(`正解した単語も表示（${this.correctEntries.length}語）`));
            toggleRow.appendChild(toggleLabel);
            overlay.appendChild(toggleRow);
        } else {
            title.style.borderBottom = '1px solid rgba(255,255,255,0.2)';
            title.style.paddingBottom = '16px';
        }

        const list = document.createElement('div');
        list.style.cssText = 'flex:1;min-height:100px;overflow-y:auto;padding:12px 16px;';
        this.renderList(list, false);
        overlay.appendChild(list);

        const compact = isReviewCompact(this.game.canvas.getBoundingClientRect().height);
        const retryRoundBtn = this.wrongEntries.length > 0 ? this.buildRetryRoundButton(this.wrongEntries, compact) : null;

        if (retryRoundBtn && !compact) {
            const retryRow = document.createElement('div');
            retryRow.style.cssText = 'display:flex;padding:8px 16px 0;flex-shrink:0;';
            retryRow.appendChild(retryRoundBtn);
            overlay.appendChild(retryRow);
        }

        const btnRow = document.createElement('div');
        btnRow.style.cssText = compact
            ? 'display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:4px;flex-shrink:0;'
            : 'display:flex;flex-wrap:wrap;gap:12px;justify-content:center;padding:12px 16px;flex-shrink:0;';
        if (retryRoundBtn && compact) btnRow.appendChild(retryRoundBtn);

        const bottomPadding = compact ? 'padding:6px 10px' : 'padding:12px 20px';
        const bottomFontSize = compact ? '13px' : '18px';

        const retryBtn = document.createElement('button');
        retryBtn.textContent = this.isRetry ? '最初から' : 'もう一度';
        retryBtn.style.cssText = [
            `${bottomPadding};white-space:nowrap`,
            'background:#8ac926',
            'color:#14213d',
            'border:none',
            'border-radius:4px',
            `font-size:${bottomFontSize}`,
            'font-weight:bold',
            'cursor:pointer',
        ].join(';');
        retryBtn.addEventListener('click', () => {
            this.destroyOverlay();
            this.scene.start('Game', this.config);
        });

        const titleBtn = document.createElement('button');
        titleBtn.textContent = 'タイトルへ';
        titleBtn.style.cssText = [
            `${bottomPadding};white-space:nowrap`,
            'background:#415a77',
            'color:#f1faee',
            'border:none',
            'border-radius:4px',
            `font-size:${bottomFontSize}`,
            'cursor:pointer',
        ].join(';');
        titleBtn.addEventListener('click', () => {
            this.destroyOverlay();
            this.scene.start('Title');
        });

        btnRow.appendChild(retryBtn);
        btnRow.appendChild(titleBtn);
        overlay.appendChild(btnRow);

        document.body.appendChild(overlay);
        this.overlayEl = overlay;
        this.stopFollowing = followCanvas(overlay.style, this.game.canvas, this.scale, Scale.Events.RESIZE);

        // The rotate notice sits above the overlay and takes every tap and scroll (docs/spec/review.md).
        const notice = document.createElement('div');
        notice.id = 'review-rotate-notice';
        notice.textContent = ROTATE_PROMPT_TEXT;
        notice.style.cssText = [
            'position:fixed',
            'inset:0',
            'z-index:200',
            'background:rgba(0,0,0,0.92)',
            'color:#ffffff',
            'font-family:sans-serif',
            'font-size:18px',
            'line-height:1.4',
            'display:flex',
            'align-items:center',
            'justify-content:center',
            'text-align:center',
            'white-space:pre-line',
            'padding:16px',
            'box-sizing:border-box',
        ].join(';');
        document.body.appendChild(notice);
        this.rotateNoticeEl = notice;
        const updateNotice = () => this.updateRotateNotice();
        this.scale.on(Scale.Events.RESIZE, updateNotice);
        this.stopRotateNotice = () => this.scale.off(Scale.Events.RESIZE, updateNotice);
        this.updateRotateNotice();
    }

    private updateRotateNotice() {
        const notice = this.rotateNoticeEl;
        if (!notice) return;
        const parent = this.scale.parentSize;
        const size = this.scale.gameSize;
        const scale = parent && size ? rotatePromptScale(parent.width, parent.height, size) : null;
        const blocked = scale !== null;
        notice.style.display = blocked ? 'flex' : 'none';
        // An inert overlay cannot be focused or activated from the keyboard; drop focus too, so a
        // control focused before the notice appeared cannot be triggered with Enter/Space.
        const overlay = this.overlayEl;
        if (overlay) {
            if (blocked) {
                const active = document.activeElement as HTMLElement | null;
                if (active && typeof overlay.contains === 'function' && overlay.contains(active)) active.blur();
            }
            overlay.inert = blocked;
        }
    }

    private buildRetryRoundButton(missedEntries: KogoEntry[], compact: boolean): HTMLButtonElement {
        const btn = document.createElement('button');
        btn.textContent = reviewRetryLabel(missedEntries.length);
        btn.style.cssText = [
            compact ? 'padding:6px 10px' : 'flex:1;padding:14px 16px;min-height:44px',
            'background:#ffd166',
            'color:#14213d',
            'border:none',
            'border-radius:4px',
            `font-size:${compact ? '13px' : '16px'}`,
            'font-weight:bold',
            'cursor:pointer',
        ].join(';');
        btn.addEventListener('click', () => {
            this.destroyOverlay();
            const data: RetryGameData = { ...this.config, retryEntries: missedEntries };
            this.scene.start('Game', data);
        });
        return btn;
    }

    private renderList(list: HTMLElement, showCorrect: boolean) {
        while (list.firstChild) list.removeChild(list.firstChild);

        if (this.wrongEntries.length === 0 && !showCorrect) {
            const empty = document.createElement('div');
            empty.textContent = '間違えた単語はありません';
            empty.style.cssText = 'text-align:center;color:#aaa;padding:32px 0;';
            list.appendChild(empty);
            return;
        }

        this.wrongEntries.forEach((entry, idx) => {
            list.appendChild(this.buildEntryEl(entry, idx + 1, false));
        });

        if (showCorrect && this.correctEntries.length > 0) {
            if (this.wrongEntries.length > 0) {
                const sep = document.createElement('div');
                sep.textContent = '── 正解した単語 ──';
                sep.style.cssText = 'text-align:center;color:#80ed99;font-size:13px;padding:12px 0 4px;';
                list.appendChild(sep);
            }
            this.correctEntries.forEach((entry, idx) => {
                list.appendChild(this.buildEntryEl(entry, this.wrongEntries.length + idx + 1, true));
            });
        }
    }

    private buildEntryEl(entry: KogoEntry, num: number, wasCorrect: boolean): HTMLElement {
        const item = document.createElement('div');
        item.style.cssText = 'margin-bottom:20px;padding-bottom:16px;border-bottom:1px solid rgba(255,255,255,0.15);';

        const header = document.createElement('div');
        const badge = wasCorrect ? '✓ ' : '';
        header.textContent = `${badge}${num}. ${entry.word}［${entry.pos}］`;
        header.style.cssText = `font-weight:bold;color:${wasCorrect ? '#80ed99' : '#ffd166'};font-size:16px;`;
        item.appendChild(header);

        const jpMeaning = document.createElement('div');
        jpMeaning.textContent = `→ ${entry.meaning}`;
        jpMeaning.style.cssText = 'margin-top:6px;color:#f0f0f0;';
        item.appendChild(jpMeaning);

        const enMeaning = document.createElement('div');
        enMeaning.textContent = `→ ${entry.englishMeaning}`;
        enMeaning.style.cssText = 'margin-top:2px;color:#90e0ef;';
        item.appendChild(enMeaning);

        const examples = findExampleSentences(entry.word, exampleSentences, 2);
        examples.forEach((example, idx) => {
            if (idx > 0) {
                const sep = document.createElement('div');
                sep.style.cssText = 'margin:6px 0 4px;border-top:1px dashed rgba(255,255,255,0.1);';
                item.appendChild(sep);
            }

            const highlight = example.highlights.find((h) => h.word === entry.word);

            const sentenceEl = document.createElement('div');
            sentenceEl.style.cssText = 'margin-top:8px;color:#ccc;font-size:14px;';
            sentenceEl.appendChild(document.createTextNode('例）「'));
            if (highlight) {
                sentenceEl.appendChild(this.buildHighlightedText(example.sentence, highlight));
            } else {
                sentenceEl.appendChild(document.createTextNode(example.sentence));
            }
            sentenceEl.appendChild(document.createTextNode('」'));
            item.appendChild(sentenceEl);

            const transEl = document.createElement('div');
            transEl.textContent = `（${example.translation}）`;
            transEl.style.cssText = 'margin-left:20px;color:#aaa;font-size:13px;';
            item.appendChild(transEl);

            if (example.translationEn) {
                const transEnEl = document.createElement('div');
                transEnEl.textContent = `(${example.translationEn})`;
                transEnEl.style.cssText = 'margin-left:20px;color:#7ab3c8;font-size:12px;';
                item.appendChild(transEnEl);
            }

            if (highlight?.note) {
                const noteEl = document.createElement('div');
                noteEl.textContent = `※「${highlight.form}」= ${highlight.note}`;
                noteEl.style.cssText = 'margin-left:20px;margin-top:2px;color:#9999cc;font-size:12px;';
                item.appendChild(noteEl);
            }

            if (example.source) {
                const sourceEl = document.createElement('div');
                sourceEl.textContent = `※出典: ${example.source}`;
                sourceEl.style.cssText = 'margin-left:20px;margin-top:2px;color:#888;font-size:12px;';
                item.appendChild(sourceEl);
            }
        });

        item.appendChild(this.buildDictLinksEl(entry.word));

        return item;
    }

    private buildDictLinksEl(word: string): HTMLElement {
        const q = encodeURIComponent(word);
        const links: Array<{ label: string; url: string }> = [
            { label: 'weblio古語', url: `https://kobun.weblio.jp/content/${q}` },
            { label: 'コトバンク', url: `https://kotobank.jp/search?q=${q}&t=ja` },
        ];

        const row = document.createElement('div');
        row.style.cssText = 'margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;';

        for (const { label, url } of links) {
            const a = document.createElement('a');
            a.textContent = label;
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.style.cssText = [
                'font-size:12px',
                'padding:2px 8px',
                'border:1px solid rgba(168,218,220,0.5)',
                'border-radius:3px',
                'color:#a8dadc',
                'text-decoration:none',
            ].join(';');
            row.appendChild(a);
        }

        return row;
    }

    private buildHighlightedText(sentence: string, highlight: Highlight): DocumentFragment {
        const fragment = document.createDocumentFragment();
        const idx = sentence.indexOf(highlight.form);
        if (idx < 0) {
            fragment.appendChild(document.createTextNode(sentence));
            return fragment;
        }
        if (idx > 0) fragment.appendChild(document.createTextNode(sentence.slice(0, idx)));
        const span = document.createElement('span');
        span.textContent = highlight.form;
        span.style.cssText = 'color:#ffd166;font-weight:bold;';
        fragment.appendChild(span);
        const after = sentence.slice(idx + highlight.form.length);
        if (after) fragment.appendChild(document.createTextNode(after));
        return fragment;
    }

    private destroyOverlay() {
        this.stopFollowing?.();
        this.stopFollowing = null;
        this.stopRotateNotice?.();
        this.stopRotateNotice = null;
        if (this.rotateNoticeEl) {
            this.rotateNoticeEl.remove();
            this.rotateNoticeEl = null;
        }
        if (this.overlayEl) {
            this.overlayEl.remove();
            this.overlayEl = null;
        }
    }
}
