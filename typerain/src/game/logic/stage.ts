// The stage banner shown briefly when the longest word grows (docs/spec.md "演出・UI（Game）").
// Presentation only: it reads the elapsed time and never touches the rules, score or lives.
import { STAGE_BANNER_MS, WORD_MAX_LEN_START } from '../params';
import { maxLenAt } from './difficulty';

/** The stage number for a longest-word length: the starting 4 is level 1, 5 is level 2, ... */
export const stageLevel = (maxLen: number): number => maxLen - WORD_MAX_LEN_START + 1;

/** What the banner says: "LEVEL 2". */
export const stageText = (level: number): string => `LEVEL ${level}`;

const BANNER_SEC = STAGE_BANNER_MS / 1000;

/**
 * Watches the run's elapsed time for a rise of the longest word length and keeps the banner's remaining
 * time. Its clock only moves through `step`, so paused frames (no dt) freeze the banner with the game.
 */
export class StageBanner {
    private maxLen = WORD_MAX_LEN_START;
    private current: { level: number; left: number } | null = null;

    /** The stage number on screen, or null when the banner is hidden. */
    get level(): number | null {
        return this.current?.level ?? null;
    }

    /** Seconds left on the banner (0 when hidden). */
    get remaining(): number {
        return this.current?.left ?? 0;
    }

    /** Opacity of the banner: 1 when it appears, fading linearly to 0 over STAGE_BANNER_MS. */
    get alpha(): number {
        if (!this.current) return 0;
        return Math.min(1, Math.max(0, this.current.left / BANNER_SEC));
    }

    /**
     * Advances the banner by `dt` seconds of game time and checks `elapsed`. Returns the new stage number the
     * first time the longest word length is seen risen (one report per rise), otherwise null.
     */
    step(dt: number, elapsed: number): number | null {
        if (this.current) {
            this.current.left -= dt;
            if (this.current.left <= 0) this.current = null;
        }
        const maxLen = maxLenAt(elapsed);
        if (maxLen <= this.maxLen) return null;
        this.maxLen = maxLen;
        const level = stageLevel(maxLen);
        this.current = { level, left: BANNER_SEC };
        return level;
    }
}
