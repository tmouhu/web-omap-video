import { describe, expect, it } from 'vitest';
import { bumpOf, nextVersion, parseVersion } from '../scripts/version.mjs';

describe('semantic version from commits', () => {
  it('classifies commit messages', () => {
    expect(bumpOf('STORY-43: responsive arrow heading')).toBe('minor');
    expect(bumpOf('feat(export): clips')).toBe('minor');
    expect(bumpOf('EPIC-6: projects')).toBe('minor');
    expect(bumpOf('Transition clips: fix timing')).toBe('patch');
    expect(bumpOf('fix: typo')).toBe('patch');
    expect(bumpOf('Merge pull request #3 from x/y')).toBe('patch');
    expect(bumpOf('feat!: new project format')).toBe('major');
    expect(bumpOf('Refactor\n\nBREAKING CHANGE: old projects no longer open')).toBe('major');
    expect(bumpOf('Something big [major]')).toBe('major');
    expect(bumpOf('Small but new [minor]')).toBe('minor');
  });

  it('bumps the last tag by the biggest change since it', () => {
    expect(nextVersion('v1.2.3', ['fix a', 'docs'], '0.1.0')).toEqual({
      version: '1.2.4',
      previous: '1.2.3',
      bump: 'patch',
      release: true,
    });
    expect(nextVersion('v1.2.3', ['fix a', 'STORY-50: x'], '0.1.0').version).toBe('1.3.0');
    expect(nextVersion('v1.2.3', ['STORY-50: x', 'feat!: y'], '0.1.0').version).toBe('2.0.0');
  });

  it('no commits → no release; no tag → package.json version is the first release', () => {
    expect(nextVersion('v1.2.3', [], '0.1.0')).toEqual({
      version: '1.2.3',
      previous: '1.2.3',
      bump: null,
      release: false,
    });
    expect(nextVersion(null, [], '0.1.0')).toEqual({ version: '0.1.0', previous: null, bump: null, release: true });
    expect(parseVersion('v10.0.7')).toEqual([10, 0, 7]);
    expect(parseVersion('nope')).toBeNull();
  });
});
