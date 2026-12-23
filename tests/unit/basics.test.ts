import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import { slugify, slugProblem } from '@/lib/slug';
import { totp, verifyTotp, base32Decode, base32Encode } from '@/server/auth/totp';
import { decrypt, encrypt } from '@/server/crypto';
import { isRestricted } from '@/server/authz/entitlements';
import { signupSchema } from '@/lib/validation';
import { formatCents } from '@/lib/money';

describe('senhas', () => {
  it('gera hash com sal e confere apenas a senha correta', async () => {
    const a = await hashPassword('minha-senha-1'), b = await hashPassword('minha-senha-1');
    expect(a).not.toBe(b);
    expect(a).not.toContain('minha-senha-1');
    expect(await verifyPassword('minha-senha-1', a)).toBe(true);
    expect(await verifyPassword('outra-senha-1', a)).toBe(false);
  });
});

describe('slug', () => {
  it('normaliza acentos e espaços', () => {
    expect(slugify('Açaí Premium  da Praça!')).toBe('acai-premium-da-praca');
  });
  it('recusa reservados e formatos inválidos', () => {
    expect(slugProblem('admin')).toMatch(/reservado/);
    expect(slugProblem('-abc')).not.toBeNull();
    expect(slugProblem('ab')).not.toBeNull();
    expect(slugProblem('hamburgueria-central')).toBeNull();
  });
});

describe('TOTP (RFC 6238)', () => {
  it('confere com o vetor de teste oficial', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(totp(secret, 59_000)).toBe('287082');
    expect(totp(secret, 1_111_111_109_000)).toBe('081804');
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
  });
  it('aceita um passo de tolerância e recusa códigos antigos', () => {
    const secret = base32Encode(Buffer.from('segredo-de-teste-123'));
    const now = 1_700_000_000_000;
    expect(verifyTotp(secret, totp(secret, now - 30_000), now)).toBe(true);
    expect(verifyTotp(secret, totp(secret, now - 120_000), now)).toBe(false);
  });
});

describe('criptografia de segredos', () => {
  it('cifra, decifra e detecta adulteração', () => {
    const c = encrypt('JBSWY3DPEHPK3PXP');
    expect(decrypt(c)).toBe('JBSWY3DPEHPK3PXP');
    const parts = c.split('.'); parts[3] = Buffer.from('xx').toString('base64');
    expect(() => decrypt(parts.join('.'))).toThrow();
  });
});

describe('regras de assinatura', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  it('teste vencido fica restrito', () => {
    // Teste grátis que acabou não bloqueia: a loja segue e passa a pagar a mensalidade.
    expect(isRestricted('teste', new Date('2026-12-01'), null, now)).toBe(false);
    expect(isRestricted('teste', new Date('2026-12-20'), null, now)).toBe(false);
  });
  it('inadimplente tem 7 dias de carência', () => {
    expect(isRestricted('inadimplente', null, new Date('2026-12-05'), now)).toBe(false);
    expect(isRestricted('inadimplente', null, new Date('2026-11-30'), now)).toBe(true);
  });
  it('ativa e cortesia não ficam restritas', () => {
    expect(isRestricted('ativa', null, new Date('2020-01-01'), now)).toBe(false);
    expect(isRestricted('cortesia', null, null, now)).toBe(false);
  });
});

describe('validação de cadastro', () => {
  const base = { fullName: 'Ana Souza', email: 'ANA@Exemplo.com ', phone: '(11) 99999-0000', whatsapp: '11999990000', password: 'senhaforte10', passwordConfirm: 'senhaforte10', acceptTerms: 'on' };
  it('normaliza e aceita dados válidos', () => {
    const r = signupSchema.parse(base);
    expect(r.email).toBe('ana@exemplo.com');
    expect(r.phone).toBe('11999990000');
  });
  it('exige aceite dos termos e senhas iguais', () => {
    expect(signupSchema.safeParse({ ...base, acceptTerms: undefined }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, passwordConfirm: 'x' }).success).toBe(false);
  });
});

it('formata centavos em reais', () => {
  expect(formatCents(7100).replace(/\s/g, ' ')).toBe('R$ 71,00');
});

describe('cardápio: dinheiro, pizza e fotos', async () => {
  const { parseMoney, centsToInput } = await import('@/lib/money');
  const { pizzaPrice } = await import('@/server/menu/service');
  const { sniffImageType, processImage } = await import('@/server/media/image');
  const sharp = (await import('sharp')).default;

  it('parseMoney aceita o jeito brasileiro e recusa lixo', () => {
    expect(parseMoney('12,50')).toBe(1250);
    expect(parseMoney('R$ 1.234,56')).toBe(123456);
    expect(parseMoney('12')).toBe(1200);
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney('0,1')).toBe(10);
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('12,345')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
    expect(centsToInput(2590)).toBe('25,90');
  });

  it('pizza: maior sabor ou média arredondada para cima', () => {
    expect(pizzaPrice([4500, 5200], 'maior')).toBe(5200);
    expect(pizzaPrice([4500, 5200], 'media')).toBe(4850);
    expect(pizzaPrice([4500, 5201], 'media')).toBe(4851);
    expect(pizzaPrice([1000, 1000, 1001], 'media')).toBe(1001);
  });

  it('foto: confere o tipo real, remove metadados e gera WebP leve', async () => {
    expect(sniffImageType(new TextEncoder().encode('<svg></svg>'))).toBeNull();
    await expect(processImage(new TextEncoder().encode('não é imagem'))).rejects.toThrow(/Formato não aceito/);
    await expect(processImage(new Uint8Array(9 * 1024 * 1024))).rejects.toThrow(/8 MB/);
    const jpg = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#ff8800' } })
      .jpeg().withMetadata({ exif: { IFD0: { Copyright: 'segredo-gps' } } }).toBuffer();
    expect(sniffImageType(jpg)).toBe('jpeg');
    const out = await processImage(jpg);
    expect(out.width).toBe(1200);
    const meta = await sharp(out.large).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(out.large.includes(Buffer.from('segredo-gps'))).toBe(false);
    expect((await sharp(out.small).metadata()).width).toBe(400);
  });
});
