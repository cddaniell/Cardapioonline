import sharp from 'sharp';
import { AppError } from '../errors';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Descobre o tipo real pelo conteúdo (assinatura do arquivo), sem confiar na extensão nem no navegador. */
export function sniffImageType(buf: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'png';
  if (buf.length >= 12 && String.fromCharCode(...buf.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...buf.subarray(8, 12)) === 'WEBP') return 'webp';
  return null;
}

export interface ProcessedImage { large: Buffer; small: Buffer; width: number; height: number }

/**
 * Valida e reprocessa a foto: tipo real JPG/PNG/WebP, até 8 MB e 40 megapixels.
 * Gira conforme a orientação da câmera, remove todos os metadados (EXIF, GPS) e gera
 * duas versões WebP. Produto: grande (até 1200 px) e pequena (400 px quadrada).
 * Logo: 512 e 192 px quadradas. Capa: 1600×600 e 800×300 (faixa larga).
 */
export type ImageKind = 'produto' | 'logo' | 'capa';
const SIZES: Record<ImageKind, { large: { width: number; height: number; fit: 'inside' | 'cover' }; small: { width: number; height: number } }> = {
  produto: { large: { width: 1200, height: 1200, fit: 'inside' }, small: { width: 400, height: 400 } },
  logo: { large: { width: 512, height: 512, fit: 'cover' }, small: { width: 192, height: 192 } },
  capa: { large: { width: 1600, height: 600, fit: 'cover' }, small: { width: 800, height: 300 } },
};

export async function processImage(input: Uint8Array, kind: ImageKind = 'produto'): Promise<ProcessedImage> {
  const size = SIZES[kind];
  if (input.byteLength === 0) throw new AppError('invalido', 'Escolha uma foto.');
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new AppError('invalido', 'A foto passa de 8 MB. Escolha uma menor.');
  const type = sniffImageType(input);
  if (!type) throw new AppError('invalido', 'Formato não aceito. Envie uma foto JPG, PNG ou WebP.');
  try {
    const base = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate();
    const meta = await sharp(input).metadata();
    if (meta.format !== type && !(type === 'jpeg' && meta.format === 'jpeg')) throw new Error('tipo divergente');
    const large = await base.clone().resize({ ...size.large, position: 'attention', withoutEnlargement: size.large.fit === 'inside' }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    const small = await base.clone().resize({ ...size.small, fit: 'cover', position: 'attention' }).webp({ quality: 75 }).toBuffer();
    return { large: large.data, small, width: large.info.width, height: large.info.height };
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError('invalido', 'Não conseguimos abrir esta foto. Tente outra.');
  }
}
