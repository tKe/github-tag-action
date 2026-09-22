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

export function getLocalCommitFiles(sha: string): string[] {
  let output: string;
  try {
    // `git diff-tree <sha>` alone shows nothing for a merge commit unless
    // -m/-c/--cc is passed. Diffing explicitly against the first parent instead
    // sidesteps that special-casing entirely (works identically for ordinary
    // and merge commits) and captures every file that differs between the
    // pre-merge and post-merge tree, regardless of which parent(s) - including
    // octopus merges - contributed it.
    output = gitDiffTreeNameOnly([`${sha}^`, sha]);
  } catch {
    // `<sha>^` doesn't resolve for a root commit (no parent) - fall back to
    // diffing against the empty tree instead, matching the file list a root
    // commit would report on its own.
    output = gitDiffTreeNameOnly(['--root', sha]);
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
