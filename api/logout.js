import { clearSessionCookieHeader } from './_lib/auth.js';
import { handler, sendJson } from './_lib/http.js';

export default handler(['POST'], async (req, res) => {
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookieHeader() });
});
