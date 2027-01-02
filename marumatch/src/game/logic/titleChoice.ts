// The Title's choice: a CPU strength, or two people taking turns on one screen.
import {
    CPU_LEVEL_STORAGE_KEY, CPU_LEVELS, type CpuLevel, DEFAULT_CPU_LEVEL, resolveStorage, type StorageLike,
} from './cpuLevel';

/** Stored value for the two-player mode, beside the three CPU strengths. */
export const TWO_PLAYER = 'two';
export type TitleChoice = CpuLevel | typeof TWO_PLAYER;

/** From the weakest CPU strength to the strongest, then the two-player mode, as laid out on the Title. */
export const TITLE_CHOICES: readonly TitleChoice[] = [...CPU_LEVELS, TWO_PLAYER];

/** Anything other than a stored choice means the default CPU strength, "normal". */
export const parseTitleChoice = (raw: string | null): TitleChoice =>
    TITLE_CHOICES.find((choice) => choice === raw) ?? DEFAULT_CPU_LEVEL;

export const readTitleChoice = (storage?: StorageLike | null): TitleChoice => {
    try {
        return parseTitleChoice(resolveStorage(storage)?.getItem(CPU_LEVEL_STORAGE_KEY) ?? null);
    } catch {
        return DEFAULT_CPU_LEVEL;
    }
};

/** Saving is best effort: when it fails, the choice still applies to this session. */
export const writeTitleChoice = (choice: TitleChoice, storage?: StorageLike | null): void => {
    try {
        resolveStorage(storage)?.setItem(CPU_LEVEL_STORAGE_KEY, choice);
    } catch {
        // Ignored: a browser that refuses storage still lets the player choose.
    }
};
