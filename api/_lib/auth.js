import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'monetts_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias

export function sha256Hex(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex');
}

// Compara sha256(valor) com o hash esperado (hex) em tempo constante.
export function verifySecret(value, expectedHashHex) {
  if (!value || !expectedHashHex) return false;
  const actual = Buffer.from(sha256Hex(value), 'hex');
  let expected;
  try {
    expected = Buffer.from(String(expectedHashHex).trim().toLowerCase(), 'hex');
  } catch {
    return false;
  }
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(actual, expected);
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(payloadB64, secret) {
  return createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken(secret, nowSeconds = Math.floor(Date.now() / 1000), ttlSeconds = SESSION_TTL_SECONDS) {
  const payload = b64url(JSON.stringify({ exp: nowSeconds + ttlSeconds }));
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!token || !secret) return false;
  const [payload, signature] = String(token).split('.');
  if (!payload || !signature) return false;
  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof data.exp === 'number' && data.exp > nowSeconds;
  } catch {
    return false;
  }
}

export function parseCookies(req) {
  const header = req?.headers?.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return cookies;
}

export function sessionCookieHeader(token) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookieHeader() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function hasValidSession(req, secret) {
  return verifySessionToken(parseCookies(req)[SESSION_COOKIE], secret);
}
