import { hasValidSession, verifySecret } from './auth.js';
import { HttpError, requireEnv } from './store.js';

export function sendJson(res, status, body, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  res.end(JSON.stringify(body));
}

export async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body || '{}');
      } catch {
        throw new HttpError(400, 'JSON inválido.');
      }
    }
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}

export function queryParams(req) {
  return new URL(req.url, 'http://localhost').searchParams;
}

// Envolve o handler: métodos permitidos + erros JSON consistentes { error }.
export function handler(methods, fn) {
  return async (req, res) => {
    try {
      if (!methods.includes(req.method)) {
        res.setHeader('Allow', methods.join(', '));
        return sendJson(res, 405, { error: 'Método não permitido.' });
      }
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
      console.error('Erro inesperado na API do Monetts:', err?.message || err);
      return sendJson(res, 500, { error: 'Erro interno.' });
    }
  };
}

export function requireSession(req) {
  requireEnv(['SESSION_SECRET']);
  if (!hasValidSession(req, process.env.SESSION_SECRET)) {
    throw new HttpError(401, 'Não autenticado.');
  }
}

export function requireAgentKey(req) {
  requireEnv(['AGENT_API_KEY_HASH']);
  const key = String(req.headers['x-api-key'] || '').trim();
  if (!verifySecret(key, process.env.AGENT_API_KEY_HASH)) {
    throw new HttpError(401, 'Chave de API inválida.');
  }
}
