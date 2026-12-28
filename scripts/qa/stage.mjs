// Dev-only stage selection for games using shared/dev-stage (docs: shared/dev-stage/README.md).
//
//   scripts/qa/up.sh <game-dir> [port]
//   scripts/qa/run.sh <game-dir> scripts/qa/stage.mjs /tmp/<game>-stage
//
// Checks, in the dev build only (window.__qa.gotoStage exists here):
//   1. `?stage=999` clamps to the game's last stage (also learns how many stages the game has).
//   2. `__qa.gotoStage(n)` moves to stage n, and `gotoStage(999)` clamps to the last stage.
//   3. `?stage=2` followed by START (Enter) begins on stage 2.
//   4. `?stage=0` (below 1) is ignored and begins on stage 1.
//
// Reads the current stage from `__qa.stage` (moleroll, match3) or `__qa.state.stage` (stepup).
import { BASE, launch, newPage, report, shot, waitForQa } from './lib.mjs';

const failures = [];
const READ_STAGE = () => {
    const qa = window.__qa;
    return qa?.stage ?? qa?.state?.stage ?? null;
};

/** Current 1-based stage shown by the game's dev-only `__qa` (null while not in Game). */
async function stageOf(page) {
    return page.evaluate(READ_STAGE);
}

async function openWithStage(browser, tag, stage) {
    const url = new URL(BASE);
    url.searchParams.set('stage', String(stage));
    const page = await newPage(browser, tag, { viewport: { width: 1024, height: 768 }, hasTouch: false });
    await page.goto(url.toString());
    await page.waitForSelector('canvas');
    await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
    await shot(page, `${tag}_title`);
    await page.keyboard.press('Enter');
    await waitForQa(
        page,
        () => {
            const qa = window.__qa;
            const current = qa?.stage ?? qa?.state?.stage;
            return qa?.scene === 'Game' && typeof current === 'number';
        },
        undefined,
        10000,
    );
    const current = await stageOf(page);
    await shot(page, `${tag}_game`);
    return { page, current };
}

const browser = await launch();
try {
    const clamp = await openWithStage(browser, 'clamp', 999);
    const max = clamp.current;
    if (max >= 2) console.log(`PASS ?stage=999 clamps to max stage ${max}`);
    else failures.push(`?stage=999 started at stage ${max} (expected the last stage)`);
    if (max >= 2) {
        const target = max >= 3 ? max - 1 : 1;
        await clamp.page.evaluate((n) => window.__qa.gotoStage(n), target);
        await waitForQa(
            clamp.page,
            (n) => (window.__qa?.stage ?? window.__qa?.state?.stage) === n,
            target,
            10000,
        );
        const moved = await stageOf(clamp.page);
        if (moved === target) console.log(`PASS __qa.gotoStage(${target}) moved to stage ${target}`);
        else failures.push(`__qa.gotoStage(${target}) left the stage at ${moved}`);
        await shot(clamp.page, `goto_${target}`);
        await clamp.page.evaluate((n) => window.__qa.gotoStage(n), 999);
        await waitForQa(
            clamp.page,
            (n) => (window.__qa?.stage ?? window.__qa?.state?.stage) === n,
            max,
            10000,
        );
        const clamped = await stageOf(clamp.page);
        if (clamped === max) console.log(`PASS __qa.gotoStage(999) clamps to stage ${max}`);
        else failures.push(`__qa.gotoStage(999) left the stage at ${clamped}`);
        await shot(clamp.page, 'goto_clamp');
    }
    await clamp.page.context().close();

    const two = await openWithStage(browser, 'query2', 2);
    if (two.current === 2) console.log('PASS ?stage=2 starts at stage 2');
    else failures.push(`?stage=2 started at stage ${two.current}`);
    await two.page.context().close();

    const zero = await openWithStage(browser, 'query0', 0);
    if (zero.current === 1) console.log('PASS ?stage=0 is ignored and starts at stage 1');
    else failures.push(`?stage=0 started at stage ${zero.current}`);
    await zero.page.context().close();
} finally {
    await browser.close();
}

const n = report();
console.log(failures.length > 0 ? `FAILED: ${failures.join('; ')}` : 'DONE');
process.exit(n || failures.length > 0 ? 1 : 0);
