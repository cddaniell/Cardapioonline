import 'server-only';
import { randomUUID } from 'node:crypto';
import { AwsClient } from 'aws4fetch';
import type { Tx } from '../db';
import { processImage } from './image';

/**
 * Onde as fotos ficam guardadas.
 * - 's3' (Cloudflare R2 ou outro compatível com S3): quando S3_ENDPOINT, S3_BUCKET,
 *   S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY e S3_PUBLIC_URL estão definidas.
 * - 'db' (padrão): no próprio PostgreSQL, servido por /midia/... Funciona sem conta extra;
 *   indicado só até ligar o R2 (ver docs/PRODUCAO.md).
 * As chaves ficam em pasta por tenant: t/<tenant_id>/<id>-g.webp e -p.webp.
 */
export function storageDriver(env = process.env): 'db' | 's3' {
  return env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY && env.S3_PUBLIC_URL ? 's3' : 'db';
}

function s3() {
  return new AwsClient({ accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!, service: 's3', region: 'auto' });
}
const s3Url = (key: string) => `${process.env.S3_ENDPOINT!.replace(/\/$/, '')}/${process.env.S3_BUCKET}/${key}`;

async function putObject(key: string, body: Buffer) {
  const res = await s3().fetch(s3Url(key), { method: 'PUT', body: new Uint8Array(body), headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' } });
  if (!res.ok) throw new Error(`Falha ao guardar a foto (HTTP ${res.status}).`);
}

export interface MediaRef { storage: string; key_large: string; key_small: string }

/** URL pública de uma foto. As chaves são aleatórias (não dá para adivinhar fotos de outra loja). */
export function mediaUrl(m: MediaRef | null | undefined, size: 'large' | 'small' = 'small'): string | null {
  if (!m) return null;
  const key = size === 'large' ? m.key_large : m.key_small;
  return m.storage === 's3' ? `${process.env.S3_PUBLIC_URL!.replace(/\/$/, '')}/${key}` : `/midia/${key}`;
}

/** Processa e guarda a foto. Roda dentro de withTenant: o RLS garante o tenant. */
export async function saveImage(tx: Tx, a: { tenantId: string; storeId: string; userId: string }, file: Uint8Array): Promise<string> {
  const img = await processImage(file);
  const id = randomUUID();
  const driver = storageDriver();
  const keyLarge = `t/${a.tenantId}/${id}-g.webp`, keySmall = `t/${a.tenantId}/${id}-p.webp`;
  if (driver === 's3') {
    await putObject(keyLarge, img.large);
    await putObject(keySmall, img.small);
  } else {
    await tx`INSERT INTO media_blobs (key, tenant_id, store_id, content_type, data) VALUES
      (${keyLarge}, ${a.tenantId}, ${a.storeId}, 'image/webp', ${img.large}),
      (${keySmall}, ${a.tenantId}, ${a.storeId}, 'image/webp', ${img.small})`;
  }
  await tx`INSERT INTO media_files (id, tenant_id, store_id, storage, key_large, key_small, width, height, bytes, created_by)
    VALUES (${id}, ${a.tenantId}, ${a.storeId}, ${driver}, ${keyLarge}, ${keySmall}, ${img.width}, ${img.height}, ${img.large.length + img.small.length}, ${a.userId})`;
  return id;
}
