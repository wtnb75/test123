// bouncewave's wordless screens (AGENTS.md 4.7): the start guide, the pause overlay, the rotate notice and
// the Result buttons are icons/English words only, with no instruction text.
//
//   scripts/qa/up.sh bouncewave
//   scripts/qa/run.sh bouncewave scripts/qa/bouncewave-wordless.mjs /tmp/bouncewave-wordless
//
// Photographs Title, the start guide, the pause overlay and Result at three sizes of AGENTS.md 4.6
// (phone portrait 390 x 844, iPhone SE portrait 375 x 550, PC 1280 x 720), then the rotate notice on an
// iPhone SE landscape viewport (667 x 310) in Game and on Title. Look at the shots: every state must be
// readable without Japanese and without clipped or overlapping icons. Button tap targets at 44 CSS px are
// checked by the unit test in bouncewave/src/game/logic/screen.test.ts; SE landscape uses the keyboard.
import { BASE, launch, newPage, report, setHidden, shot, sleep, waitForQa } from './lib.mjs';

const SIZES = [
    ['390x844', 390, 844],
    ['375x550', 375, 550],
    ['1280x720', 1280, 720],
];

const browser = await launch();
try {
    for (const [name, width, height] of SIZES) {
        const page = await newPage(browser, name, { viewport: { width, height }, hasTouch: width < 1000 });
        await page.goto(BASE);
        await page.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
        await sleep(1500);
        await shot(page, `${name}-01-title`);

        await page.keyboard.press('Enter');
        await waitForQa(page, () => window.__qa?.scene === 'Game');
        await sleep(150);
        await shot(page, `${name}-02-start-guide`);

        // The page going hidden auto-pauses the game; the veil shows PAUSE with the play icon.
        await setHidden(page, true);
        await waitForQa(page, () => window.__qa?.paused === true);
        await sleep(150);
        await shot(page, `${name}-03-pause`);
        await setHidden(page, false);
        await sleep(100);
        await page.keyboard.press('Space');
        await waitForQa(page, () => window.__qa?.paused === false);

        // End the run at once and photograph the Result screen (RETRY / TITLE).
        await page.evaluate(() => {
            window.__qa.run.lives = 0;
        });
        await waitForQa(page, () => window.__qa?.phase === 'ending');
        await sleep(1800);
        await shot(page, `${name}-04-result`);
        await page.context().close();
    }

    // The rotate notice in Game on a small landscape viewport, with the icon only.
    const game = await newPage(browser, 'se-landscape-game', { viewport: { width: 390, height: 844 }, hasTouch: true });
    await game.goto(BASE);
    await game.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(game, () => window.__qa?.scene === 'Title', undefined, 15000);
    await game.keyboard.press('Enter');
    await waitForQa(game, () => window.__qa?.scene === 'Game');
    await game.setViewportSize({ width: 667, height: 310 });
    await waitForQa(game, () => window.__qa?.prompt === true);
    await sleep(250);
    await shot(game, '667x310-05-rotate-game');
    await game.context().close();

    // The rotate notice as the Title opens on an iPhone SE in landscape (the usual way it shows).
    const title = await newPage(browser, 'se-landscape-title', { viewport: { width: 667, height: 310 }, hasTouch: true });
    await title.goto(BASE);
    await title.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(title, () => window.__qa?.scene === 'Title', undefined, 15000);
    await sleep(1200);
    await shot(title, '667x310-06-rotate-title');
    await title.context().close();
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
