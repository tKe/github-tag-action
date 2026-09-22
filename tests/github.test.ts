import { compareCommits, listTags } from '../src/github';

const TOTAL_COMMITS = 320;

jest.mock(
  '@actions/github',
  jest.fn().mockImplementation(() => {
    const compareCommitsWithBasehead = jest
      .fn()
      .mockImplementation(
        ({
          basehead,
          page,
          per_page,
        }: {
          basehead: string;
          page: number;
          per_page: number;
        }) => {
          const start = (page - 1) * per_page;
          const commits = [
            ...new Array(Math.max(0, TOTAL_COMMITS - start)).keys(),
          ]
            .slice(0, per_page)
            .map((_) => ({
              sha: `sha-${start + _}`,
              commit: { message: `commit ${start + _} (${basehead})` },
            }));
          return {
            data: {
              total_commits: TOTAL_COMMITS,
              commits,
            },
          };
        },
      );

    // Mimics octokit.paginate for the one route this codebase actually pages
    // through, driving the compareCommitsWithBasehead mock above directly
    // (rather than routing through GitHub's Link-header machinery, which
    // doesn't exist in this mock).
    const paginate = jest.fn(
      async (
        route: string,
        params: Record<string, unknown>,
        mapFn: (response: unknown) => unknown[],
      ) => {
        if (route !== 'GET /repos/{owner}/{repo}/compare/{basehead}') {
          throw new Error(`paginate mock does not support route: ${route}`);
        }
        const perPage = (params.per_page as number) ?? 30;
        let page = 1;
        let results: unknown[] = [];
        for (;;) {
          const response = compareCommitsWithBasehead({ ...params, page });
          const items = mapFn(response);
          results = results.concat(items);
          if (items.length < perPage) break;
          page++;
        }
        return results;
      },
    );

    return {
      context: { repo: { owner: 'mock-owner', repo: 'mock-repo' } },
      getOctokit: jest.fn().mockReturnValue({
        paginate,
        rest: {
          repos: {
            listTags: jest
              .fn()
              .mockImplementation(({ page }: { page: number }) => {
                if (page === 6) {
                  return { data: [] };
                }
                const res = [...new Array(100).keys()].map((_) => ({
                  name: `v0.0.${_ + (page - 1) * 100}`,
                  commit: { sha: 'string', url: 'string' },
                  zipball_url: 'string',
                  tarball_url: 'string',
                  node_id: 'string',
                }));
                return { data: res };
              }),
            compareCommitsWithBasehead,
          },
        },
      }),
    };
  }),
);

describe('github', () => {
  it('returns all tags', async () => {
    const tags = await listTags(true);
    expect(tags.length).toEqual(500);
    expect(tags[499]).toEqual({
      name: 'v0.0.499',
      commit: { sha: 'string', url: 'string' },
      zipball_url: 'string',
      tarball_url: 'string',
      node_id: 'string',
    });
  });

  it('returns only the last 100 tags', async () => {
    const tags = await listTags(true);
    expect(tags.length).toEqual(500);
    expect(tags[99]).toEqual({
      name: 'v0.0.99',
      commit: { sha: 'string', url: 'string' },
      zipball_url: 'string',
      tarball_url: 'string',
      node_id: 'string',
    });
  });

  it('paginates through octokit.paginate past the 250-commit compareCommits truncation limit', async () => {
    const commits = await compareCommits('v1.0.0', 'main');
    expect(commits.length).toEqual(TOTAL_COMMITS);
    expect(commits[0].sha).toEqual('sha-0');
    expect(commits[TOTAL_COMMITS - 1].sha).toEqual(`sha-${TOTAL_COMMITS - 1}`);
  });
});
