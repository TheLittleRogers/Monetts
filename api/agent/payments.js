import { applyCreatePayment, listPayments } from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST'], async (req, res) => {
  requireAgentKey(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, {
      payments: listPayments(data, { cardId: queryParams(req).get('cardId') || undefined }),
    });
  }

  const body = await readBody(req);
  const { data } = await loadDoc();
  const result = applyCreatePayment(data, body);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 201, { payment: result.payment, dueAfter: result.dueAfter });
});
