// /api/gov, the cached gateway to data.gov.sg. Vercel runs this file; the gateway is api/_lib/gov.ts,
// bundled into build/server by scripts/build-server.mjs (npm run build). See that script for why.
import { handleGov } from '../build/server/gov.mjs';

export default { fetch: (request) => handleGov(request, process.env) };
