import { matchesPathFilter } from '../src/pathFilter';

describe('matchesPathFilter', () => {
  const globs = [
    'flow-executor/**',
    'flow-config/**',
    'build-logic/**',
    'helm/flow-executor/**',
    'shared-resources/**',
    '!**/*.md',
    '!**/compass.{yaml,yml}',
    '!**/pipeline-config.yml',
    'flow-executor/pipeline-config.yml',
    'flow-executor/src/main/resources/**.md',
    '!flow-executor/generated/**',
  ];

  it.each([
    ['flow-executor/src/main/kotlin/Foo.kt', true],
    ['flow-executor/README.md', false],
    ['flow-executor/pipeline-config.yml', true],
    ['flow-config/pipeline-config.yml', false],
    ['flow-executor/generated/Bar.kt', false],
    ['flow-executor/src/main/resources/doc.md', true],
    ['other-project/src/Baz.kt', false],
    ['helm/flow-executor/Chart.yaml', true],
    ['helm/flow-executor/compass.yaml', false],
  ])('matches %s -> %s', (filePath, expected) => {
    expect(matchesPathFilter(filePath, globs)).toEqual(expected);
  });

  it('returns false for an empty pattern list', () => {
    expect(matchesPathFilter('anything.ts', [])).toEqual(false);
  });

  it('lets a later positive pattern re-include a file excluded earlier', () => {
    const patterns = ['**/*', '!**/*.md', 'README.md'];
    expect(matchesPathFilter('README.md', patterns)).toEqual(true);
    expect(matchesPathFilter('other.md', patterns)).toEqual(false);
  });
});
