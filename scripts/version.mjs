#!/usr/bin/env node
/**
 * Semantic version of the app, derived from git tags (vMAJOR.MINOR.PATCH) and the commit messages since the last
 * tag. Run by the deploy workflow on every push to main; the commit that is deployed is then tagged.
 *
 * Bump rules (any commit since the last tag decides; the biggest wins):
 * - major: `BREAKING CHANGE` in the message, a `type!:` subject (e.g. `feat!: …`), or `[major]`
 * - minor: a new feature – subject starts with `feat`, `STORY-`, `EPIC-` or `EN-`, or contains `[minor]`
 * - patch: anything else (fixes, docs, chores, merge commits)
 * No commits since the last tag → no new version. No tag yet → the version in package.json is the first release.
 *
 * CLI: `node scripts/version.mjs` prints JSON { version, previous, bump, release } for HEAD.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** @param {string} v */
export function parseVersion(v) {
  const m = SEMVER.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * Bump level of one commit message (subject + body).
 * @param {string} message
 * @returns {'major' | 'minor' | 'patch'}
 */
export function bumpOf(message) {
  const subject = message.split('\n')[0].trim();
  if (/BREAKING[ -]CHANGE/.test(message) || /^\w+(\([^)]*\))?!:/.test(subject) || /\[major\]/i.test(message))
    return 'major';
  if (/^(feat\b|STORY-|EPIC-|EN-)/i.test(subject) || /\[minor\]/i.test(message)) return 'minor';
  return 'patch';
}

const ORDER = { patch: 0, minor: 1, major: 2 };

/**
 * Next version after `previous` (a tag, or null for the first release) for the commit messages since it.
 * @param {string | null} previous
 * @param {string[]} messages
 * @param {string} initial version for the first release (package.json)
 * @returns {{ version: string, previous: string | null, bump: 'major' | 'minor' | 'patch' | null, release: boolean }}
 */
export function nextVersion(previous, messages, initial) {
  const prev = previous ? parseVersion(previous) : null;
  if (!prev) {
    const v = parseVersion(initial) ?? [0, 1, 0];
    return { version: v.join('.'), previous: null, bump: null, release: true };
  }
  if (!messages.length) return { version: prev.join('.'), previous: prev.join('.'), bump: null, release: false };
  const bump = messages.map(bumpOf).reduce((a, b) => (ORDER[b] > ORDER[a] ? b : a), 'patch');
  const [M, m, p] = prev;
  const v = bump === 'major' ? [M + 1, 0, 0] : bump === 'minor' ? [M, m + 1, 0] : [M, m, p + 1];
  return { version: v.join('.'), previous: prev.join('.'), bump, release: true };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** Short hash of HEAD, or '' outside a git checkout. */
export function shortCommit() {
  try {
    return git('rev-parse', '--short', 'HEAD');
  } catch {
    return '';
  }
}

/** Latest vX.Y.Z tag reachable from HEAD, or null. */
export function lastTag() {
  try {
    return git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*.[0-9]*.[0-9]*');
  } catch {
    return null;
  }
}

/** Version of HEAD from git (for the CLI and local builds). */
export function versionFromGit(cwd = process.cwd()) {
  const pkg = JSON.parse(readFileSync(`${cwd}/package.json`, 'utf8'));
  const tag = lastTag();
  const range = tag ? `${tag}..HEAD` : 'HEAD';
  const log = git('log', '--format=%B%x1e', range);
  const messages = tag
    ? log
        .split('\x1e')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  return nextVersion(tag, messages, pkg.version);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(`${JSON.stringify(versionFromGit())}\n`);
}
