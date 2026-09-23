import * as core from '@actions/core';
import { gte, inc, parse, valid } from 'semver';
import { analyzeCommits } from '@semantic-release/commit-analyzer';
import { generateNotes } from '@semantic-release/release-notes-generator';
import conventionalChangelogConventionalcommits from 'conventional-changelog-conventionalcommits';
import { getBranchFromRef, isPr, getCommits, getLatestPrereleaseTag, getLatestTag, getValidTags, mapCustomReleaseRules, mergeWithDefaultChangelogRules, } from './utils.js';
import { createTag } from './github.js';
import { unsquashCommits, withTicketPrefixTolerance } from './unsquash.js';
export default async function main() {
    const defaultBump = core.getInput('default_bump');
    const defaultPreReleaseBump = core.getInput('default_prerelease_bump');
    const tagPrefix = core.getInput('tag_prefix');
    const customTag = core.getInput('custom_tag');
    const releaseBranches = core.getInput('release_branches');
    const preReleaseBranches = core.getInput('pre_release_branches');
    const appendToPreReleaseTag = core.getInput('append_to_pre_release_tag');
    const createAnnotatedTag = /true/i.test(core.getInput('create_annotated_tag'));
    const dryRun = core.getInput('dry_run');
    const customReleaseRules = core.getInput('custom_release_rules');
    const shouldFetchAllTags = core.getInput('fetch_all_tags');
    const commitSha = core.getInput('commit_sha');
    const pathFilter = core
        .getInput('path_filter')
        .split('\n')
        .map((p) => p.trim())
        .filter((p) => p !== '');
    const shouldUnsquash = /true/i.test(core.getInput('unsquash_commits'));
    const allowTicketPrefix = /true/i.test(core.getInput('allow_ticket_prefix'));
    let mappedReleaseRules;
    if (customReleaseRules) {
        mappedReleaseRules = mapCustomReleaseRules(customReleaseRules);
    }
    const presetConfig = conventionalChangelogConventionalcommits({
        types: mergeWithDefaultChangelogRules(mappedReleaseRules),
    });
    // Both unsquash_commits and allow_ticket_prefix require overriding the
    // parser away from analyzeCommits' own default (which is otherwise
    // conventional-changelog-angular, not the conventionalcommits preset
    // generateNotes already uses below) - build custom parserOpts whenever
    // either is enabled, independent of one another.
    const customParserOpts = shouldUnsquash || allowTicketPrefix
        ? {
            ...presetConfig.parser,
            headerPattern: allowTicketPrefix
                ? withTicketPrefixTolerance(presetConfig.parser.headerPattern)
                : presetConfig.parser.headerPattern,
        }
        : undefined;
    const { GITHUB_REF, GITHUB_SHA } = process.env;
    if (!GITHUB_REF) {
        core.setFailed('Missing GITHUB_REF.');
        return;
    }
    const commitRef = commitSha || GITHUB_SHA;
    if (!commitRef) {
        core.setFailed('Missing commit_sha or GITHUB_SHA.');
        return;
    }
    const currentBranch = getBranchFromRef(GITHUB_REF);
    const isReleaseBranch = releaseBranches
        .split(',')
        .some((branch) => currentBranch.match(branch));
    const isPreReleaseBranch = preReleaseBranches
        .split(',')
        .some((branch) => currentBranch.match(branch));
    const isPullRequest = isPr(GITHUB_REF);
    const isPrerelease = !isReleaseBranch && !isPullRequest && isPreReleaseBranch;
    // Sanitize identifier according to
    // https://semver.org/#backusnaur-form-grammar-for-valid-semver-versions
    const identifier = (appendToPreReleaseTag ? appendToPreReleaseTag : currentBranch).replace(/[^a-zA-Z0-9-]/g, '-');
    const prefixRegex = new RegExp(`^${tagPrefix}`);
    const validTags = await getValidTags(prefixRegex, /true/i.test(shouldFetchAllTags));
    const latestTag = getLatestTag(validTags, prefixRegex, tagPrefix);
    const latestPrereleaseTag = getLatestPrereleaseTag(validTags, identifier, prefixRegex);
    let commits;
    let analysisCommits;
    let newVersion;
    if (customTag) {
        commits = await getCommits(latestTag.commit.sha, commitRef, pathFilter);
        analysisCommits = shouldUnsquash
            ? unsquashCommits(commits, customParserOpts.headerPattern)
            : commits;
        core.setOutput('release_type', 'custom');
        newVersion = customTag;
    }
    else {
        let previousTag;
        let previousVersion;
        if (!latestPrereleaseTag) {
            previousTag = latestTag;
        }
        else {
            previousTag = gte(latestTag.name.replace(prefixRegex, ''), latestPrereleaseTag.name.replace(prefixRegex, ''))
                ? latestTag
                : latestPrereleaseTag;
        }
        if (!previousTag) {
            core.setFailed('Could not find previous tag.');
            return;
        }
        previousVersion = parse(previousTag.name.replace(prefixRegex, ''));
        if (!previousVersion) {
            core.setFailed('Could not parse previous tag.');
            return;
        }
        core.info(`Previous tag was ${previousTag.name}, previous version was ${previousVersion.version}.`);
        core.setOutput('previous_version', previousVersion.version);
        core.setOutput('previous_tag', previousTag.name);
        commits = await getCommits(previousTag.commit.sha, commitRef, pathFilter);
        analysisCommits = shouldUnsquash
            ? unsquashCommits(commits, customParserOpts.headerPattern)
            : commits;
        let bump = await analyzeCommits({
            releaseRules: mappedReleaseRules
                ? // analyzeCommits doesn't appreciate rules with a section /shrug
                    mappedReleaseRules.map(({ section, ...rest }) => ({ ...rest }))
                : undefined,
            parserOpts: customParserOpts,
        }, { commits: analysisCommits, logger: { log: console.info.bind(console) } });
        // Determine if we should continue with tag creation based on main vs prerelease branch
        let shouldContinue = true;
        if (isPrerelease) {
            if (!bump && defaultPreReleaseBump === 'false') {
                shouldContinue = false;
            }
        }
        else {
            if (!bump && defaultBump === 'false') {
                shouldContinue = false;
            }
        }
        // Default bump is set to false and we did not find an automatic bump
        if (!shouldContinue) {
            core.debug('No commit specifies the version bump. Skipping the tag creation.');
            return;
        }
        // If we don't have an automatic bump for the prerelease, just set our bump as the default
        if (isPrerelease && !bump) {
            bump = defaultPreReleaseBump;
        }
        // If somebody uses custom release rules on a prerelease branch they might create a 'preprepatch' bump.
        const preReg = /^pre/;
        if (isPrerelease && preReg.test(bump)) {
            bump = bump.replace(preReg, '');
        }
        const releaseType = isPrerelease
            ? `pre${bump}`
            : bump || defaultBump;
        core.setOutput('release_type', releaseType);
        const incrementedVersion = inc(previousVersion, releaseType, identifier);
        if (!incrementedVersion) {
            core.setFailed('Could not increment version.');
            return;
        }
        if (!valid(incrementedVersion)) {
            core.setFailed(`${incrementedVersion} is not a valid semver.`);
            return;
        }
        newVersion = incrementedVersion;
    }
    core.info(`New version is ${newVersion}.`);
    core.setOutput('new_version', newVersion);
    const newTag = `${tagPrefix}${newVersion}`;
    core.info(`New tag after applying prefix is ${newTag}.`);
    core.setOutput('new_tag', newTag);
    const changelog = await generateNotes({
        parserOpts: customParserOpts ?? presetConfig.parser,
        writerOpts: presetConfig.writer,
    }, {
        commits: analysisCommits,
        cwd: process.cwd(),
        logger: { log: console.info.bind(console) },
        options: {
            repositoryUrl: `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}`,
        },
        lastRelease: { gitTag: latestTag.name },
        nextRelease: { gitTag: newTag, version: newVersion },
    });
    core.info(`Changelog is ${changelog}.`);
    core.setOutput('changelog', changelog);
    if (!isReleaseBranch && !isPreReleaseBranch) {
        core.info('This branch is neither a release nor a pre-release branch. Skipping the tag creation.');
        return;
    }
    if (validTags.map((tag) => tag.name).includes(newTag)) {
        core.info('This tag already exists. Skipping the tag creation.');
        return;
    }
    if (/true/i.test(dryRun)) {
        core.info('Dry run: not performing tag action.');
        return;
    }
    await createTag(newTag, createAnnotatedTag, commitRef);
}
