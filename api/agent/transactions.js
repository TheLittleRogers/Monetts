import {
  applyCreateTransaction,
  applyDeleteTransaction,
  applyPatchTransaction,
  isValidDateString,
  listTransactions,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);
  const params = queryParams(req);

  if (req.method === 'GET') {
    const from = params.get('from') || undefined;
    const to = params.get('to') || undefined;
    if ((from && !isValidDateString(from)) || (to && !isValidDateString(to))) {
      throw new HttpError(400, 'Parâmetros from/to devem estar no formato YYYY-MM-DD.');
    }
    const { data } = await loadDoc();
    const transactions = listTransactions(data, {
      from,
      to,
      category: params.get('category') || undefined,
      type: params.get('type') || undefined,
    });
    return sendJson(res, 200, { transactions });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    const result = applyCreateTransaction(data, body, {
      idempotencyKey: req.headers['idempotency-key'] || undefined,
    });
    if (result.error) throw new HttpError(400, result.error);
    if (!result.duplicate) await saveDoc(result.doc);
    return sendJson(res, result.duplicate ? 200 : 201, {
      transactions: result.created,
      duplicate: result.duplicate,
    });
  }

  const id = params.get('id');
  if (!id) throw new HttpError(400, 'Informe o id da movimentação (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchTransaction(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { transaction: result.updated });
  }

  // DELETE
  const result = applyDeleteTransaction(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed });
});
