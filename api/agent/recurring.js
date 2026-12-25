import {
  applyCreateRecurringBill,
  applyDeleteRecurringBill,
  applyPatchRecurringBill,
  applyPayRecurringBill,
  listCommitments,
  listDebts,
  listUpcomingBills,
  normalizeDoc,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, {
      recurringBills: normalizeDoc(data).recurringBills,
      upcomingBills: listUpcomingBills(data),
      commitments: listCommitments(data),
      debts: listDebts(data),
    });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    // POST { action: 'pay', id, month?, amount?, date? } marca como paga;
    // sem action, cria uma conta fixa nova.
    if (body?.action === 'pay') {
      const result = applyPayRecurringBill(data, body);
      if (result.error) throw new HttpError(result.status || 400, result.error);
      if (!result.duplicate) await saveDoc(result.doc);
      return sendJson(res, result.duplicate ? 200 : 201, {
        transaction: result.transaction,
        duplicate: result.duplicate,
        upcomingBills: listUpcomingBills(result.doc),
      });
    }
    const result = applyCreateRecurringBill(data, body);
    if (result.error) throw new HttpError(400, result.error);
    if (!result.duplicate) await saveDoc(result.doc);
    return sendJson(res, result.duplicate ? 200 : 201, {
      bill: result.bill,
      duplicate: result.duplicate,
      upcomingBills: listUpcomingBills(result.doc),
    });
  }

  const id = queryParams(req).get('id');
  if (!id) throw new HttpError(400, 'Informe o id da conta fixa (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchRecurringBill(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { bill: result.bill });
  }

  const result = applyDeleteRecurringBill(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed });
});
