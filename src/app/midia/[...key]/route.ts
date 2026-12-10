import { withPlatform } from '@/server/db';

/** Serve fotos guardadas no banco (driver 'db'). Chave aleatória; só leitura de bytes da imagem. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join('/');
  if (!/^t\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[gp]\.webp$/.test(key)) return new Response('Não encontrado', { status: 404 });
  const [row] = await withPlatform(tx => tx`SELECT data FROM media_blobs WHERE key = ${key}`);
  if (!row) return new Response('Não encontrado', { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}
