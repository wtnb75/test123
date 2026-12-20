# Automated play

A throwaway harness, never committed:

- Put a `*.test.ts` file under `<game-dir>/src/game/logic/` (vitest
  already resolves it there), run it with `npx vitest run <file>`, then
  remove it with `git clean -f <file>`. Keep the source in the scratchpad
  so it can be rerun. Vitest does not show a test's `console.log` here:
  write the numbers to a file in the scratchpad (`writeFileSync`) and read
  it afterwards.
- Build the game's logic entry point (e.g. its `World`) with a seeded rng;
  drive it at a fixed dt with a bot that plays plausibly but simply (flee
  close threats, stay near the player's usual area, release/act on a
  simple rule). Try 2 bot styles if the core decision has two ends (e.g.
  release early vs hold long) and both screen orientations the game
  supports. 40–60 seeds per condition is enough.
- Report medians, not single runs, with the conditions ("landscape, bot
  releases at 20, 60 seeds"). State plainly what a simple bot can't tell
  you (feel, whether a human would take a risk the bot never takes).
