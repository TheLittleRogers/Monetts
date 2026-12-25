import {
  applyCreateGoal,
  applyDeleteGoal,
  applyGoalMovement,
  applyPatchGoal,
  listGoals,
} from '../_lib/data.js';
import { handler, queryParams, readBody, requireAgentKey, sendJson } from '../_lib/http.js';
import { HttpError, loadDoc, saveDoc } from '../_lib/store.js';

export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  requireAgentKey(req);

  if (req.method === 'GET') {
    const { data } = await loadDoc();
    return sendJson(res, 200, { goals: listGoals(data) });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { data } = await loadDoc();
    // POST { action: 'move', goalId, amount, date?, note? } guarda (amount > 0)
    // ou resgata (amount < 0); sem action, cria uma meta nova.
    if (body?.action === 'move') {
      const result = applyGoalMovement(data, body);
      if (result.error) throw new HttpError(result.status || 400, result.error);
      await saveDoc(result.doc);
      return sendJson(res, 201, { movement: result.movement, goals: listGoals(result.doc) });
    }
    const result = applyCreateGoal(data, body);
    if (result.error) throw new HttpError(400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 201, { goal: result.goal, goals: listGoals(result.doc) });
  }

  const id = queryParams(req).get('id');
  if (!id) throw new HttpError(400, 'Informe o id da meta (?id=...).');
  const { data } = await loadDoc();

  if (req.method === 'PATCH') {
    const body = await readBody(req);
    const result = applyPatchGoal(data, id, body);
    if (result.error) throw new HttpError(result.status || 400, result.error);
    await saveDoc(result.doc);
    return sendJson(res, 200, { goal: result.goal, goals: listGoals(result.doc) });
  }

  const result = applyDeleteGoal(data, id);
  if (result.error) throw new HttpError(result.status || 400, result.error);
  await saveDoc(result.doc);
  return sendJson(res, 200, { removed: result.removed, goals: listGoals(result.doc) });
});
