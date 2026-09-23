export type UnsquashCommit = { message: string; hash: string | null };

// Tolerates an optional leading ticket-style prefix (e.g. `PROJ-123 `,
// `[PROJ-123] `) before the conventional-commit type.
const TICKET_PREFIX_SOURCE = '(?:\\[?[A-Z][A-Z0-9]*-\\d+\\]?\\s+)?';

// Wraps an existing conventional-commit headerPattern to also tolerate an
// optional leading ticket-style prefix before the type. Independent of
// unsquashing - usable on its own to recognize e.g. `PROJ-123 fix: ...` as
// an ordinary fix, whether or not squash-commit bullet expansion is enabled.
// Only prepends a non-capturing group, so the pattern's existing capture
// groups (and headerCorrespondence) are unaffected.
export function withTicketPrefixTolerance(headerPattern: RegExp): RegExp {
  const source = headerPattern.source.startsWith('^')
    ? `^${TICKET_PREFIX_SOURCE}${headerPattern.source.slice(1)}`
    : `${TICKET_PREFIX_SOURCE}${headerPattern.source}`;
  return new RegExp(source, headerPattern.flags);
}

function headerHasType(message: string, headerPattern: RegExp): boolean {
  return headerPattern.test(message.split('\n')[0]);
}

// Extracts the bullet-listed sub-commit messages from a GitHub squash-merge
// commit body (each squashed commit's subject/body is prefixed with `* `).
// Strips git autosquash artifacts (amend!/fixup!/squash!) that sometimes
// leak into an unclean squash body, and merge-conflict marker blocks
// (`# Conflicts:` followed by `#`-prefixed file paths) that otherwise get
// silently absorbed into whichever bullet precedes them.
function extractBullets(message: string): string[] {
  const lines = message.split('\n');
  const bulletIdx: number[] = [];
  lines.forEach((l, i) => {
    if (/^\*\s+/.test(l)) bulletIdx.push(i);
  });
  if (bulletIdx.length === 0) return [];

  const out: string[] = [];
  for (let i = 0; i < bulletIdx.length; i++) {
    const start = bulletIdx[i];
    const end = i + 1 < bulletIdx.length ? bulletIdx[i + 1] : lines.length;
    const chunk = lines
      .slice(start, end)
      .join('\n')
      .replace(/^\*\s+/, '')
      .split(/\n-{3,}\n/)[0] // drop the trailing footer/co-author block
      .replace(/^#\s?Conflicts:\n(?:#.*\n?)*/m, '') // drop conflict-marker block
      .trim();
    if (chunk && !/^(amend|fixup|squash)!\s/.test(chunk)) out.push(chunk);
  }
  return out;
}

// Defers to a squash commit's own header whenever it already parses to a
// real conventional-commit type (per the given headerPattern - independent
// of whether that pattern also tolerates a ticket prefix): a human curating
// the final squash title is treated as an authoritative recategorization of
// the PR as a whole, not overridden by whatever types individual pre-squash
// WIP commits happened to carry. Only falls back to the bulleted sub-commit
// list - and only ever *adds* commits, never removes the original - when
// the header itself carries no type at all, so a commit with real
// information is never silently discarded, only ever recovered from having
// none.
export function unsquashCommits(
  commits: UnsquashCommit[],
  headerPattern: RegExp,
): UnsquashCommit[] {
  const result: UnsquashCommit[] = [];
  for (const commit of commits) {
    if (headerHasType(commit.message, headerPattern)) {
      result.push(commit);
      continue;
    }
    const bullets = extractBullets(commit.message);
    if (bullets.length === 0) {
      result.push(commit);
      continue;
    }
    for (const message of bullets) {
      result.push({ message, hash: commit.hash });
    }
  }
  return result;
}
