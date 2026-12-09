import type { Tx } from './db';
import { AppError } from './errors';

/** Janela fixa guardada no PostgreSQL: funciona com várias instâncias sem Redis. */
export async function rateLimit(tx: Tx, bucket: string, limit: number, windowSeconds: number) {
  const [row] = await tx`
    INSERT INTO rate_limits(bucket, window_start, hits)
    VALUES (${bucket}, to_timestamp(floor(extract(epoch FROM now()) / ${windowSeconds}) * ${windowSeconds}), 1)
    ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_limits.hits + 1
    RETURNING hits`;
  if (Math.random() < 0.01) await tx`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`;
  if (row.hits > limit) throw new AppError('limite', 'Muitas tentativas. Aguarde alguns minutos e tente de novo.');
}
