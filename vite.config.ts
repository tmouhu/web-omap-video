import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { shortCommit, versionFromGit } from './scripts/version.mjs';

/**
 * App version shown in the UI. The deploy workflow computes the release version (scripts/version.mjs) and passes it
 * as APP_VERSION; local builds show the version the next release would get, marked `-dev`.
 */
function appVersion(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  try {
    const v = versionFromGit();
    return v.release ? `${v.version}-dev` : v.version;
  } catch {
    return '0.0.0-dev';
  }
}

export default defineConfig({
  // Public path of the built app. GitHub Pages serves a project site under /<repo>/; the deploy workflow sets
  // BASE_PATH from actions/configure-pages (empty for a custom domain or a <user>.github.io repository).
  base: process.env.BASE_PATH ? `${process.env.BASE_PATH.replace(/\/+$/, '')}/` : '/',
  plugins: [svelte()],
  server: { port: 5173 },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __APP_COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? '').slice(0, 7) || shortCommit()),
  },
});
