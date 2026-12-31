# progress

到達した最高のレベル・ステージの番号を、ゲームに依存しない形で保存する共有パッケージです（ゲームではありません。公開の一覧には出ません）。

- Phaser に依存しない純粋なロジック。保存先（`localStorage` 相当）は引数で渡せる（テストで再現できる）。
- 読む・上げるだけ。下がることはない（`Lv.1` から始めても、保存した最高の番号は消えない）。
- 保存が使えない・値が壊れていても例外を出さない。書けないときは、そのページの間だけメモリに持つ。

## 保存の約束

| 項目 | 内容 |
|---|---|
| キー | `<game-dir>.progress`（例: `calc1.progress`）。モード別に分けるときは `<game-dir>.progress.<mode>`（例: `minoclimb.progress.slow`） |
| 値 | JSON `{ "reached": number }`。`reached` は 1 以上の整数 |
| 意味 | 到達した最高の番号（次に続きから遊ぶときの番号） |
| 更新 | 今の値より大きいときだけ書く。同じ・小さい値は無視する |
| 壊れた値 | JSON でない・`reached` が 1 以上の整数でない・欠ける、は「記録なし」として扱う |

- 読み書きで例外が出ても、ゲームは止まらない。書けないときは、そのページの間だけメモリに持つ。
- ベスト記録（`shared/best-store`）とは別の関心事なので、別のキーに分ける。

## 使い方

```ts
import { ProgressStore } from 'progress';

const progress = new ProgressStore('calc1'); // key: "calc1.progress"
progress.load();                             // 到達した最高の番号、または null（記録なし）
progress.reach(3);                           // 3 を保存（今の値より大きいときだけ）。今の値を返す
```

モード（難易度など）ごとに進行を分けるときは、`mode` を渡す。値の形と更新の規則は同じ。

```ts
const slow = new ProgressStore('mygame', { mode: 'slow' }); // key: "mygame.progress.slow"
```

ゲームの Scene やモジュールで 1 つだけ `new ProgressStore(...)` を作り、読み書きで使い回す（書けないときのメモリが、そのページの間ずっと残るようにする）。

使うゲームは `package.json` に `"progress": "workspace:*"` と宣言する。

## API

- `new ProgressStore(game, { mode?, storage? })` — `mode` はモード別の進行の名前。`storage` は `() => KeyValueStorage | null`（既定は `browserStorage`）。呼ぶたびに読むので、あとから使えなくなっても落ちない。
- `load()` — 今の最高の番号（保存済みか、メモリ上のもののうち大きい方）。記録がなければ `null`。
- `reach(value)` — `value` を到達として記録する。1 以上の整数でない値は無視する。今の値以下のときは書かずに今の値を返す。保存の書き込みに失敗しても、メモリに残して `value` を返す。
- `progressKey(game, mode?)` / `parseProgress(raw)` / `browserStorage()` — 同じ約束で読むための部品。
