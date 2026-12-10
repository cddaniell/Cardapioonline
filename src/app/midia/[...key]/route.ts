import { withPlatform } from '@/server/db';

/**
 * Serve fotos guardadas no banco (driver 'db'). Endereço público: /midia/<id da foto>-g.webp (ou -p).
 * Só leitura dos bytes da imagem; o id é aleatório e o endereço não revela a loja.
 */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const parts = (await params).key;
  const m = parts.length === 1 ? parts[0].match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-([gp])\.webp$/) : null;
  if (!m) return new Response('Não encontrado', { status: 404 });
  const [id, size] = [m[1], m[2]];
  const [row] = await withPlatform(tx => tx`
    SELECT b.data FROM media_files f JOIN media_blobs b ON b.key = CASE WHEN ${size} = 'g' THEN f.key_large ELSE f.key_small END
    WHERE f.id = ${id} AND f.storage = 'db'`);
  if (!row) return new Response('Não encontrado', { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}
