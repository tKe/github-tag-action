import * as core from '@actions/core';
import { prerelease, rcompare, valid } from 'semver';
// @ts-ignore
import DEFAULT_RELEASE_TYPES from '@semantic-release/commit-analyzer/lib/default-release-types';
import {
  compareCommits,
  listCommits,
  getCommitFiles,
  listTags,
} from './github';
import { minimatch } from 'minimatch';
import { defaultChangelogRules } from './defaults';
import { Await } from './ts';

type Tags = Await<ReturnType<typeof listTags>>;

export async function getValidTags(
  prefixRegex: RegExp,
  shouldFetchAllTags: boolean,
  tagSearchPattern = '',
  strictPrefix = false
) {
  const tags = (await listTags(shouldFetchAllTags)).filter(
    (tag) =>
      (!tagSearchPattern || minimatch(tag.name, tagSearchPattern)) &&
      (!strictPrefix || !tag.name.replace(prefixRegex, '').startsWith('v'))
  );

  const invalidTags = tags.filter(
    (tag) =>
      !prefixRegex.test(tag.name) || !valid(tag.name.replace(prefixRegex, ''))
  );

  invalidTags.forEach((tag) => core.debug(`Found Invalid Tag: ${tag.name}.`));

  const validTags = tags
    .filter(
      (tag) =>
        prefixRegex.test(tag.name) && valid(tag.name.replace(prefixRegex, ''))
    )
    .sort((a, b) =>
      rcompare(a.name.replace(prefixRegex, ''), b.name.replace(prefixRegex, ''))
    );

  validTags.forEach((tag) => core.debug(`Found Valid Tag: ${tag.name}.`));

  return validTags;
}

export async function getCommits(
  baseRef: string,
  headRef: string
): Promise<{ message: string; hash: string | null }[]> {
  const commits = baseRef
    ? await compareCommits(baseRef, headRef)
    : await listCommits(headRef);

  return commits
    .filter((commit) => !!commit.commit.message)
    .map((commit) => ({
      message: commit.commit.message,
      hash: commit.sha,
    }));
}

export function getBranchFromRef(ref: string) {
  return ref.replace('refs/heads/', '');
}

export function isPr(ref: string) {
  return (
    ref.startsWith('refs/pull/') ||
    [
      'pull_request',
      'pull_request_target',
      'pull_request_review',
      'pull_request_review_comment',
    ].includes(process.env.GITHUB_EVENT_NAME || '')
  );
}

export function getLatestTag(
  tags: Tags,
  prefixRegex: RegExp,
  tagPrefix: string
) {
  return (
    tags.find(
      (tag) =>
        prefixRegex.test(tag.name) &&
        !prerelease(tag.name.replace(prefixRegex, ''))
    ) || {
      name: `${tagPrefix}0.0.0`,
      commit: {
        sha: '',
      },
    }
  );
}

export function getLatestPrereleaseTag(
  tags: Tags,
  identifier: string,
  prefixRegex: RegExp
) {
  return tags
    .filter((tag) => prerelease(tag.name.replace(prefixRegex, '')))
    .find(
      (tag) =>
        String(prerelease(tag.name.replace(prefixRegex, ''))?.[0]) ===
        identifier
    );
}

export function mapCustomReleaseRules(customReleaseTypes: string) {
  return customReleaseTypes
    .split(',')
    .filter((rule) => rule.trim())
    .flatMap((rule) => {
      const parts = rule
        .trim()
        .split(/(?<!\\):/)
        .map((part) => part.replace(/\\:/g, ':').trim());
      const [type, release, section] = parts;
      if (!type || !DEFAULT_RELEASE_TYPES.includes(release)) {
        core.warning(`${rule} is not a valid custom release definition.`);
        return [];
      }
      return [
        {
          type,
          release,
          section:
            section || defaultChangelogRules[type.toLowerCase()]?.section,
        },
      ];
    });
}

export function mergeWithDefaultChangelogRules(
  mappedReleaseRules: ReturnType<typeof mapCustomReleaseRules> = []
) {
  const mergedRules = mappedReleaseRules.reduce(
    (acc, curr) => ({
      ...acc,
      [curr.type]: curr,
    }),
    { ...defaultChangelogRules }
  );

  return Object.values(mergedRules).filter((rule) => !!rule.section);
}

export function matchesBranch(branch: string, patterns: string) {
  return patterns
    .split(',')
    .map((pattern) => pattern.trim())
    .filter(Boolean)
    .some((pattern) => new RegExp(`^(?:${pattern})$`).test(branch));
}

export function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type AnalyzedCommit = { message: string; hash: string | null };

// git autosquash markers are not conventional commits; skip them as bullets.
const AUTOSQUASH_PREFIX = /^(amend|fixup|squash)!\s/i;

// GitHub separates a squash's own trailers (e.g. Co-authored-by) from the
// squashed commits with exactly this line.
const SQUASH_SEPARATOR = '---------';
const TRAILER = /^(?:BREAKING CHANGE|[A-Za-z][\w-]*): |^\s+\S/;

// off: the commit's own message, as written.
// fallback: a squash's header represents it when the header is conventional and
//   eligible (breaking changes in its eligible inner commits still apply);
//   otherwise its eligible inner commits are used, as in full.
// full: the header and every eligible inner commit are separate commits.
export type SquashMode = 'off' | 'fallback' | 'full';

export function parseSquashMode(value: string): SquashMode {
  const mode = value.trim().toLowerCase();
  if (mode === '' || mode === 'false' || mode === 'off') return 'off';
  if (mode === 'fallback') return 'fallback';
  if (mode === 'true' || mode === 'full') return 'full';
  throw new Error(
    'parse_squash_commits must be off, fallback, full, true or false.'
  );
}

export type SquashParserOpts = {
  headerPattern: RegExp;
  breakingHeaderPattern?: RegExp;
  noteKeywords?: string[];
};

export type SquashParts = {
  // The squash's own message: its header line, its body up to the first inner
  // commit, and its trailers after GitHub's separator.
  header: string;
  // Each inner commit's message: its header and its body/footers.
  inner: string[];
};

// Splits a squash commit message into its own message and its inner commits.
// An inner commit starts at a column-0 "* " or "- " bullet whose text matches
// the header pattern, and runs until the next one. Returns undefined when the
// message has no such bullets.
export function splitSquash(
  message: string,
  headerPattern: RegExp
): SquashParts | undefined {
  const lines = message.split('\n');
  const starts = lines.flatMap((line, index) => {
    const text = index > 0 && line.match(/^[*-] (.+)$/)?.[1];
    return text && (headerPattern.test(text) || AUTOSQUASH_PREFIX.test(text))
      ? [index]
      : [];
  });
  if (!starts.length) return undefined;
  let end = lines.length;
  let trailers: string[] = [];
  const separator = lines.lastIndexOf(SQUASH_SEPARATOR);
  if (separator > starts[0]) {
    const after = lines.slice(separator + 1).filter((line) => line.trim());
    if (after.length && after.every((line) => TRAILER.test(line))) {
      end = separator;
      trailers = after;
    }
  }
  const block = (from: number, to: number) =>
    lines.slice(from, to).join('\n').trim();
  const header = [block(0, starts[0]), trailers.join('\n')]
    .filter(Boolean)
    .join('\n\n');
  const inner = starts.flatMap((start, i) => {
    const text = lines[start].slice(2);
    if (AUTOSQUASH_PREFIX.test(text)) return [];
    const body = block(start + 1, starts[i + 1] ?? end);
    return [body ? `${text}\n\n${body}` : text];
  });
  return { header, inner };
}

const scopeOf = (message: string) =>
  message.match(/^[^\n]+?\(([^)]+)\)!?: /)?.[1];

// The breaking-change footers an inner commit carries, as footer text to append
// to its squash's header: its own note(s), or its subject when only the header
// is marked breaking with "!".
function breakingFooters(message: string, opts: SquashParserOpts) {
  const keywords = opts.noteKeywords?.length
    ? opts.noteKeywords
    : ['BREAKING CHANGE'];
  const [first, ...rest] = message.split('\n');
  const body = rest.join('\n');
  const note = body.match(
    new RegExp(
      `^(?:${keywords.map(escapeRegExp).join('|')})[:\\s][\\s\\S]*`,
      'm'
    )
  );
  if (note) return note[0].trim();
  const breaking = opts.breakingHeaderPattern?.exec(first);
  if (breaking) return `${keywords[0]}: ${breaking[breaking.length - 1]}`;
  return undefined;
}

export async function filterCommits(
  commits: AnalyzedCommit[],
  paths: string[],
  scopes: string[],
  ignore: string[],
  squash: SquashMode,
  opts: SquashParserOpts
) {
  const ignored = (message: string) =>
    ignore.some((keyword) => message.includes(keyword));
  const inScope = (scope: string | undefined) =>
    !scopes.length ||
    (!!scope && scopes.some((pattern) => minimatch(scope, pattern)));
  const result: AnalyzedCommit[] = [];
  for (const commit of commits) {
    const parts =
      squash === 'off'
        ? undefined
        : splitSquash(commit.message, opts.headerPattern);
    // A squash is ignored as a whole only by a keyword in its own message.
    if (ignored(parts ? parts.header : commit.message)) continue;
    if (paths.length) {
      if (!commit.hash)
        throw new Error('Path filtering requires a commit SHA.');
      const files = await getCommitFiles(commit.hash);
      if (
        !files.some((file) =>
          paths.some(
            (path) =>
              file === path.replace(/\/$/, '') ||
              file.startsWith(`${path.replace(/\/$/, '')}/`) ||
              minimatch(file, path, { dot: true })
          )
        )
      )
        continue;
    }
    if (!parts) {
      if (inScope(scopeOf(commit.message))) result.push(commit);
      continue;
    }
    const headerLine = parts.header.split('\n', 1)[0];
    const headerScope = scopeOf(parts.header);
    const headerEligible = inScope(headerScope);
    // Inner commits without a scope inherit the squash header's.
    const inner = [...new Set(parts.inner)].filter(
      (message) => !ignored(message) && inScope(scopeOf(message) ?? headerScope)
    );
    if (
      squash === 'fallback' &&
      headerEligible &&
      opts.headerPattern.test(headerLine)
    ) {
      const footers = inner.flatMap((message) => {
        const footer = breakingFooters(message, opts);
        if (!footer) return [];
        core.info(
          `Squash commit ${commit.hash}: breaking change in "${
            message.split('\n', 1)[0]
          }" applies to "${headerLine}".`
        );
        return [footer];
      });
      result.push({
        ...commit,
        message: [parts.header, ...footers].join('\n\n'),
      });
      continue;
    }
    if (headerEligible) result.push({ ...commit, message: parts.header });
    for (const message of inner) result.push({ ...commit, message });
  }
  return result;
}
