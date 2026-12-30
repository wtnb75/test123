// typerain wordless screens (B-262): the Title demo beats, the first-operation guide, the keyboard hint,
// the pause veil, Result, the rotate notice and the four screen sizes.
//
//   scripts/qa/up.sh typerain
//   scripts/qa/run.sh typerain scripts/qa/typerain-wordless.mjs /tmp/typerain-wordless
import { BASE, launch, newPage, report, setHidden, shot, sleep, tap, waitForQa } from './lib.mjs';

const failures = [];
const check = (ok, message) => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
    if (!ok) failures.push(message);
};
const qa = (page) =>
    page.evaluate(() => {
        const source = window.__qa;
        if (!source) return null;
        const out = {};
        for (const key of Object.getOwnPropertyNames(source)) {
            const value = source[key];
            if (typeof value !== 'function') out[key] = value;
        }
        return JSON.parse(JSON.stringify(out));
    });

async function openTitle(browser, tag, w, h) {
    const page = await newPage(browser, tag, { viewport: { width: w, height: h }, hasTouch: true });
    await page.goto(BASE);
    await page.waitForSelector('canvas');
    await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
    return page;
}

async function sizeShot(page, name, w, h, expectedH) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(300);
    const state = await qa(page);
    await shot(page, name);
    check(state?.size?.h === expectedH, `${name}: logical height ${state?.size?.h} (expected ${expectedH})`);
}

const browser = await launch();
try {
    // --- Title at 375 x 550, then the demo beats and the other sizes ---
    const page = await openTitle(browser, 'main', 375, 550);
    // Wait for the state after each clear (not mid-typing) so the shots show the word gone and the life restored.
    await waitForQa(
        page,
        () => window.__qa?.demoBeat === 1 && window.__qa?.demoWord === null && window.__qa?.demoScore === 30,
        undefined,
        8000,
    );
    const cleared = await qa(page);
    await shot(page, 'title_demo_clear');
    console.log('title clear beat', JSON.stringify(cleared));
    check(cleared?.demoScore === 30 && cleared?.demoWord === null, 'title demo clears cat and scores 30');
    await waitForQa(
        page,
        () => window.__qa?.demoBeat === 2 && window.__qa?.demoWord === null && window.__qa?.demoLives === 2,
        undefined,
        8000,
    );
    const landed = await qa(page);
    await shot(page, 'title_demo_floor');
    console.log('title floor beat', JSON.stringify(landed));
    check(landed?.demoLives === 2 && landed?.demoWord === null, 'title demo lands dog and loses a life');
    await waitForQa(
        page,
        () =>
            window.__qa?.demoBeat === 3 &&
            window.__qa?.demoWord === null &&
            window.__qa?.demoLives === 3 &&
            window.__qa?.demoScore === 60,
        undefined,
        8000,
    );
    const healed = await qa(page);
    await shot(page, 'title_demo_gold');
    console.log('title gold beat', JSON.stringify(healed));
    check(
        healed?.demoLives === 3 && healed?.demoScore === 60 && healed?.demoWord === null,
        'title demo clears the gold key and restores a life',
    );

    for (const [name, w, h, expectedH] of [
        ['title_375x550', 375, 550, 528],
        ['title_667x310', 667, 310, 240],
        ['title_390x844', 390, 844, 779],
        ['title_1280x720', 1280, 720, 240],
    ]) {
        await page.setViewportSize({ width: w, height: h });
        await sleep(300);
        await waitForQa(page, () => window.__qa?.demoWord !== null, undefined, 5000);
        const state = await qa(page);
        await shot(page, name);
        check(state?.size?.h === expectedH, `${name}: logical height ${state?.size?.h} (expected ${expectedH})`);
    }

    // --- Start the Game at 375 x 550 (Enter), guide and sizes ---
    await page.setViewportSize({ width: 375, height: 550 });
    await sleep(200);
    await page.keyboard.press('Enter');
    await waitForQa(page, () => window.__qa?.scene === 'Game', undefined, 5000);
    await waitForQa(page, () => window.__qa?.guide === true, undefined, 5000);
    await shot(page, 'game_guide');
    const guide = await qa(page);
    const firstLetters = (guide?.words ?? []).map((w) => w.text[0]);
    check(guide?.guide === true && (guide?.guideLetter ?? '').length === 1 && firstLetters.includes(guide.guideLetter), 'guide shows the first letter of a word');
    console.log('game guide', JSON.stringify({ guide: guide?.guide, guideLetter: guide?.guideLetter, words: guide?.words }));

    for (const [name, w, h, expectedH] of [
        ['game_667x310', 667, 310, 240],
        ['game_1280x720', 1280, 720, 240],
        ['game_390x844', 390, 844, 779],
    ]) {
        await sizeShot(page, name, w, h, expectedH);
    }

    // Back to 375 x 550: blur the hidden input -> keyboard hint; wait for the guide to expire.
    await page.setViewportSize({ width: 375, height: 550 });
    await sleep(200);
    await page.evaluate(() => document.activeElement?.blur());
    await waitForQa(page, () => window.__qa?.guide === false, undefined, 9000);
    await shot(page, 'game_keyboard_hint');
    console.log('keyboard hint', JSON.stringify(await qa(page)));

    // Auto-pause on hidden, then resume with a tap.
    await setHidden(page, true);
    await waitForQa(page, () => window.__qa?.paused === true, undefined, 5000);
    await sleep(150);
    await shot(page, 'game_paused');
    await setHidden(page, false);
    await sleep(150);
    await tap(page, { width: 360, height: 528 }, 180, 300);
    await waitForQa(page, () => window.__qa?.paused === false, undefined, 5000);
    check(true, 'pause veil shown and resumed by a tap');

    // --- Let the lives run out -> Result at the four sizes ---
    await waitForQa(page, () => window.__qa?.scene === 'Result', undefined, 75000);
    await sleep(600); // past the Result input guard (RESULT_INPUT_MS)
    await shot(page, 'result_375x550');
    const result = await qa(page);
    console.log('result', JSON.stringify(result));
    check(result?.scene === 'Result', 'reached Result');
    for (const [name, w, h, expectedH] of [
        ['result_667x310', 667, 310, 240],
        ['result_390x844', 390, 844, 779],
        ['result_1280x720', 1280, 720, 240],
    ]) {
        await sizeShot(page, name, w, h, expectedH);
    }

    // The rotate notice (landscape, too small) shows as an icon on any Scene.
    await page.setViewportSize({ width: 667, height: 150 });
    await waitForQa(page, () => window.__qa?.guard === true, undefined, 5000);
    await sleep(150);
    await shot(page, 'rotate_notice');
    console.log('rotate notice', JSON.stringify(await qa(page)));
    await page.context().close();
} finally {
    await browser.close();
}

const n = report();
console.log(failures.length > 0 ? `FAILED: ${failures.join(' | ')}` : 'DONE');
process.exit(n || failures.length > 0 ? 1 : 0);
