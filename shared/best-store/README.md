# best-store

ベスト記録の保存を、ゲームに依存しない形でそろえる共有パッケージです（ゲームではありません。公開の一覧には出ません）。

- Phaser に依存しない純粋なロジック。保存先（`localStorage` 相当）は引数で渡せる（テストで再現できる）。
- ゲームごとにキーと形式がばらばらだった保存を、トップページの一覧にそのまま出せる 1 つの約束にする。
- 既存ゲームは移行済み。トップページ（`scripts/build-index.mjs`）は、各カードに `<game-dir>.best` の `label` と達成日を出す（記録が無いカードや保存が使えない環境では何も出さない）。

## 保存の約束

| 項目 | 内容 |
|---|---|
| キー | `<game-dir>.best`（例: `bouncewave.best`）。モード別に分けるときは `<game-dir>.best.<mode>`（例: `mazetd.best.meadow`） |
| 値 | JSON `{ "score": number, "label": string, "date"?: string }` |
| `score` | 大きいほど良い、有限の数。更新の判定に使う（厳密に超えたときだけ更新） |
| `label` | 一覧にそのまま出す表示用の文字列（例: 「WAVE 8」「ライン 12」） |
| `date` | 省略可。その記録を初めて出した日（端末のローカルの日付）の `YYYY-MM-DD`。同点では更新しないので、日付も変わらない。`date` の無い従来の記録は、そのまま読めて、日付なしで表示する。形が違う `date` は捨てて、記録は残す |

- モード（マップ・難易度など）ごとに記録を分けるときは、`BestStore` にモードを渡す。値の形と更新の規則は同じ。トップページが読むのは `<game-dir>.best` だけなので、一覧に出す代表の 1 件は、ゲーム側で `<game-dir>.best` に書く。
- 読めない値（壊れた JSON・型の違い・`score` が有限でない）は「記録なし」として扱い、次の記録で上書きする。
- 読み書きで例外が出ても、ゲームは止まらない。書けないときは、そのページの間だけメモリに持つ。
- 小さいほど良い記録（タイムなど）は、`score` に符号を反転した値を入れる（例: 12.3 秒 → `-12.3`）か、そのゲームの必要が出た時点でこのパッケージに足す。
- ベスト記録ではない保存（設定・日替わりの進行・学習記録）は、このパッケージの対象外。

## 使い方

```ts
import { BestStore } from 'best-store';

const store = new BestStore('bouncewave');          // key: "bouncewave.best"

store.load();                                       // { score, label } | null
const r = store.record(score, `WAVE ${wave}`);      // { best, isNew } | null (null: not finite, or below minScore with no record)
store.record(score, `SCORE ${score}`, { minScore: 1 }); // 0 is not recorded
```

モード別の記録は、`mode` を渡す。

```ts
const hard = new BestStore('mygame', { mode: 'hard' }); // key: "mygame.best.hard"
```

使うゲームは `package.json` に `"best-store": "workspace:*"` と宣言する。

## API

- `new BestStore(game, { mode?, storage?, today? })` — `mode` はモード別の記録の名前。`storage` は `() => KeyValueStorage | null`（既定は `browserStorage`）。呼ぶたびに読むので、あとから使えなくなっても落ちない。`today` は記録に書く日付を返す `() => string`（既定は `localDateString`。テストで固定できる）。
- `load()` — 今のベスト（保存済みか、メモリ上のもののうち高い方）。なければ `null`。
- `record(score, label, options?)` — 終わったプレイを記録する。`{ best, isNew }` を返す。`score` が有限でなければ `null` を返して何もしない。`options.minScore` を渡すと、それ未満のスコアは書かない（今のベストがあれば `{ best, isNew: false }`、無ければ `null`）。渡さなければ下限は無く、0 も記録する。
- `bestKey(game, mode?)` / `parseBest(raw)` / `browserStorage()` / `localDateString(now?)` — トップページや移行のコードが、同じ約束で読むための部品。
