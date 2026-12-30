// primtris's wordless screens (AGENTS.md 4.7): the Title hint guide, the first-operation guide in Game,
// the pause play icon and the Result best text are icons/numbers/common English words only.
//
//   scripts/qa/up.sh primtris
//   scripts/qa/run.sh primtris scripts/qa/primtris-wordless.mjs /tmp/primtris-wordless
//
// Photographs Title, the Game guide (move, release, gone), pause and Result at the four sizes of
// AGENTS.md 4.6 (390 x 844, 375 x 550, 667 x 310, 1280 x 720). Look at the shots: nothing may be clipped
// or overlap, and no Japanese may show. Existing buttons keep their sizes (Title START and Result
// buttons are under 44 CSS px on 375 x 550 and are backed by Enter / T, as in docs/spec.md).
import { BASE, launch, newPage, report, setHidden, shot, sleep, waitForQa } from './lib.mjs';

const SIZES = [
    ['390x844', 390, 844],
    ['375x550', 375, 550],
    ['667x310', 667, 310],
    ['1280x720', 1280, 720],
];

const browser = await launch();
try {
    for (const [name, width, height] of SIZES) {
        const page = await newPage(browser, name, { viewport: { width, height }, hasTouch: width < 1000 });
        await page.goto(BASE);
        await page.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
        await sleep(900);
        await shot(page, `${name}-01-title`);

        // Start a 4-digit run (default 2 -> right, right) so a couple of wrong drops end the run at capacity 7.
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await waitForQa(page, () => window.__qa?.scene === 'Game');
        await waitForQa(page, () => window.__qa?.read().ready === true);
        await waitForQa(page, () => window.__qa?.read().guide === 'move');
        await sleep(120);
        await shot(page, `${name}-02-guide-move`);

        await page.keyboard.press('ArrowRight');
        await waitForQa(page, () => window.__qa?.read().guide === 'release');
        await sleep(120);
        await shot(page, `${name}-03-guide-release`);

        // The page going hidden auto-pauses the game; the veil shows PAUSED with the play icon.
        await setHidden(page, true);
        await waitForQa(page, () => window.__qa?.read().paused === true);
        await sleep(150);
        await shot(page, `${name}-04-pause`);
        await setHidden(page, false);
        await sleep(100);
        await page.keyboard.press('Space');
        await waitForQa(page, () => window.__qa?.read().paused === false);

        // Drop the first number into P (right three times): the guide must be gone after the first drop.
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await waitForQa(page, () => window.__qa?.read().ready === true, undefined, 9000);
        await waitForQa(page, () => window.__qa?.read().guide === 'none');
        await sleep(120);
        await shot(page, `${name}-05-guide-gone`);

        // Drop more numbers into P: composites leave 4 digits there, so the next one ends the run.
        for (let i = 1; i < 6; i += 1) {
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('Enter');
            const ready = await waitForQa(page, () => window.__qa?.read().ready === true, undefined, 9000)
                .then(() => true, () => false);
            if (!ready) {
                break;
            }
        }
        await sleep(2600);
        await shot(page, `${name}-06-result`);
        await page.context().close();
    }
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
