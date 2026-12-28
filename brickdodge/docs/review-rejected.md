# 見送ったレビュー指摘

- `src/game/scenes/Game.ts`: macOS の Ctrl+クリックが左クリックとして扱われる — 理由: ゲーム中はメニューを出さないので、普通のクリックになるだけで害がない
- `src/game/scenes/Game.ts`, `Title.ts`: 左右のボタンを同時に押すと挙動が変わる — 理由: 通常の遊び方では起きない
- `src/game/scenes/Game.ts`: WebGL では破片の端 1px に隣の段の色が混じりうる — 理由: 6px の破片が 0.4 秒で消えるため、ほぼ見えない
