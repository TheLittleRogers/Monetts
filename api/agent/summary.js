import { summarize } from '../_lib/data.js';
import { handler, queryParams, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc } from '../_lib/store.js';

export default handler(['GET'], async (req, res) => {
  requireAgentKey(req);
  const month = queryParams(req).get('month') || undefined;
  if (month && !/^\d{4}-\d{2}$/.test(month)) {
    throw new HttpError(400, 'Parâmetro month deve estar no formato YYYY-MM.');
  }
  const { data } = await loadDoc();
  sendJson(res, 200, summarize(data, month));
});
