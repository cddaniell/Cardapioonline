import { createHash, randomBytes } from 'node:crypto';

/** Token aleatório de 256 bits; só o hash SHA-256 é guardado no banco. */
export function newToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}
export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
