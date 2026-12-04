import crypto from 'node:crypto';
import { config } from '../config.js';

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function b64urlJson(obj) {
  return b64url(JSON.stringify(obj));
}

function sign(dataB64) {
  return crypto.createHmac('sha256', config.tokenSecret).update(dataB64).digest('base64url');
}

/** 签发极简 HMAC token：base64url(payload).base64url(hmac) */
export function signToken(user) {
  const exp = Date.now() + config.tokenTtlHours * 3600_000;
  const payload = { sub: user.id, role: user.role, name: user.name, exp };
  const body = b64urlJson(payload);
  return { token: `${body}.${sign(body)}`, expiresAt: exp };
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, signature] = token.split('.');
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
