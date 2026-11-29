export type Bump = 'major' | 'minor' | 'patch';
export interface NextVersion {
  version: string;
  previous: string | null;
  bump: Bump | null;
  release: boolean;
}
export function parseVersion(v: string): [number, number, number] | null;
export function bumpOf(message: string): Bump;
export function nextVersion(previous: string | null, messages: string[], initial: string): NextVersion;
export function lastTag(): string | null;
export function versionFromGit(cwd?: string): NextVersion;
export function shortCommit(): string;
