import { execFileSync } from 'node:child_process';
import { minimatch } from 'minimatch';

export function isLocalGitRepo(): boolean {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function gitDiffTreeNameOnly(args: string[]): string {
  return execFileSync(
    'git',
    ['diff-tree', '--no-commit-id', '--name-only', '-r', ...args],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  );
}

function getParents(sha: string): string[] {
  return execFileSync('git', ['rev-parse', `${sha}^@`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

export function getLocalCommitFiles(sha: string): string[] {
  const parents = getParents(sha);

  let output: string;
  if (parents.length === 0) {
    // Root commit (no parents) - diff against the empty tree.
    output = gitDiffTreeNameOnly(['--root', sha]);
  } else if (parents.length === 1) {
    output = gitDiffTreeNameOnly([parents[0], sha]);
  } else {
    // Merge commit (2+ parents, including octopus). `git diff-tree <sha>`
    // alone shows nothing for a merge unless -m/-c/--cc is passed, and
    // diffing against a single parent (e.g. always the first) is
    // order-dependent: which files show up depends on which parent git
    // happened to record first, not on anything meaningful about the merge -
    // a merge with reversed parents but identical content reports a
    // different (and equally arbitrary) file list. Diff against the
    // merge-base of *all* parents instead: this captures every file that
    // differs from the pre-divergence state, independent of parent order.
    const mergeBase = execFileSync(
      'git',
      ['merge-base', '--octopus', ...parents],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    output = gitDiffTreeNameOnly([mergeBase, sha]);
  }

  return output
    .split('\n')
    .map((f) => f.trim())
    .filter((f) => f !== '');
}

// Evaluates an ordered, .gitignore-style pattern list (as produced by tools
// like tj-actions/changed-files): later patterns override earlier ones for
// files they match, and a leading `!` negates (excludes) rather than being a
// literal minimatch single-pattern negation.
export function matchesPathFilter(
  filePath: string,
  patterns: string[],
): boolean {
  let matched = false;
  for (const pattern of patterns) {
    if (pattern.startsWith('!')) {
      if (minimatch(filePath, pattern.slice(1), { dot: true })) {
        matched = false;
      }
    } else if (minimatch(filePath, pattern, { dot: true })) {
      matched = true;
    }
  }
  return matched;
}
