import {
  applyCreateAccount,
  applyDeleteAccount,
  applyPatchAccount,
  listAccounts,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, { accounts: listAccounts(data) });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    const result = applyCreateAccount(data, body);
    if (result.error) throw new HttpError(400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 201, { account: result.account, accounts: listAccounts(result.doc) });
  }

  const id = queryParams(req).get('id');
  if (!id) throw new HttpError(400, 'Informe o id da conta (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchAccount(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { account: result.account, accounts: listAccounts(result.doc) });
  }

  const result = applyDeleteAccount(data, id, queryParams(req).get('targetId') || undefined);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed, movedTo: result.movedTo, accounts: listAccounts(result.doc) });
});
