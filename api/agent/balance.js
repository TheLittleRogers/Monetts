import { applySetBalance } from '../_lib/data.js';
import { handler, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

// Define o saldo inicial da conta. O saldo exibido no app é esse valor
// somado às receitas e descontado de despesas e pagamentos de fatura.
export default handler(['PUT', 'POST'], async (req, res) => {
  requireAgentKey(req);
  const body = await readBody(req);
  const { data } = await loadDoc();
  const result = applySetBalance(data, body);
  if (result.error) throw new HttpError(400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { balance: result.balance });
});
