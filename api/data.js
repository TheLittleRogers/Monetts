import { normalizeDoc, publicDoc, validateDoc } from './_lib/data.js';
import { handler, readBody, requireSession, sendJson } from './_lib/http.js';
import { HttpError, loadDoc, saveDoc } from './_lib/store.js';

export default handler(['GET', 'PUT'], async (req, res) => {
  requireSession(req);

  if (req.method === 'GET') {
    const { data, updated_at } = await loadDoc();
    return sendJson(res, 200, { data: publicDoc(data), updated_at });
  }

  const body = await readBody(req);
  const doc = body?.data ?? body;
  const error = validateDoc(doc);
  if (error) throw new HttpError(400, error);

  // Preserva as chaves de idempotência do agente, que o front não conhece.
  const { data: current } = await loadDoc();
  const next = normalizeDoc(doc);
  if (current._agentKeys) next._agentKeys = current._agentKeys;

  const saved = await saveDoc(next);
  return sendJson(res, 200, { data: publicDoc(saved.data), updated_at: saved.updated_at });
});
