// flipbreak's wordless screens (AGENTS.md 4.7): the Title with its demo fingers, the first-operation
// guide in Game, the pause overlay (PAUSED + play icon), the rotate notice (phone + turning arrow) on
// an SE landscape viewport, and the Result buttons (RETRY / TITLE). No Japanese sentences are shown.
//
//   scripts/qa/up.sh flipbreak
//   scripts/qa/run.sh flipbreak scripts/qa/flipbreak-wordless.mjs /tmp/flipbreak-wordless
//
// Look at the shots: every state must be readable without Japanese and without clipped icons. The
// dev-only `window.__qaDemo.guide` tells which demo finger is showing (left, right, plunger hold / release).
import { BASE, launch, newPage, report, setHidden, shot, sleep, waitForQa } from './lib.mjs';

/** Drops every ball (three lives) and waits for the Result screen. */
async function toResult(page) {
    for (let i = 0; i < 3; i++) {
        await page.evaluate(() => window.__qa?.dropBall?.());
        await sleep(500);
        if ((await page.evaluate(() => window.__qa?.scene ?? null)) !== 'Game') break;
    }
    await sleep(1800);
}

const browser = await launch();
try {
    const page = await newPage(browser, 'portrait', { viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(BASE);
    await page.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);
    await shot(page, '01-title');

    // The bot charging the plunger: the plunger finger shows on the lane ball.
    await waitForQa(page, () => window.__qaDemo?.guide?.plunger === 'hold', undefined, 10000);
    await shot(page, '02-title-plunger-hold');
    // Letting go: the release ring expands from the ball.
    await waitForQa(page, () => window.__qaDemo?.guide?.plunger === 'release', undefined, 10000);
    await shot(page, '03-title-plunger-release');
    // A flipper press (left or right): the finger under that flipper.
    await waitForQa(page, () => window.__qaDemo?.guide?.left === true || window.__qaDemo?.guide?.right === true, undefined, 45000);
    const guide = await page.evaluate(() => window.__qaDemo?.guide);
    await shot(page, '04-title-flipper');

    await page.keyboard.press('Enter');
    await waitForQa(page, () => window.__qa?.scene === 'Game');
    await waitForQa(page, () => window.__qa?.ready === true, undefined, 5000);
    await sleep(150);
    await shot(page, '05-game-guide');

    // The page going hidden auto-pauses: the veil shows PAUSED with the play icon.
    await setHidden(page, true);
    await waitForQa(page, () => window.__qa?.scene === 'Game', undefined, 2000);
    await sleep(200);
    await shot(page, '06-pause');
    await setHidden(page, false);
    await sleep(100);
    await page.keyboard.press('Space');
    await sleep(200);

    // The rotate notice appears on a small landscape viewport, with the phone + turning arrow icon only.
    await page.setViewportSize({ width: 667, height: 310 });
    await sleep(350);
    await shot(page, '07-rotate-game');
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(350);

    await toResult(page);
    await shot(page, '08-result');
    console.log(`demo flipper guide at shot 04: ${JSON.stringify(guide)}`);
    await page.context().close();

    // The other screen sizes of AGENTS.md 4.6: Title, the Game guide and the Result screen.
    for (const [tag, w, h] of [['se-375x550', 375, 550], ['pc-1280x720', 1280, 720]]) {
        const p = await newPage(browser, tag, { viewport: { width: w, height: h }, hasTouch: true });
        await p.goto(BASE);
        await p.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(p, () => window.__qa?.scene === 'Title', undefined, 15000);
        await sleep(300);
        await shot(p, `09-title-${tag}`);
        await p.keyboard.press('Enter');
        await waitForQa(p, () => window.__qa?.scene === 'Game');
        await waitForQa(p, () => window.__qa?.ready === true, undefined, 5000);
        await sleep(150);
        await shot(p, `10-game-guide-${tag}`);
        await toResult(p);
        await shot(p, `11-result-${tag}`);
        await p.context().close();
    }

    // The rotate notice as the Title opens on an iPhone SE in landscape.
    const rotate = await newPage(browser, 'se-landscape', { viewport: { width: 667, height: 310 }, hasTouch: true });
    await rotate.goto(BASE);
    await rotate.waitForSelector('canvas', { timeout: 15000 });
    await waitForQa(rotate, () => window.__qa?.scene === 'Title', undefined, 15000);
    await sleep(300);
    await shot(rotate, '12-rotate-title');
    await rotate.context().close();
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
