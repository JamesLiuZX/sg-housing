// /api/og, a flat's link-preview card. Vercel runs this file; the card is api/_lib/og.ts and card.ts,
// bundled into build/server by scripts/build-server.mjs (npm run build). See that script for why.
import { handleOg } from '../build/server/og.mjs';

export default { fetch: (request) => handleOg(request, process.env) };
