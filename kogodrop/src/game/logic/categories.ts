import { POS_CATEGORY_VALUES, type PosCategory, type PosValue } from './types';

export const POS_CATEGORY_LABELS: Record<PosCategory, string> = {
    adjective: '形容詞',
    verb: '動詞',
    adverb: '副詞',
    other: 'その他',
};

/** Groups a word's detailed part of speech into one of the four Title categories. */
export const getPosCategory = (pos: PosValue): PosCategory => {
    if (pos.startsWith('形容詞')) return 'adjective';
    if (pos.startsWith('動詞')) return 'verb';
    if (pos === '副詞') return 'adverb';
    return 'other';
};

/** Canonical selected list; omitted, empty or all-invalid means all categories. */
export const categoriesOrDefault = (categories?: readonly PosCategory[]): PosCategory[] => {
    if (!categories || categories.length === 0) return [...POS_CATEGORY_VALUES];
    const selected = new Set(categories);
    const normalized = POS_CATEGORY_VALUES.filter((category) => selected.has(category));
    return normalized.length > 0 ? normalized : [...POS_CATEGORY_VALUES];
};

/** Toggles a category while keeping at least one selected (returns canonical order). */
export const toggleCategory = (
    selected: readonly PosCategory[],
    category: PosCategory
): PosCategory[] => {
    const current = categoriesOrDefault(selected);
    if (current.includes(category)) {
        if (current.length <= 1) return current;
        return current.filter((c) => c !== category);
    }
    const next = new Set([...current, category]);
    return POS_CATEGORY_VALUES.filter((c) => next.has(c));
};
