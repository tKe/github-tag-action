import * as utils from '../src/utils';
import { getValidTags } from '../src/utils';
import * as core from '@actions/core';
import * as github from '../src/github';
import { defaultChangelogRules } from '../src/defaults';

jest.spyOn(core, 'debug').mockImplementation(() => {});
jest.spyOn(core, 'warning').mockImplementation(() => {});

const regex = /^v/;

describe('utils', () => {
  it('extracts branch from ref', () => {
    /*
     * Given
     */
    const remoteRef = 'refs/heads/master';

    /*
     * When
     */
    const branch = utils.getBranchFromRef(remoteRef);

    /*
     * Then
     */
    expect(branch).toEqual('master');
  });

  it('test if ref is PR', () => {
    /*
     * Given
     */
    const remoteRef = 'refs/pull/123/merge';

    /*
     * When
     */
    const isPullRequest = utils.isPr(remoteRef);

    /*
     * Then
     */
    expect(isPullRequest).toEqual(true);
  });

  it('returns valid tags', async () => {
    /*
     * Given
     */
    const testTags = [
      {
        name: 'release-1.2.3',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
      {
        name: 'v1.2.3',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
    ];
    const mockListTags = jest
      .spyOn(github, 'listTags')
      .mockImplementation(async () => testTags);

    /*
     * When
     */
    const validTags = await getValidTags(regex, false);

    /*
     * Then
     */
    expect(mockListTags).toHaveBeenCalled();
    expect(validTags).toHaveLength(1);
  });

  it('returns sorted tags', async () => {
    /*
     * Given
     */
    const testTags = [
      {
        name: 'v1.2.4-prerelease.1',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
      {
        name: 'v1.2.4-prerelease.2',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
      {
        name: 'v1.2.4-prerelease.0',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
      {
        name: 'v1.2.3',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
    ];
    const mockListTags = jest
      .spyOn(github, 'listTags')
      .mockImplementation(async () => testTags);

    /*
     * When
     */
    const validTags = await getValidTags(regex, false);

    /*
     * Then
     */
    expect(mockListTags).toHaveBeenCalled();
    expect(validTags[0]).toEqual({
      name: 'v1.2.4-prerelease.2',
      commit: { sha: 'string', url: 'string' },
      zipball_url: 'string',
      tarball_url: 'string',
      node_id: 'string',
    });
  });

  it('returns only prefixed tags', async () => {
    /*
     * Given
     */
    const testTags = [
      {
        name: 'app2/5.0.0',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
      {
        name: '7.0.0',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
      {
        name: 'app1/3.0.0',
        commit: { sha: 'string', url: 'string' },
        zipball_url: 'string',
        tarball_url: 'string',
        node_id: 'string',
      },
    ];
    const mockListTags = jest
      .spyOn(github, 'listTags')
      .mockImplementation(async () => testTags);
    /*
     * When
     */
    const validTags = await getValidTags(/^app1\//, false);
    /*
     * Then
     */
    expect(mockListTags).toHaveBeenCalled();
    expect(validTags).toHaveLength(1);
    expect(validTags[0]).toEqual({
      name: 'app1/3.0.0',
      commit: { sha: 'string', url: 'string' },
      zipball_url: 'string',
      tarball_url: 'string',
      node_id: 'string',
    });
  });

  describe('custom release types', () => {
    it('maps custom release types', () => {
      /*
       * Given
       */
      const customReleasesString =
        'james:preminor,bond:premajor,007:major:Breaking Changes,feat:minor';

      /*
       * When
       */
      const mappedReleases = utils.mapCustomReleaseRules(customReleasesString);

      /*
       * Then
       */
      expect(mappedReleases).toEqual([
        { type: 'james', release: 'preminor' },
        { type: 'bond', release: 'premajor' },
        { type: '007', release: 'major', section: 'Breaking Changes' },
        {
          type: 'feat',
          release: 'minor',
          section: defaultChangelogRules['feat'].section,
        },
      ]);
    });

    it('filters out invalid custom release types', () => {
      /*
       * Given
       */
      const customReleasesString = 'james:pre-release,bond:premajor';

      /*
       * When
       */
      const mappedReleases = utils.mapCustomReleaseRules(customReleasesString);

      /*
       * Then
       */
      expect(mappedReleases).toEqual([{ type: 'bond', release: 'premajor' }]);
    });
  });

  describe('method: mergeWithDefaultChangelogRules', () => {
    it('combines non-existing type rules with default rules', () => {
      /**
       * Given
       */
      const newRule = {
        type: 'james',
        release: 'major',
        section: '007 Changes',
      };

      /**
       * When
       */
      const result = utils.mergeWithDefaultChangelogRules([newRule]);

      /**
       * Then
       */
      expect(result).toEqual([
        ...Object.values(defaultChangelogRules),
        newRule,
      ]);
    });

    it('overwrites existing default type rules with provided rules', () => {
      /**
       * Given
       */
      const newRule = {
        type: 'feat',
        release: 'minor',
        section: '007 Changes',
      };

      /**
       * When
       */
      const result = utils.mergeWithDefaultChangelogRules([newRule]);
      const overWrittenRule = result.find((rule) => rule.type === 'feat');

      /**
       * Then
       */
      expect(overWrittenRule?.section).toBe(newRule.section);
    });

    it('returns only the rules having changelog section', () => {
      /**
       * Given
       */
      const mappedReleaseRules = [
        { type: 'james', release: 'major', section: '007 Changes' },
        { type: 'bond', release: 'minor', section: undefined },
      ];

      /**
       * When
       */
      const result = utils.mergeWithDefaultChangelogRules(mappedReleaseRules);

      /**
       * Then
       */
      expect(result).toContainEqual(mappedReleaseRules[0]);
      expect(result).not.toContainEqual(mappedReleaseRules[1]);
    });
  });

  describe('filterCommits squash handling', () => {
    const opts = {
      headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
      breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/,
      noteKeywords: ['BREAKING CHANGE'],
    };
    const noPaths: string[] = [];
    const noScopes: string[] = [];
    const noIgnore: string[] = [];

    it('leaves an ordinary non-squash commit untouched regardless of squash flag', async () => {
      const commits = [
        { message: 'fix: correct rounding error', hash: 'sha1' },
      ];
      const result = await utils.filterCommits(
        commits,
        noPaths,
        noScopes,
        noIgnore,
        'fallback',
        opts
      );
      expect(result).toEqual(commits);
    });

    it('defers to the header when it already parses, ignoring bullets entirely', async () => {
      const message = [
        'fix: processing step execution bugs (#252)',
        '',
        '* fix: dispatch stepCompleted when external processing step completes',
        '',
        '* feat(process): tidy up processing step logic',
      ].join('\n');
      const commits = [{ message, hash: 'sha1' }];

      const result = await utils.filterCommits(
        commits,
        noPaths,
        noScopes,
        noIgnore,
        'fallback',
        opts
      );

      expect(result).toEqual([
        { message: 'fix: processing step execution bugs (#252)', hash: 'sha1' },
      ]);
    });

    it('falls back to bulleted sub-commits when the header does not parse', async () => {
      const message = [
        'Add feature X (#123)',
        '',
        '* feat: implement X',
        '',
        '* chore: bump vitest to match coverage',
        '',
        '* fix: align node engine range with vitest 5',
      ].join('\n');
      const commits = [{ message, hash: 'sha1' }];

      const result = await utils.filterCommits(
        commits,
        noPaths,
        noScopes,
        noIgnore,
        'fallback',
        opts
      );

      expect(result).toEqual([
        { message: 'Add feature X (#123)', hash: 'sha1' },
        { message: 'feat: implement X', hash: 'sha1' },
        { message: 'chore: bump vitest to match coverage', hash: 'sha1' },
        { message: 'fix: align node engine range with vitest 5', hash: 'sha1' },
      ]);
    });

    it('strips git autosquash artifacts (amend!/fixup!/squash!) from extracted bullets', async () => {
      const message = [
        'Add feature X (#123)',
        '',
        '* feat: implement X',
        '',
        '* amend! feat: implement X',
        '',
        '* fixup! feat: implement X',
        '',
        '* squash! feat: implement X',
      ].join('\n');
      const commits = [{ message, hash: 'sha1' }];

      const result = await utils.filterCommits(
        commits,
        noPaths,
        noScopes,
        noIgnore,
        'fallback',
        opts
      );

      expect(result).toEqual([
        { message: 'Add feature X (#123)', hash: 'sha1' },
        { message: 'feat: implement X', hash: 'sha1' },
      ]);
    });

    it('does not extract bullets at all when squash is false, even with an unparseable header', async () => {
      const message = 'Add feature X (#123)\n\n* feat: implement X';
      const commits = [{ message, hash: 'sha1' }];

      const result = await utils.filterCommits(
        commits,
        noPaths,
        noScopes,
        noIgnore,
        'off',
        opts
      );

      expect(result).toEqual([{ message, hash: 'sha1' }]);
    });

    it('full mode analyzes the header and bullets even when the header parses', async () => {
      const message = 'fix: handle X (#1)\n\n* feat: add Y';
      const result = await utils.filterCommits(
        [{ message, hash: 'sha1' }],
        noPaths,
        noScopes,
        noIgnore,
        'full',
        opts
      );
      expect(result).toEqual([
        { message: 'fix: handle X (#1)', hash: 'sha1' },
        { message: 'feat: add Y', hash: 'sha1' },
      ]);
    });

    describe('splitSquash', () => {
      it("attributes bodies to their bullet and the separator's trailers to the squash", () => {
        // GitHub's default squash format, modelled on a079ba4.
        const message = [
          'Update Node version to 20 (#202)',
          '',
          '* fix: update Node version to 20',
          '',
          '* ci: update .github/workflows/test.yml',
          '',
          'Co-authored-by: A <a@example.com>',
          '',
          '---------',
          '',
          'Co-authored-by: B <b@example.com>',
        ].join('\n');
        expect(utils.splitSquash(message, opts.headerPattern)).toEqual({
          header:
            'Update Node version to 20 (#202)\n\nCo-authored-by: B <b@example.com>',
          inner: [
            'fix: update Node version to 20',
            'ci: update .github/workflows/test.yml\n\nCo-authored-by: A <a@example.com>',
          ],
        });
      });

      it('keeps a body ending a bullet with its footers', () => {
        const message = [
          'feat(api): widgets (#42)',
          '',
          '* feat(api): add widgets',
          '',
          'BREAKING CHANGE: widgets replace gadgets',
          '* fix(api): handle nulls',
        ].join('\n');
        expect(utils.splitSquash(message, opts.headerPattern)!.inner).toEqual([
          'feat(api): add widgets\n\nBREAKING CHANGE: widgets replace gadgets',
          'fix(api): handle nulls',
        ]);
      });

      it('does not split a body list of non-conventional items', () => {
        // Modelled on d816f15.
        const message = [
          'feat(test.yml): add summary and changelog to release step',
          '',
          '* Adds a new step to write a summary for the release.',
          '* Updates the id of the Autotag step to tag.',
          '',
          'This change improves readability.',
        ].join('\n');
        expect(utils.splitSquash(message, opts.headerPattern)).toBeUndefined();
      });

      it('does not split indented conventional bullets', () => {
        const message = 'feat: x\n\nChanges:\n  * fix: y\n  - feat: z';
        expect(utils.splitSquash(message, opts.headerPattern)).toBeUndefined();
      });

      it('treats a separator followed by prose as body text', () => {
        const message = [
          'Squash (#1)',
          '',
          '* fix: a',
          '',
          '---------',
          '',
          'Some closing remarks.',
        ].join('\n');
        expect(utils.splitSquash(message, opts.headerPattern)).toEqual({
          header: 'Squash (#1)',
          inner: ['fix: a\n\n---------\n\nSome closing remarks.'],
        });
      });

      it('only uses the last separator of a nested squash', () => {
        const message = [
          'Outer (#50)',
          '',
          '* Inner title (#42)',
          '',
          '* feat(api): add widgets',
          '',
          '---------',
          '',
          'Co-authored-by: X <x@example.com>',
          '',
          '* fix(web): something',
          '',
          '---------',
          '',
          'Co-authored-by: Y <y@example.com>',
        ].join('\n');
        expect(utils.splitSquash(message, opts.headerPattern)).toEqual({
          // "* Inner title (#42)" is not conventional, so it is not a boundary.
          header:
            'Outer (#50)\n\n* Inner title (#42)\n\nCo-authored-by: Y <y@example.com>',
          inner: [
            'feat(api): add widgets\n\n---------\n\nCo-authored-by: X <x@example.com>',
            'fix(web): something',
          ],
        });
      });
    });

    describe('scopes, ignore keywords and breaking changes', () => {
      const squash = [
        'feat(web): new page (#12)',
        '',
        '* feat(web): add page',
        '',
        '* fix(api)!: reject nulls',
        '',
        '* fix: typo',
        '',
        'BREAKING CHANGE: page URLs changed',
        '',
        '---------',
        '',
        'Co-authored-by: A <a@example.com>',
      ].join('\n');
      const run = (
        mode: utils.SquashMode,
        scopes: string[],
        ignore = noIgnore
      ) =>
        utils.filterCommits(
          [{ message: squash, hash: 'sha1' }],
          noPaths,
          scopes,
          ignore,
          mode,
          opts
        );
      const messages = async (...args: Parameters<typeof run>) =>
        (await run(...args)).map(({ message }) => message);

      it('full: each eligible inner commit with its own footers; scope-less ones inherit', async () => {
        expect(await messages('full', ['web'])).toEqual([
          'feat(web): new page (#12)\n\nCo-authored-by: A <a@example.com>',
          'feat(web): add page',
          'fix: typo\n\nBREAKING CHANGE: page URLs changed',
        ]);
        expect(await messages('full', ['api'])).toEqual([
          'fix(api)!: reject nulls',
        ]);
      });

      it('fallback: a matched header carries breaking changes from eligible inner commits', async () => {
        expect(await messages('fallback', [])).toEqual([
          [
            'feat(web): new page (#12)',
            'Co-authored-by: A <a@example.com>',
            'BREAKING CHANGE: reject nulls',
            'BREAKING CHANGE: page URLs changed',
          ].join('\n\n'),
        ]);
        // fix(api)! is out of scope for web; the scope-less "fix: typo" inherits web.
        expect(await messages('fallback', ['web'])).toEqual([
          [
            'feat(web): new page (#12)',
            'Co-authored-by: A <a@example.com>',
            'BREAKING CHANGE: page URLs changed',
          ].join('\n\n'),
        ]);
      });

      it('fallback: an out-of-scope header falls back to eligible inner commits', async () => {
        expect(await messages('fallback', ['api'])).toEqual([
          'fix(api)!: reject nulls',
        ]);
      });

      it('ignore keywords in an inner commit skip only that commit', async () => {
        expect(await messages('full', [], ['typo'])).toEqual([
          'feat(web): new page (#12)\n\nCo-authored-by: A <a@example.com>',
          'feat(web): add page',
          'fix(api)!: reject nulls',
        ]);
      });

      it("ignore keywords in the squash's own message or trailers skip it entirely", async () => {
        expect(await messages('full', [], ['new page'])).toEqual([]);
        expect(await messages('fallback', [], ['a@example.com'])).toEqual([]);
      });

      it('off: the whole message is one commit, as written', async () => {
        expect(await messages('off', [])).toEqual([squash]);
        expect(await messages('off', [], ['typo'])).toEqual([]);
      });
    });

    it('parses squash mode names and legacy booleans', () => {
      expect(utils.parseSquashMode('')).toBe('off');
      expect(utils.parseSquashMode('false')).toBe('off');
      expect(utils.parseSquashMode('true')).toBe('full');
      expect(utils.parseSquashMode('Fallback')).toBe('fallback');
      expect(utils.parseSquashMode('full')).toBe('full');
      expect(utils.parseSquashMode('off')).toBe('off');
      expect(() => utils.parseSquashMode('bogus')).toThrow();
    });
  });
});
