# GitHub Tag Action

A GitHub Action to automatically bump and tag master, on merge, with the latest SemVer formatted version. Works on any platform.

## Usage

```yaml
name: Bump version
on:
  push:
    branches:
      - master
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - name: Bump version and push tag
        id: tag_version
        uses: tKe/github-tag-action@master # pin to a release tag/SHA once one exists
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
      - name: Create a GitHub release
        uses: ncipollo/release-action@v1
        with:
          tag: ${{ steps.tag_version.outputs.new_tag }}
          name: Release ${{ steps.tag_version.outputs.new_tag }}
          body: ${{ steps.tag_version.outputs.changelog }}
```

### 📥 Inputs

- **github_token** _(required)_ - Required for permission to tag the repo. Usually `${{ secrets.GITHUB_TOKEN }}`.
- **commit_sha** _(optional)_ - The commit SHA value to add the tag. If specified, it uses this value instead GITHUB_SHA. It could be useful when a previous step merged a branch into github.ref.

#### Fetch all tags

- **fetch_all_tags** _(optional)_ - By default, this action fetch the last 100 tags from Github. Sometimes, this is not enough and using this action will fetch all tags recursively (default: `false`).

#### Filter branches

- **release_branches** _(optional)_ - Comma separated list of branches (JavaScript regular expression accepted) that will generate the release tags. Other branches and pull-requests generate versions postfixed with the commit hash and do not generate any repository tag. Examples: `master` or `.*` or `release.*,hotfix.*,master`... (default: `master,main`).
- **pre_release_branches** _(optional)_ - Comma separated list of branches (JavaScript regular expression accepted) that will generate the pre-release tags.

#### Customize the tag

- **default_bump** _(optional)_ - Which type of bump to use when [none is explicitly provided](#bumping) when commiting to a release branch (default: `patch`). You can also set `false` to avoid generating a new tag when none is explicitly provided. Can be `patch, minor or major`.
- **default_prerelease_bump** _(optional)_ - Which type of bump to use when [none is explicitly provided](#bumping) when commiting to a prerelease branch (default: `prerelease`). You can also set `false` to avoid generating a new tag when none is explicitly provided. Can be `prerelease, prepatch, preminor or premajor`.
- **custom_tag** _(optional)_ - Custom tag name. If specified, it overrides bump settings.
- **create_annotated_tag** _(optional)_ - Boolean to create an annotated rather than a lightweight one (default: `false`).
- **tag_prefix** _(optional)_ - A prefix to the tag name (default: `v`).
- **append_to_pre_release_tag** _(optional)_ - A suffix to the pre-release tag name (default: `<branch>`).

#### Customize the conventional commit messages & titles of changelog sections

- **custom_release_rules** _(optional)_ - Comma separated list of release rules.

  __Format__: `<keyword>:<release_type>:<changelog_section>` where `<changelog_section>` is optional and will default to [Angular's conventions](https://github.com/conventional-changelog/conventional-changelog/tree/master/packages/conventional-changelog-angular).

  __Examples__:
    1. `hotfix:patch,pre-feat:preminor`,
    2. `bug:patch:Bug Fixes,chore:patch:Chores`

#### Filter commits by path

- **path_filter** _(optional)_ - Newline-separated, ordered list of glob patterns (e.g. `packages/my-module/**`), evaluated `.gitignore`-style (compatible with [`tj-actions/changed-files`](https://github.com/tj-actions/changed-files)): a leading `!` excludes files matched by an earlier pattern, and later patterns override earlier ones for files they match. When set, only commits that end up with at least one matching file are considered for the bump/changelog calculation. Leave empty (default) to consider all commits regardless of the files they touch.

  Useful in monorepos, to avoid a commit in an unrelated module triggering an unwanted version bump for a module it doesn't actually affect.

  Determines each commit's changed files from the local git checkout when available (this action already requires a full checkout to push a tag, so no extra `fetch-depth` configuration should be needed), falling back to an extra GitHub API call per commit otherwise.

  __Example__:
  ```yaml
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: tKe/github-tag-action@v1
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          path_filter: |
            packages/my-module/**
            !**/*.md
  ```

#### Ticket prefixes and squash-merge commits

- **allow_ticket_prefix** _(optional)_ - Boolean. When `true`, tolerates an optional leading ticket-style prefix (e.g. `PROJ-123 fix: ...`, `[PROJ-123] fix: ...`) before the conventional-commit type, which is otherwise unrecognized and contributes nothing to the bump/changelog. Independent of `unsquash_commits` - useful on its own for ordinary (non-squashed) commits that carry a ticket ID ahead of the type. Default: `false`.

- **unsquash_commits** _(optional)_ - Boolean. When `true`, improves handling of GitHub squash-merge commits: when a squash commit's own header doesn't parse to a conventional-commit type, falls back to analyzing its bulleted sub-commit messages (GitHub's default squash-merge body format) individually instead of contributing nothing. A squash commit whose header already parses to a real type always defers to that header - the human-curated PR title/type is treated as authoritative and never overridden by individual pre-squash commit types, so this only ever *recovers* commits that currently contribute no signal at all, never discards an existing one. Combinable with, but independent of, `allow_ticket_prefix`. Default: `false`.

  Enabling either input also enables the `!` breaking-change shorthand (e.g. `feat!: ...`), which `analyzeCommits` does not recognize by default.

  __Example__:
  ```yaml
      - uses: tKe/github-tag-action@v1
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          allow_ticket_prefix: true
          unsquash_commits: true
  ```

#### Debugging

- **dry_run** _(optional)_ - Do not perform tagging, just calculate next version and changelog, then exit

### 📤 Outputs

- **new_tag** - The value of the newly calculated tag. Note that if there hasn't been any new commit, this will be `undefined`.
- **new_version** - The value of the newly created tag without the prefix. Note that if there hasn't been any new commit, this will be `undefined`.
- **previous_tag** - The value of the previous tag (or `v0.0.0` if none). Note that if `custom_tag` is set, this will be `undefined`.
- **previous_version** - The value of the previous tag (or `0.0.0` if none) without the prefix. Note that if `custom_tag` is set, this will be `undefined`.
- **release_type** - The computed release type (`major`, `minor`, `patch` or `custom` - can be prefixed with `pre`).
- **changelog** - The [conventional changelog](https://github.com/conventional-changelog/conventional-changelog) since the previous tag.

> **_Note:_** This action creates a [lightweight tag](https://developer.github.com/v3/git/refs/#create-a-reference) by default.

### Bumping

The action will parse the new commits since the last tag using the [semantic-release](https://github.com/semantic-release/semantic-release) conventions.

semantic-release uses the commit messages to determine the type of changes in the codebase. Following formalized conventions for commit messages, semantic-release automatically determines the next [semantic version](https://semver.org) number.

By default semantic-release uses [Angular Commit Message Conventions](https://github.com/angular/angular.js/blob/master/DEVELOPERS.md#-git-commit-guidelines).

Here is an example of the release type that will be done based on a commit messages:

<table>
<tr>
<td> Commit message </td> <td> Release type </td>
</tr>
<tr>
<td>

```
fix(pencil): stop graphite breaking when too much pressure applied
```

</td>
<td>Patch Release</td>
</tr>
<tr>
<td>

```
feat(pencil): add 'graphiteWidth' option
```

</td>
<td>Minor Release</td>
</tr>
<tr>
<td>

```
perf(pencil): remove graphiteWidth option

BREAKING CHANGE: The graphiteWidth option has been removed.
The default graphite width of 10mm is always used for performance reasons.
```

</td>
<td>Major Release</td>
</tr>
</table>

If no commit message contains any information, then **default_bump** will be used.

## Credits

[anothrNick/github-tag-action](https://github.com/anothrNick/github-tag-action) - a similar action using a Dockerfile (hence not working on macOS)