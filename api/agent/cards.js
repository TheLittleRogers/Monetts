import { applyCreateCard, cardsSummary } from '../_lib/data.js';
import { handler, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST'], async (req, res) => {
  requireAgentKey(req);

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

  const { data } = await loadDoc();
  sendJson(res, 200, { cards: cardsSummary(data) });
});
