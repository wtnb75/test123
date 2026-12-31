// Which stage a Title start press begins (docs/spec/title-demo.md "input"). Pure logic, no Phaser.
import { START_KEYS, type RawInput } from './input';
import type { TitleStart } from './stage';
import { onSecondaryButton } from './titleLayout';

/**
 * The stage a press on the Title starts, or null when there is no start press this frame. Space / Enter
 * start the primary stage (the resume stage when there is one). A tap starts the secondary `STAGE 1`
 * stage when it lands on that button, and the primary stage anywhere else (the buttons are markers; a
 * tap anywhere still starts the game, as with the single START button).
 */
export function titleStartStage(raw: RawInput, start: TitleStart): number | null {
    if (raw.pressPoints.length > 0) {
        if (start.secondary !== null && raw.pressPoints.some((p) => onSecondaryButton(p.x, p.y))) {
            return start.secondary.stage;
        }
        return start.primary.stage;
    }
    return START_KEYS.some((code) => raw.pressedKeys.has(code)) ? start.primary.stage : null;
}
