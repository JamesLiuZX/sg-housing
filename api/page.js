// /api/page, the app's page with a flat's link-preview tags. Vercel runs this file; the page is api/_lib/page.ts,
// bundled into build/server with the built index.html by scripts/build-server.mjs (npm run build).
import { handlePage } from '../build/server/page.mjs';
import html from '../build/server/index-html.mjs';

export default { fetch: (request) => handlePage(request, process.env, { html }) };
