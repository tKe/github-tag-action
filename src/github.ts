import { context, getOctokit } from '@actions/github';
import * as core from '@actions/core';

let octokitSingleton: ReturnType<typeof getOctokit>;

type Tag = {
  name: string;
  commit: {
    sha: string;
    url: string;
  };
  zipball_url: string;
  tarball_url: string;
  node_id: string;
};

export function getOctokitSingleton() {
  if (octokitSingleton) {
    return octokitSingleton;
  }
  const githubToken = core.getInput('github_token');
  octokitSingleton = getOctokit(githubToken);
  return octokitSingleton;
}

export async function listTags(
  shouldFetchAllTags = false,
  fetchedTags: Tag[] = [],
  page = 1,
): Promise<Tag[]> {
  const octokit = getOctokitSingleton();

  const tags = await octokit.rest.repos.listTags({
    ...context.repo,
    per_page: 100,
    page,
  });

  if (tags.data.length < 100 || shouldFetchAllTags === false) {
    return [...fetchedTags, ...tags.data];
  }

  return listTags(shouldFetchAllTags, [...fetchedTags, ...tags.data], page + 1);
}

export async function compareCommits(baseRef: string, headRef: string) {
  const octokit = getOctokitSingleton();
  core.debug(`Comparing commits (${baseRef}...${headRef})`);

  // compareCommits (and the GitHub compare API generally) silently truncates
  // at 250 commits with no way to page further. compareCommitsWithBasehead
  // is one of octokit's known paginating endpoints (it follows the
  // response's Link header), so use octokit.paginate to walk every page
  // instead of handling ranges larger than that.
  return octokit.paginate(
    'GET /repos/{owner}/{repo}/compare/{basehead}',
    {
      ...context.repo,
      basehead: `${baseRef}...${headRef}`,
      per_page: 100,
    },
    (response) => response.data.commits,
  );
}

export async function getCommitFiles(sha: string): Promise<string[]> {
  const octokit = getOctokitSingleton();
  const response = await octokit.rest.repos.getCommit({
    ...context.repo,
    ref: sha,
  });
  return (response.data.files ?? []).map((file) => file.filename);
}

export async function createTag(
  newTag: string,
  createAnnotatedTag: boolean,
  GITHUB_SHA: string,
) {
  const octokit = getOctokitSingleton();
  let annotatedTag:
    | Awaited<ReturnType<typeof octokit.rest.git.createTag>>
    | undefined = undefined;
  if (createAnnotatedTag) {
    core.debug(`Creating annotated tag.`);
    annotatedTag = await octokit.rest.git.createTag({
      ...context.repo,
      tag: newTag,
      message: newTag,
      object: GITHUB_SHA,
      type: 'commit',
    });
  }

  core.debug(`Pushing new tag to the repo.`);
  await octokit.rest.git.createRef({
    ...context.repo,
    ref: `refs/tags/${newTag}`,
    sha: annotatedTag ? annotatedTag.data.sha : GITHUB_SHA,
  });
}
