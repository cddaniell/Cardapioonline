import { afterEach, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { customerReset, customerWelcome, ownerReset, verifyEmail } from '@/server/mail/templates';
import { EMAIL_LOGO_CID, EMAIL_LOGO_PNG_BASE64 } from '@/server/mail/logo';

const driver = process.env.MAIL_DRIVER;
afterEach(() => { process.env.MAIL_DRIVER = driver; });

describe('e-mails com a marca', () => {
  it('HTML com logo anexado, botão e rodapé; texto puro com o mesmo link', async () => {
    process.env.MAIL_DRIVER = 'gmail';
    const url = 'https://exemplo.test/redefinir-senha/TOKEN';
    const m = await ownerReset(url);
    expect(m.subject).toContain('nova senha');
    expect(m.html).toContain(`cid:${EMAIL_LOGO_CID}`);
    expect(m.html).toContain(`href="${url}"`);
    expect(m.html).toContain('Criar nova senha');
    expect(m.html).toContain('/privacidade');
    expect(m.text).toContain(url);
    expect(m.text).not.toContain('<');
    expect(Buffer.from(EMAIL_LOGO_PNG_BASE64, 'base64').subarray(1, 4).toString()).toBe('PNG');
    if (process.env.EMAIL_PREVIEW_DIR) {
      const fix = (h: string) => h.replace(`cid:${EMAIL_LOGO_CID}`, `data:image/png;base64,${EMAIL_LOGO_PNG_BASE64}`);
      writeFileSync(`${process.env.EMAIL_PREVIEW_DIR}/email-senha.html`, fix(m.html));
      writeFileSync(`${process.env.EMAIL_PREVIEW_DIR}/email-boasvindas.html`, fix((await customerWelcome('Joana Silva', 'https://exemplo.test/conta')).html));
      writeFileSync(`${process.env.EMAIL_PREVIEW_DIR}/email-confirmar.html`, fix((await verifyEmail('https://exemplo.test/verificar-email/abc')).html));
    }
  });

  it('fora do Gmail, o logo vem do site; nomes e links são escapados', async () => {
    process.env.MAIL_DRIVER = 'resend';
    const m = await customerWelcome('<script>alert(1)</script> Ana', 'https://exemplo.test/conta?a=1&b="2"');
    expect(m.html).toContain('/brand/nextmenu-email-logo.png');
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&amp;b=&quot;2&quot;');
    expect((await customerReset('https://x/conta/redefinir-senha/t')).html).toContain('Criar nova senha');
    expect((await verifyEmail('https://x/verificar-email/t')).text).toContain('https://x/verificar-email/t');
  });
});
