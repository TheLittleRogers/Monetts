import {
  applyCreateCard,
  applyDeleteCard,
  applyPatchCard,
  cardsSummary,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, { cards: cardsSummary(data) });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    const result = applyCreateCard(data, body);
    if (result.error) throw new HttpError(400, result.error);
    if (!result.duplicate) await saveDoc(result.doc);
    return sendJson(res, result.duplicate ? 200 : 201, {
      card: result.card,
      duplicate: result.duplicate,
    });
  }

  const id = queryParams(req).get('id');
  if (!id) throw new HttpError(400, 'Informe o id do cartão (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchCard(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { card: result.card });
  }

  // DELETE (compras e pagamentos ficam no histórico, igual ao app)
  const result = applyDeleteCard(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed });
});
