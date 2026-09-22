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
  let baseSha: string;
  let mergeSha: string;

  function git(...args: string[]) {
    execFileSync('git', args, { cwd: repoDir, stdio: 'ignore' });
  }

  function revParse(rev: string): string {
    return execFileSync('git', ['rev-parse', rev], {
      cwd: repoDir,
      encoding: 'utf8',
    }).trim();
  }

  beforeAll(() => {
    repoDir = mkdtempSync(join(tmpdir(), 'path-filter-test-'));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');

    writeFileSync(join(repoDir, 'base.txt'), 'base\n');
    git('add', 'base.txt');
    git('commit', '-q', '-m', 'base');
    baseSha = revParse('HEAD');

    git('checkout', '-q', '-b', 'feature');
    writeFileSync(join(repoDir, 'feature.txt'), 'feature\n');
    git('add', 'feature.txt');
    git('commit', '-q', '-m', 'feature commit');

    git('checkout', '-q', 'main');
    git('merge', '--no-ff', '-q', 'feature', '-m', 'Merge feature');
    mergeSha = revParse('HEAD');

    originalCwd = process.cwd();
    process.chdir(repoDir);
  });

  afterAll(() => {
    process.chdir(originalCwd);
    rmSync(repoDir, { recursive: true, force: true });
  });

  it('reports files brought in by a merge commit (first-parent diff)', () => {
    expect(getLocalCommitFiles(mergeSha)).toEqual(['feature.txt']);
  });

  it('reports files for an ordinary, non-merge (root) commit', () => {
    expect(getLocalCommitFiles(baseSha)).toEqual(['base.txt']);
  });
});
