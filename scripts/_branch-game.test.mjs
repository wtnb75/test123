// Run with: node --test scripts/_branch-game.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./_branch-game.sh', import.meta.url));
const WORKSPACE = `packages:
- 'game-a'
- 'oldgame'
- 'shared/pause'
catalog:
  phaser: '4.2.1'
`;

/** A temporary clone whose origin is a bare repository with main and the given branches. */
function makeRepo(branches) {
  const root = mkdtempSync(join(tmpdir(), 'branch-game-'));
  const origin = join(root, 'origin.git');
  const work = join(root, 'work');
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
  };
  const git = (args, cwd = work) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

  git(['init', '--bare', '--initial-branch=main', origin], root);
  git(['init', '--initial-branch=main', work], root);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'test']);

  writeFileSync(join(work, 'pnpm-workspace.yaml'), WORKSPACE);
  for (const game of ['game-a', 'oldgame', 'shared/pause']) {
    mkdirSync(join(work, game), { recursive: true });
    writeFileSync(join(work, game, 'index.ts'), 'export {};\n');
  }
  git(['add', '-A']);
  git(['commit', '-m', 'main']);
  git(['remote', 'add', 'origin', origin]);
  git(['push', '-u', 'origin', 'main']);

  for (const [name, change] of Object.entries(branches)) {
    git(['checkout', '-b', name]);
    change(work);
    git(['add', '-A']);
    git(['commit', '-m', name]);
    git(['push', 'origin', name]);
    git(['checkout', 'main']);
  }
  return { root, work, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** Runs _branch-game.sh for the branch and returns its status, stderr and the selected GAME. */
function pickGame(work, branch) {
  const res = spawnSync(
    'bash',
    ['-c', 'source "$1" "$2" && printf "%s\\n" "$GAME"', '_', SCRIPT, branch],
    { cwd: work, encoding: 'utf8' },
  );
  return { status: res.status, stderr: res.stderr, stdout: res.stdout, game: res.stdout.trim() };
}

const addFile = (dir, rel, content) =>
  writeFileSync(join(dir, rel), content);

test('a branch that adds a new game not on main selects the new game', () => {
  const repo = makeRepo({
    'feat/newgame': (work) => {
      mkdirSync(join(work, 'newgame'));
      addFile(work, 'newgame/index.ts', 'export {};\n');
      addFile(work, 'pnpm-workspace.yaml', WORKSPACE.replace("- 'game-a'\n", "- 'game-a'\n- 'newgame'\n"));
    },
  });
  try {
    const res = pickGame(repo.work, 'feat/newgame');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.game, 'newgame');
  } finally {
    repo.cleanup();
  }
});

test('a branch that changes an existing game selects that game', () => {
  const repo = makeRepo({
    'fix/game-a': (work) => {
      addFile(work, 'game-a/index.ts', 'export const a = 1;\n');
    },
  });
  try {
    const res = pickGame(repo.work, 'fix/game-a');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.game, 'game-a');
  } finally {
    repo.cleanup();
  }
});

test('a branch that changes only shared packages changes no game', () => {
  const repo = makeRepo({
    'chore/shared': (work) => {
      addFile(work, 'shared/pause/index.ts', 'export const p = 1;\n');
    },
  });
  try {
    const res = pickGame(repo.work, 'chore/shared');
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /changes no game/);
  } finally {
    repo.cleanup();
  }
});

test('a game deleted on the branch is not a candidate', () => {
  const repo = makeRepo({
    'chore/drop-oldgame': (work) => {
      rmSync(join(work, 'oldgame'), { recursive: true, force: true });
      addFile(work, 'pnpm-workspace.yaml', WORKSPACE.replace("- 'oldgame'\n", ''));
    },
  });
  try {
    const res = pickGame(repo.work, 'chore/drop-oldgame');
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /changes no game/);
    assert.doesNotMatch(res.stdout, /oldgame/);
  } finally {
    repo.cleanup();
  }
});
