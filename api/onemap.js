// /api/onemap, OneMap's search with the deployment's own account, when it has one. Vercel runs this file; the
// search is api/_lib/onemap.ts, bundled into build/server by scripts/build-server.mjs (npm run build).
import { handleOneMap } from '../build/server/onemap.mjs';

export default { fetch: (request) => handleOneMap(request, process.env) };
