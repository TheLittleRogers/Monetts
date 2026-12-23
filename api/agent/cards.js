import { cardsSummary } from '../_lib/data.js';
import { handler, requireAgentKey, sendJson } from '../_lib/http.js';
import { loadDoc } from '../_lib/store.js';

export default handler(['GET'], async (req, res) => {
  requireAgentKey(req);
  const { data } = await loadDoc();
  sendJson(res, 200, { cards: cardsSummary(data) });
});
