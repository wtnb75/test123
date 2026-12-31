// Which stage and difficulty a Title press chooses (docs/spec/title-demo.md "input", docs/spec.md "difficulty").
// Pure logic, no Phaser.
import type { Difficulty } from './difficulty';
import { START_KEYS, type RawInput } from './input';
import type { TitleStart } from './stage';
import { onDifficultyIcon, onSecondaryButton } from './titleLayout';

/** The difficulty whose icon a press landed on this frame, or null when no press is on an icon. */
export function titleDifficultyPick(raw: RawInput): Difficulty | null {
    for (const p of raw.pressPoints) {
        const picked = onDifficultyIcon(p.x, p.y);
        if (picked !== null) return picked;
    }
    return null;
}

/**
 * The stage a press on the Title starts, or null when there is no start press this frame. Space / Enter
 * start the primary stage (the resume stage when there is one). A tap starts the secondary `STAGE 1`
 * stage when it lands on that button, and the primary stage anywhere else (the buttons are markers; a
 * tap anywhere still starts the game, as with the single START button). A tap on a difficulty icon only
 * picks the difficulty and never starts the game.
 */
export function titleStartStage(raw: RawInput, start: TitleStart): number | null {
    // A press on a difficulty icon picks the difficulty; it is not a start press.
    const presses = raw.pressPoints.filter((p) => onDifficultyIcon(p.x, p.y) === null);
    if (presses.length > 0) {
        if (start.secondary !== null && presses.some((p) => onSecondaryButton(p.x, p.y))) {
            return start.secondary.stage;
        }
        return start.primary.stage;
    }
    if (raw.pressPoints.length > 0) return null;
    return START_KEYS.some((code) => raw.pressedKeys.has(code)) ? start.primary.stage : null;
}
