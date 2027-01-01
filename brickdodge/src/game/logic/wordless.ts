// Pure, Phaser-free screen texts of the wordless screens (AGENTS.md 4.7): numbers, symbols and common
// English words only. The shapes (result markers, pause icon, Title figure) are drawn by the Scenes.
import { STEP_OVER_POINTS, STOMP_POINTS } from '../params';
import type { Score } from './step';

export const GAME_NAME = 'BRICK DODGE';

/** The play screen HUD: score, best and stage, each built from numbers only. */
export interface HudTexts {
    score: string;
    best: string;
    stage: string;
}

export function scoreText(total: number): string {
    return `SCORE ${total}`;
}

export function stageText(stage: number, stageCount: number): string {
    return `STAGE ${stage}/${stageCount}`;
}

export function stageBannerText(stage: number, stageCount: number): string {
    return stageText(stage, stageCount);
}

/** `BEST 4560`, or `BEST -` when there is no record yet. The best is built from the score only. */
export function bestText(best: number | null): string {
    return best === null ? 'BEST -' : `BEST ${best}`;
}

export function hudTexts(total: number, best: number | null, stage: number, stageCount: number): HudTexts {
    return { score: scoreText(total), best: bestText(best), stage: stageText(stage, stageCount) };
}

/** Popup texts after a stomp or a step-over, and their colours (stomp white, step-over yellow). */
export type PopupKind = 'stomp' | 'stepOver';
export const POPUP_COLORS: Record<PopupKind, string> = {
    stomp: '#ffffff',
    stepOver: '#ffeb3b',
};
export function popupText(kind: PopupKind): string {
    return `+${kind === 'stomp' ? STOMP_POINTS : STEP_OVER_POINTS}`;
}

/** One breakdown row of the result: a pictogram and the points it gave. */
export type ResultMarker = 'survival' | 'stepOver' | 'stomp' | 'escape';
export const RESULT_MARKERS: readonly ResultMarker[] = ['survival', 'stepOver', 'stomp', 'escape'];
/** One distinct colour per marker, so the rows are told apart by shape and colour. */
export const RESULT_MARKER_COLORS: Record<ResultMarker, number> = {
    survival: 0xffffff,
    stepOver: 0xffeb3b,
    stomp: 0x00e5ff,
    escape: 0xff8a80,
};

export const PAUSE_TITLE = 'PAUSED';
export const RESULT_HEADING_CLEAR = 'ALL CLEAR';
export const RESULT_HEADING_HIT = 'GAME OVER';
export const RESULT_NEW_BEST = 'NEW BEST!';
export const RESULT_RETRY = 'RETRY';
export const RESULT_TITLE = 'TITLE';

export interface ResultRow {
    marker: ResultMarker;
    text: string;
}

export interface ResultView {
    heading: string;
    rows: ResultRow[];
    total: string;
    newBest: boolean;
    retry: string;
    title: string;
}

/** The result panel: heading, breakdown rows (escape only when it scored), score, new-best flag and buttons. */
export function resultView(cleared: boolean, points: Score, isNew: boolean): ResultView {
    const rows: ResultRow[] = [
        { marker: 'survival', text: `+${points.survival}` },
        { marker: 'stepOver', text: `+${points.stepOver}` },
        { marker: 'stomp', text: `+${points.stomp}` },
    ];
    if (points.escape > 0) rows.push({ marker: 'escape', text: `+${points.escape}` });
    return {
        heading: cleared ? RESULT_HEADING_CLEAR : RESULT_HEADING_HIT,
        rows,
        total: scoreText(points.total),
        newBest: isNew,
        retry: RESULT_RETRY,
        title: RESULT_TITLE,
    };
}
