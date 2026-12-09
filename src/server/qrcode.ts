import 'server-only';
import QRCode from 'qrcode';

/** QR Code em SVG gerado no servidor (sem serviço externo). */
export function qrSvg(text: string) {
  return QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1c1917', light: '#ffffff' } });
}
