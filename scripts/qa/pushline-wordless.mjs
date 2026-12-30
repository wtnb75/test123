// pushline's wordless screens (AGENTS.md 4.7, B-258): the Title demo, the first-operation guide
// in Game and the Result screen, on the four screen sizes the rules name.
//
//   scripts/qa/up.sh pushline
//   scripts/qa/run.sh pushline scripts/qa/pushline-wordless.mjs /tmp/pushline-wordless
//
// Look at the shots: no Japanese on any screen, no finger over the Title demo, the guide ring and
// finger sit on the first move's cell, and text/icons are neither clipped nor overlapping.
import { BASE, launch, newPage, report, shot, sleep, waitForQa } from './lib.mjs';

const SIZES = [
    ['se-portrait', { viewport: { width: 375, height: 550 }, hasTouch: true }],
    ['se-landscape', { viewport: { width: 667, height: 310 }, hasTouch: true }],
    ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true }],
    ['pc', { viewport: { width: 1280, height: 720 } }],
];
const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

const browser = await launch();
try {
    for (const [name, opts] of SIZES) {
        const page = await newPage(browser, `pushline-${name}`, opts);
        await page.goto(BASE);
        await page.waitForSelector('canvas', { timeout: 15000 });
        await waitForQa(page, () => window.__qa?.scene === 'Title', undefined, 15000);

        // The demo moves on its own, with nothing drawn over the board.
        const before = await page.evaluate(() => JSON.stringify(window.__qa.rows));
        await waitForQa(page, (b) => JSON.stringify(window.__qa?.rows) !== b, before, 15000);
        await sleep(100);
        await shot(page, `${name}-01-title-demo`);
        // The demo's push moves clear a line (the score goes to 1 while the clear is drawn).
        await waitForQa(page, () => (window.__qa?.score ?? 0) >= 1, undefined, 30000);
        await sleep(120);
        await shot(page, `${name}-02-title-clear`);

        // The first game shows the first-operation guide on the first move's target cell.
        await page.keyboard.press('Enter');
        await waitForQa(page, () => window.__qa?.scene === 'Game' && window.__qa.guide !== null, undefined, 5000);
        await sleep(350);
        await shot(page, `${name}-03-game-guide`);

        // Play moves until the run ends, so Result is photographed too.
        for (let i = 0; i < 200; i++) {
            await page.keyboard.press(KEYS[i % KEYS.length]);
            await sleep(25);
            if ((await page.evaluate(() => window.__qa?.scene)) === 'Result') break;
        }
        await waitForQa(page, () => window.__qa?.scene === 'Result', undefined, 30000);
        await sleep(200);
        await shot(page, `${name}-04-result`);
        await page.context().close();
    }
} finally {
    await browser.close();
}
process.exit(report() ? 1 : 0);
