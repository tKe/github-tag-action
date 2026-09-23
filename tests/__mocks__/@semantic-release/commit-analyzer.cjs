'use strict';

async function analyzeCommits(pluginConfig, context) {
  const dominated = { major: 3, minor: 2, patch: 1 };
  const rules = [
    ...(pluginConfig.releaseRules || []),
    { breaking: true, release: 'major' },
    { type: 'feat', release: 'minor' },
    { type: 'fix', release: 'patch' },
    { type: 'perf', release: 'patch' },
  ];
  const headerPattern =
    pluginConfig.parserOpts && pluginConfig.parserOpts.headerPattern;

  function commitType(msg) {
    if (headerPattern) {
      const match = headerPattern.exec(msg.split('\n')[0]);
      return match ? match[1] : null;
    }
    // Fallback used only when no parserOpts are supplied - mirrors the
    // action's own default (no preset passed to analyzeCommits).
    for (const rule of rules) {
      if (rule.type && msg.startsWith(rule.type + ':')) return rule.type;
    }
    return null;
  }

  let bump = null;
  for (const commit of context.commits || []) {
    const msg = commit.message || '';
    const isBreaking = msg.includes('BREAKING CHANGE');
    const type = commitType(msg);

    for (const rule of rules) {
      if (rule.breaking && isBreaking) {
        if (!bump || dominated[rule.release] > dominated[bump]) {
          bump = rule.release;
        }
        break;
      }
      if (rule.type && type === rule.type) {
        if (!bump || dominated[rule.release] > dominated[bump]) {
          bump = rule.release;
        }
        break;
      }
    }
  }

  return bump;
}

module.exports = { analyzeCommits };
