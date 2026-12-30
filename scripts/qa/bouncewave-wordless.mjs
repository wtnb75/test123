// bouncewave's wordless screens (AGENTS.md 4.7): the start guide, the pause overlay, the rotate notice and
// the Result buttons are icons/English words only, with no instruction text.
//
//   scripts/qa/up.sh bouncewave
//   scripts/qa/run.sh bouncewave scripts/qa/bouncewave-wordless.mjs /tmp/bouncewave-wordless
//
// Takes one page from Title through Game (start guide), pause, the rotate notice on an SE landscape viewport,
// and Result. Then photographs the rotate notice on the Title at the same SE landscape size. Look at the shots:
// every state must be readable without Japanese and without clipped icons.
import { BASE, launch, newPage, report, setHidden, shot, sleep, waitForQa } from './lib.mjs';

const browser = await launch();
try {
    const page = await newPage(browser, 'portrait', { viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(BASE);
    await page.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
    await sleep(1500);
    await shot(page, '01-title');

    await page.keyboard.press('Enter');
    await waitForQa(page, () => window.__qa?.scene === 'Game');
    await sleep(150);
    await shot(page, '02-start-guide');

    // The page going hidden auto-pauses the game; the veil shows PAUSE with the play icon.
    await setHidden(page, true);
    await waitForQa(page, () => window.__qa?.paused === true);
    await sleep(150);
    await shot(page, '03-pause');
    await setHidden(page, false);
    await sleep(100);
    await page.keyboard.press('Space');
    await waitForQa(page, () => window.__qa?.paused === false);

    // The rotate notice appears on a small landscape viewport, with the icon only.
    await page.setViewportSize({ width: 667, height: 310 });
    await waitForQa(page, () => window.__qa?.prompt === true);
    await sleep(250);
    await shot(page, '04-rotate-game');
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForQa(page, () => window.__qa?.prompt === false);

    // End the run at once and photograph the Result screen (RETRY / TITLE).
    await page.evaluate(() => {
        window.__qa.run.lives = 0;
    });
    await waitForQa(page, () => window.__qa?.phase === 'ending');
    await sleep(1800);
    await shot(page, '05-result');
    await page.context().close();

    // The rotate notice as the Title opens on an iPhone SE in landscape (the usual way it shows).
    const title = await newPage(browser, 'se-landscape', { viewport: { width: 667, height: 310 }, hasTouch: true });
    await title.goto(BASE);
    await title.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(title, () => window.__qa?.scene === 'Title', undefined, 15000);
    await sleep(1200);
    await shot(title, '06-rotate-title');
    await title.context().close();
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
