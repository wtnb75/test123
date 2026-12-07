import { describe, expect, it } from 'vitest';
import { WORDS } from './words';

// The 37 words of the list before it grew to 108; they keep their order at the head of each length's row.
const ORIGINAL_BY_LENGTH: Record<number, string[]> = {
    3: ['CAT', 'DOG', 'SUN', 'SKY', 'KEY', 'CUP'],
    4: ['BIRD', 'MOON', 'TREE', 'FISH', 'BOOK', 'RAIN', 'STAR'],
    5: ['APPLE', 'WATER', 'GREEN', 'LIGHT', 'MUSIC', 'RIVER'],
    6: ['ORANGE', 'FLOWER', 'SCHOOL', 'WINDOW', 'FRIEND', 'GARDEN'],
    7: ['WEATHER', 'MORNING', 'KITCHEN', 'LIBRARY', 'JOURNEY', 'PICTURE'],
    8: ['ELEPHANT', 'MOUNTAIN', 'BIRTHDAY', 'UMBRELLA', 'HOSPITAL', 'TREASURE'],
};

const ORIGINAL_MEANINGS: Record<string, string> = {
    CAT: 'ねこ', DOG: 'いぬ', SUN: '太陽', SKY: '空', KEY: 'かぎ', CUP: 'カップ',
    BIRD: '鳥', MOON: '月', TREE: '木', FISH: '魚', BOOK: '本', RAIN: '雨', STAR: '星',
    APPLE: 'りんご', WATER: '水', GREEN: '緑', LIGHT: '光', MUSIC: '音楽', RIVER: '川',
    ORANGE: 'オレンジ', FLOWER: '花', SCHOOL: '学校', WINDOW: '窓', FRIEND: '友だち', GARDEN: '庭',
    WEATHER: '天気', MORNING: '朝', KITCHEN: '台所', LIBRARY: '図書館', JOURNEY: '旅', PICTURE: '絵',
    ELEPHANT: '象', MOUNTAIN: '山', BIRTHDAY: '誕生日', UMBRELLA: '傘', HOSPITAL: '病院', TREASURE: '宝物',
};

const wordsOfLength = (n: number): string[] => WORDS.filter((w) => w.en.length === n).map((w) => w.en);

describe('word list (docs/spec.md "単語リスト")', () => {
    it('has 108 distinct words', () => {
        expect(WORDS).toHaveLength(108);
        expect(new Set(WORDS.map((w) => w.en)).size).toBe(108);
    });

    it('writes every English word in uppercase A-Z, 3 to 8 letters, with a meaning', () => {
        for (const w of WORDS) {
            if (!/^[A-Z]{3,8}$/.test(w.en)) expect.fail(`bad word ${w.en}`);
            if (w.ja.length === 0) expect.fail(`no meaning for ${w.en}`);
        }
    });

    it('has 18 words of each length 3 to 8 (so the weights sum to 18 * (3+3+3+2+2+1) = 252)', () => {
        const byLength = [3, 4, 5, 6, 7, 8].map((n) => wordsOfLength(n).length);
        expect(byLength).toEqual([18, 18, 18, 18, 18, 18]);
    });

    it('keeps meanings to 6 characters or fewer, with no English letters', () => {
        for (const w of WORDS) {
            if (w.ja.length > 6) expect.fail(`meaning too long for ${w.en}: ${w.ja}`);
            if (/[A-Za-z]/.test(w.ja)) expect.fail(`English letters in the meaning of ${w.en}: ${w.ja}`);
            // hiragana, katakana (with the long-vowel mark) and kanji only
            if (!/^[ぁ-ゖァ-ヺー一-鿿]+$/.test(w.ja)) {
                expect.fail(`unexpected characters in the meaning of ${w.en}: ${w.ja}`);
            }
        }
    });

    it('keeps the original 37 words with their meanings, first in each length and in the same order', () => {
        for (const [n, originals] of Object.entries(ORIGINAL_BY_LENGTH)) {
            expect(wordsOfLength(Number(n)).slice(0, originals.length)).toEqual(originals);
        }
        for (const [en, ja] of Object.entries(ORIGINAL_MEANINGS)) {
            expect(WORDS.find((w) => w.en === en)?.ja, en).toBe(ja);
        }
    });

    it('lists the words by length, 3 letters first and 8 letters last', () => {
        const lengths = WORDS.map((w) => w.en.length);
        expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
        expect(WORDS[0].en).toBe('CAT');
        expect(WORDS[WORDS.length - 1].en).toBe('AIRPLANE');
    });
});
