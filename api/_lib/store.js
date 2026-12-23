import { emptyDoc, normalizeDoc } from './data.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireEnv(names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) {
    throw new HttpError(503, `Servidor não configurado: faltam variáveis de ambiente (${missing.join(', ')}).`);
  }
}

function supabaseConfig() {
  requireEnv(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
  return {
    url: process.env.SUPABASE_URL.replace(/\/$/, ''),
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
}

async function supabaseFetch(path, options = {}) {
  const { url, key } = supabaseConfig();
  let response;
  try {
    response = await fetch(`${url}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: key,
        // Chaves novas do Supabase (sb_secret_...) vão só no header apikey.
        // Mandá-las como Bearer faz o PostgREST tratar a chamada como anon
        // e o RLS bloqueia leitura/escrita. Só JWT (service_role legado)
        // vai também como Authorization.
        ...(key.split('.').length === 3 ? { Authorization: `Bearer ${key}` } : {}),
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new HttpError(502, 'Não foi possível falar com o banco de dados.');
  }
  if (!response.ok) {
    // Só o código/mensagem do PostgREST (sem headers nem chaves) pra diagnóstico.
    const detail = await response.json().catch(() => null);
    const code = detail?.code ? ` ${detail.code}` : '';
    const message = detail?.message ? `: ${String(detail.message).slice(0, 160)}` : '';
    throw new HttpError(502, `Banco de dados respondeu com erro (${response.status}${code})${message}`);
  }
  return response;
}

// Lê o documento único (linha id=1). Se a linha ainda não existir, devolve o vazio.
export async function loadDoc() {
  const response = await supabaseFetch('monetts_store?id=eq.1&select=data,updated_at');
  const rows = await response.json().catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) {
    return { data: emptyDoc(), updated_at: null };
  }
  return { data: normalizeDoc(rows[0].data), updated_at: rows[0].updated_at || null };
}

// Grava o documento único via upsert na linha id=1.
export async function saveDoc(doc) {
  const response = await supabaseFetch('monetts_store', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([{ id: 1, data: normalizeDoc(doc), updated_at: new Date().toISOString() }]),
  });
  const rows = await response.json().catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  return { data: normalizeDoc(row?.data ?? doc), updated_at: row?.updated_at || null };
}
