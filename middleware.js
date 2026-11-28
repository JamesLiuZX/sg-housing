// Vercel's Routing Middleware: a link to a flat (/?postal=...) is answered by /api/page, which writes that flat's
// link-preview tags into the page; everything else passes untouched. The rule is api/_lib/route.ts, bundled into
// build/server by scripts/build-server.mjs (npm run build). `config` stays written out here: Vercel reads it from
// this file without running it. Node.js, not the deprecated edge runtime, which is still the default for this file.
import { next, rewrite } from '@vercel/functions/middleware';
import { previewTarget } from './build/server/route.mjs';

export const config = { runtime: 'nodejs', matcher: ['/', '/index.html'] };

export default function middleware(request) {
  const target = previewTarget(request);
  return target ? rewrite(target) : next();
}
