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

export function getLocalCommitFiles(sha: string): string[] {
  return execFileSync(
    'git',
    ['diff-tree', '--no-commit-id', '--name-only', '-r', sha],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  )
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
