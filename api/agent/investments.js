import {
  applyCreateInvestment,
  applyDeleteInvestment,
  applyInvestmentOperation,
  applyPatchInvestment,
  buildWealth,
  listInvestments,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, { investments: listInvestments(data), wealth: buildWealth(data) });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    // POST { action: 'operate', investmentId, type: 'buy'|'sell', quantity, price, date? }
    // compra/vende; sem action, cadastra um ativo novo (com compra inicial opcional).
    if (body?.action === 'operate') {
      const result = applyInvestmentOperation(data, body);
      if (result.error) throw new HttpError(result.status || 400, result.error);
      await saveDoc(result.doc);
      return sendJson(res, 201, { movement: result.movement, investments: listInvestments(result.doc), wealth: buildWealth(result.doc) });
    }
    const result = applyCreateInvestment(data, body);
    if (result.error) throw new HttpError(400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 201, { investment: result.investment, investments: listInvestments(result.doc), wealth: buildWealth(result.doc) });
  }

  const id = queryParams(req).get('id');
  if (!id) throw new HttpError(400, 'Informe o id do investimento (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchInvestment(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { investment: result.investment, investments: listInvestments(result.doc), wealth: buildWealth(result.doc) });
  }

  const result = applyDeleteInvestment(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed, investments: listInvestments(result.doc), wealth: buildWealth(result.doc) });
});
