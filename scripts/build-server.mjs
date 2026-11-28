/**
 * The site's functions, built for Vercel. Runs after `vite build` (npm run build).
 *
 * Why a build step at all: Vercel's Node runtime (@vercel/node) compiles each
 * api/*.ts file on its own and traces its imports, but does not bundle them,
 * and Node then loads them as ES modules. The app's modules import each other
 * without file extensions and read import.meta.env, both of which only a
 * bundler resolves, so a function that imports the app's own code (its link
 * reader, its words, its block index decoder) would fail when first called.
 * So the functions' cores live in api/_lib/ (tested by vitest like the rest
 * of the app), this script bundles them with Vite into build/server/*.mjs, and
 * the files Vercel runs (api/gov.js, api/og.js, api/onemap.js, api/page.js and
 * middleware.js) are one-line shims over that bundle. Packages stay outside
 * the bundle, in node_modules, where Vercel's file tracing finds them:
 * @vercel/og must, as it reads its own wasm and font files beside itself.
 * Vercel runs the framework build (this) before it builds the functions.
 *
 * It also:
 * - puts the built page (dist/index.html) into the bundle, for /api/page to
 *   write a flat's link-preview tags into;
 * - writes the site's production address in front of the default preview
 *   picture's address in dist/index.html, when Vercel says what it is
 *   (VERCEL_PROJECT_PRODUCTION_URL, set at build time on every Vercel
 *   deployment). Elsewhere the address stays relative.
 *
 * Usage: node scripts/build-server.mjs   (after vite build; writes build/server/)
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'build', 'server');

/** The functions' cores, by the name each shim imports. */
const ENTRIES = {
  gov: 'api/_lib/gov.ts',
  og: 'api/_lib/og.ts',
  onemap: 'api/_lib/onemap.ts',
  page: 'api/_lib/page.ts',
  route: 'api/_lib/route.ts'
};

/** "blk-sg.vercel.app" or "https://blk.sg/" to "https://blk-sg.vercel.app"; null for anything that is not a plain host. */
export function siteOrigin(value) {
  const host = String(value ?? '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) ? `https://${host.toLowerCase()}` : null;
}

/** `html` with the og:image and twitter:image addresses made absolute on `origin`, when they are relative. */
export function absoluteImages(html, origin) {
  if (!origin) return html;
  return html.replace(/(<meta\s+(?:property="og:image"|name="twitter:image")\s+content=")([^"]*)(")/g, (all, before, value, after) =>
    /^https?:\/\//i.test(value) ? all : `${before}${new URL(value.replace(/^\.\//, '/'), `${origin}/`).href}${after}`
  );
}

async function main() {
  const indexPath = join(root, 'dist', 'index.html');
  let html;
  try {
    html = await readFile(indexPath, 'utf8');
  } catch {
    throw new Error('dist/index.html is missing: run vite build first (npm run build does both).');
  }
  const origin = siteOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  const page = absoluteImages(html, origin);
  if (page !== html) await writeFile(indexPath, page);

  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    build: {
      ssr: true,
      outDir: out,
      emptyOutDir: true,
      target: 'node22',
      minify: false,
      copyPublicDir: false,
      reportCompressedSize: false,
      rollupOptions: {
        input: Object.fromEntries(Object.entries(ENTRIES).map(([name, file]) => [name, join(root, file)])),
        output: { format: 'es', entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' }
      }
    }
  });

  await mkdir(out, { recursive: true });
  await writeFile(join(out, 'index-html.mjs'), `// The built page, for /api/page. Written by scripts/build-server.mjs.\nexport default ${JSON.stringify(page)};\n`);
  console.log(`build/server: ${Object.keys(ENTRIES).join(', ')}, index-html${origin ? `; preview picture at ${origin}/preview.jpg` : ''}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
