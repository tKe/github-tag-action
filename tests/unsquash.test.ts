import conventionalChangelogConventionalcommits from 'conventional-changelog-conventionalcommits';
import { unsquashCommits, withTicketPrefixTolerance } from '../src/unsquash';

const presetConfig = conventionalChangelogConventionalcommits({});
const baseHeaderPattern: RegExp = presetConfig.parser.headerPattern;
const ticketTolerantHeaderPattern =
  withTicketPrefixTolerance(baseHeaderPattern);

describe('withTicketPrefixTolerance', () => {
  it.each([
    ['feat: message', true, 'feat'],
    ['fix(scope): message', true, 'fix'],
    ['feat!: message', true, 'feat'],
    ['fix(scope)!: message', true, 'fix'],
    ['PROJ-123 fix(scope)!: message', true, 'fix'],
    ['PROJ-123 fix: message', true, 'fix'],
    ['[PROJ-123] fix(scope): message', true, 'fix'],
    ['AS-172 fix(apsys-grpc): encode/decode strings', true, 'fix'],
    ['Add feature X (#123)', false, undefined],
    ['Merge pull request #123 from user/branch', false, undefined],
    ['fix(scope)!: PROJ-123 message', true, 'fix'], // prefix only tolerated before the type
  ])('%s -> matches=%s', (header, expected, expectedType) => {
    const match = ticketTolerantHeaderPattern.exec(header);
    expect(match !== null).toEqual(expected);
    if (expectedType) {
      expect(match?.[1]).toEqual(expectedType);
    }
  });

  it('does not change matching for headers without a ticket prefix', () => {
    // A wrapped pattern should behave identically to the base pattern when
    // no prefix is present - only ever recovers previously-unparseable
    // headers, never changes an existing match.
    const headers = ['feat: message', 'fix(scope)!: message', 'chore: tidy'];
    for (const header of headers) {
      expect(ticketTolerantHeaderPattern.exec(header)?.slice(0, 4)).toEqual(
        baseHeaderPattern.exec(header)?.slice(0, 4),
      );
    }
  });
});

describe('unsquashCommits', () => {
  it('leaves an ordinary non-squash commit untouched', () => {
    const commits = [{ message: 'fix: correct rounding error', hash: 'sha1' }];
    expect(unsquashCommits(commits, baseHeaderPattern)).toEqual(commits);
  });

  it('leaves a commit with no bullets and an unparseable header untouched', () => {
    const commits = [{ message: 'Update README', hash: 'sha1' }];
    expect(unsquashCommits(commits, baseHeaderPattern)).toEqual(commits);
  });

  it('defers to the header when it already parses, ignoring bullets entirely', () => {
    // The header alone is a real "fix", even though one bullet is a "feat" -
    // deferring to the human-curated title means this should NOT be raised.
    const message = [
      'fix: processing step execution bugs (#252)',
      '',
      '* fix: dispatch stepCompleted when external processing step completes',
      '',
      '* feat(process): tidy up processing step logic',
    ].join('\n');
    const commits = [{ message, hash: 'sha1' }];

    expect(unsquashCommits(commits, baseHeaderPattern)).toEqual(commits);
  });

  it('falls back to bulleted sub-commits when the header does not parse', () => {
    const message = [
      'Add feature X (#123)',
      '',
      '* feat: implement X',
      '',
      '- Brings this into line with Portal reporting',
      '',
      '* chore: bump vitest to match coverage',
      '',
      '* fix: align node engine range with vitest 5',
    ].join('\n');
    const commits = [{ message, hash: 'sha1' }];

    const result = unsquashCommits(commits, baseHeaderPattern);

    expect(result).toEqual([
      {
        message:
          'feat: implement X\n\n- Brings this into line with Portal reporting',
        hash: 'sha1',
      },
      { message: 'chore: bump vitest to match coverage', hash: 'sha1' },
      { message: 'fix: align node engine range with vitest 5', hash: 'sha1' },
    ]);
  });

  it('strips git autosquash artifacts (amend!/fixup!/squash!) from extracted bullets', () => {
    const message = [
      'Add feature X (#123)',
      '',
      '* feat: implement X',
      '',
      '* amend! feat: implement X',
      '',
      'some amended detail',
      '',
      '* fixup! feat: implement X',
    ].join('\n');
    const commits = [{ message, hash: 'sha1' }];

    const result = unsquashCommits(commits, baseHeaderPattern);

    expect(result).toEqual([{ message: 'feat: implement X', hash: 'sha1' }]);
  });

  it('strips embedded merge-conflict marker blocks from extracted bullets', () => {
    const message = [
      'Add feature X (#123)',
      '',
      '* test: add validation test',
      '',
      '# Conflicts:',
      '#\tsrc/validation/Spec.kt',
      '',
      '* chore: refactor arb usage',
    ].join('\n');
    const commits = [{ message, hash: 'sha1' }];

    const result = unsquashCommits(commits, baseHeaderPattern);

    expect(result).toEqual([
      { message: 'test: add validation test', hash: 'sha1' },
      { message: 'chore: refactor arb usage', hash: 'sha1' },
    ]);
  });

  it('drops the trailing footer/co-author block from the last bullet', () => {
    const message = [
      'Add feature X (#123)',
      '',
      '* feat: implement X',
      '',
      '---------',
      '',
      'Co-authored-by: dependabot[bot] <support@github.com>',
    ].join('\n');
    const commits = [{ message, hash: 'sha1' }];

    const result = unsquashCommits(commits, baseHeaderPattern);

    expect(result).toEqual([{ message: 'feat: implement X', hash: 'sha1' }]);
  });

  it('preserves the commit hash across all extracted bullets', () => {
    const message = [
      'Add feature X (#123)',
      '',
      '* feat: implement X',
      '',
      '* fix: correct edge case',
    ].join('\n');
    const commits = [{ message, hash: 'abc123' }];

    const result = unsquashCommits(commits, baseHeaderPattern);

    expect(result.every((c) => c.hash === 'abc123')).toBe(true);
  });

  it('composes with a ticket-prefix-tolerant headerPattern: defers to a ticket-prefixed header instead of falling back to bullets', () => {
    const message = [
      'PROJ-123 fix: correct rounding error (#1)',
      '',
      '* fix: correct rounding error',
      '',
      '* feat: add unrelated capability',
    ].join('\n');
    const commits = [{ message, hash: 'sha1' }];

    // With the plain pattern the ticket-prefixed header doesn't parse, so it
    // falls back to the bullets (which include a "feat").
    expect(unsquashCommits(commits, baseHeaderPattern)).toEqual([
      { message: 'fix: correct rounding error', hash: 'sha1' },
      { message: 'feat: add unrelated capability', hash: 'sha1' },
    ]);

    // With the ticket-tolerant pattern, the header itself now parses as
    // "fix" and is deferred to - the bullets (including the "feat") are
    // ignored entirely, same as any other already-parseable header.
    expect(unsquashCommits(commits, ticketTolerantHeaderPattern)).toEqual(
      commits,
    );
  });
});
