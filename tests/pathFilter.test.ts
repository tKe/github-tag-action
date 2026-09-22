import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getLocalCommitFiles, matchesPathFilter } from '../src/pathFilter';

describe('matchesPathFilter', () => {
  const globs = [
    'flow-executor/**',
    'flow-config/**',
    'build-logic/**',
    'helm/flow-executor/**',
    'shared-resources/**',
    '!**/*.md',
    '!**/compass.{yaml,yml}',
    '!**/pipeline-config.yml',
    'flow-executor/pipeline-config.yml',
    'flow-executor/src/main/resources/**.md',
    '!flow-executor/generated/**',
  ];

  it.each([
    ['flow-executor/src/main/kotlin/Foo.kt', true],
    ['flow-executor/README.md', false],
    ['flow-executor/pipeline-config.yml', true],
    ['flow-config/pipeline-config.yml', false],
    ['flow-executor/generated/Bar.kt', false],
    ['flow-executor/src/main/resources/doc.md', true],
    ['other-project/src/Baz.kt', false],
    ['helm/flow-executor/Chart.yaml', true],
    ['helm/flow-executor/compass.yaml', false],
  ])('matches %s -> %s', (filePath, expected) => {
    expect(matchesPathFilter(filePath, globs)).toEqual(expected);
  });

  it('returns false for an empty pattern list', () => {
    expect(matchesPathFilter('anything.ts', [])).toEqual(false);
  });

  it('lets a later positive pattern re-include a file excluded earlier', () => {
    const patterns = ['**/*', '!**/*.md', 'README.md'];
    expect(matchesPathFilter('README.md', patterns)).toEqual(true);
    expect(matchesPathFilter('other.md', patterns)).toEqual(false);
  });
});

describe('getLocalCommitFiles', () => {
  let repoDir: string;
  let originalCwd: string;

  function git(...args: string[]) {
    execFileSync('git', args, { cwd: repoDir, stdio: 'ignore' });
  }

  function revParse(rev: string): string {
    return execFileSync('git', ['rev-parse', rev], {
      cwd: repoDir,
      encoding: 'utf8',
    }).trim();
  }

  function writeAndCommit(file: string, message: string) {
    writeFileSync(join(repoDir, file), `${file}\n`);
    git('add', file);
    git('commit', '-q', '-m', message);
  }

  beforeAll(() => {
    repoDir = mkdtempSync(join(tmpdir(), 'path-filter-test-'));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');

    originalCwd = process.cwd();
    process.chdir(repoDir);
  });

  afterAll(() => {
    process.chdir(originalCwd);
    rmSync(repoDir, { recursive: true, force: true });
  });

  it('reports files for an ordinary, non-merge (root) commit', () => {
    writeAndCommit('base.txt', 'base');
    const baseSha = revParse('HEAD');

    expect(getLocalCommitFiles(baseSha)).toEqual(['base.txt']);
  });

  it('reports files from both sides of a merge, not just the first parent', () => {
    // main advances independently of the feature branch, so this merge's
    // first parent already has mainline.txt on it before the merge lands -
    // a naive first-parent-only diff would miss it entirely, reporting only
    // feature.txt.
    git('checkout', '-q', '-b', 'feature');
    writeAndCommit('feature.txt', 'feature commit');

    git('checkout', '-q', 'main');
    writeAndCommit('mainline.txt', 'advance mainline');

    git('merge', '--no-ff', '-q', 'feature', '-m', 'Merge feature');
    const mergeSha = revParse('HEAD');

    expect(getLocalCommitFiles(mergeSha).sort()).toEqual([
      'feature.txt',
      'mainline.txt',
    ]);
  });

  it('reports the same files regardless of which parent is recorded first', () => {
    git('checkout', '-q', 'main');
    git('checkout', '-q', '-b', 'left');
    writeAndCommit('left.txt', 'left commit');
    const leftSha = revParse('HEAD');

    git('checkout', '-q', 'main');
    git('checkout', '-q', '-b', 'right');
    writeAndCommit('right.txt', 'right commit');
    const rightSha = revParse('HEAD');

    // Build both merges from the original, fixed left/right SHAs directly
    // (not branch names) so the second merge can't accidentally pick up
    // content from the first merge via a mutated branch ref.
    git('checkout', '-q', '-b', 'merge-left-first', leftSha);
    git('merge', '--no-ff', '-q', rightSha, '-m', 'left is first parent');
    const leftFirst = revParse('HEAD');

    git('checkout', '-q', '-b', 'merge-right-first', rightSha);
    git('merge', '--no-ff', '-q', leftSha, '-m', 'right is first parent');
    const rightFirst = revParse('HEAD');

    const expected = ['left.txt', 'right.txt'];
    expect(getLocalCommitFiles(leftFirst).sort()).toEqual(expected);
    expect(getLocalCommitFiles(rightFirst).sort()).toEqual(expected);
  });
});
