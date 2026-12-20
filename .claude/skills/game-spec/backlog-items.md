# Adding backlog items

The backlog is one file per item, `docs/solo/<ID>.md`, handled by
`deskil solo` (AGENTS.md section 10). To add one:

1. `deskil solo new --title '<game-dir>: <title>（`<slug>`）' --priority P3 --category feature`
   (single quotes: inside double quotes the shell runs the backticks)
   (`bugfix` / `refactor` when that fits; P2 only when the user ranked it high).
   It prints the new id and creates the file. Never pick an id yourself.
   If the title is hard to quote, create the item with a plain title and fix
   the `title` line with Edit.
2. Add `modules = ["<game-dir>"]` to the front matter with Edit
   (`deskil solo set` cannot set it). A change under `shared/` lists the
   shared package and every game that uses it.
3. Write the body with Edit: 狙い（the concrete problem）, 何を足すか,
   コアループへの効き方, 種別, 規模, 出どころ, メモ. A bare "more content" is
   not an item.
4. `deskil solo lint` must print nothing.

Do not add items on a branch of an open pull request: two open branches can
take the same next id. List them in the report, and add them after the merge
(`solo:idea`, then `deskil solo publish`). The first write of a new game is
the exception: its items ship in the first PR.
