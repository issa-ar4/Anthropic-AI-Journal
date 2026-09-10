/**
 * Vercel serverless entry point for the Express API.
 *
 * The filename is a catch-all, so every request to /api/* arrives here with its
 * original URL intact — which is what lets Express's own router match
 * /api/auth/login, /api/entries, /api/canvas/... unchanged. A plain api/index.ts
 * plus a rewrite would collapse all of those to /api and break routing.
 *
 * This imports the *compiled* backend (backend/dist), which `vercel-build`
 * produces before functions are bundled, so the specifier always resolves to a
 * real file on disk.
 */
export { default } from '../backend/dist/index.js';
