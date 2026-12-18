import { describe, expect, it } from 'vitest';
import { emailConfirmationRequired, emailDeliveryActive, gmailConfigured, gmailFrom, mayLogLinks, realDeliveryConfigured, redactLinks, resendConfigured } from '@/server/mailer';
import { normalizeRoute, scrub } from '@/server/monitoring';

describe('e-mail: quando enviar, quando logar e quando exigir confirmação', () => {
  it('links só vão para o log com MAIL_LOG_LINKS=1 em endereço local e fora do Render', () => {
    expect(mayLogLinks({ MAIL_LOG_LINKS: '1' })).toBe(true);                                         // padrão localhost:3000
    expect(mayLogLinks({ MAIL_LOG_LINKS: '1', APP_URL: 'http://127.0.0.1:3100' })).toBe(true);
    expect(mayLogLinks({})).toBe(false);
    expect(mayLogLinks({ MAIL_LOG_LINKS: '1', APP_URL: 'https://cardapio.onrender.com' })).toBe(false);
    expect(mayLogLinks({ MAIL_LOG_LINKS: '1', RENDER_EXTERNAL_URL: 'https://cardapio.onrender.com' })).toBe(false);
    expect(mayLogLinks({ MAIL_LOG_LINKS: '1', RENDER: 'true' })).toBe(false);
    expect(mayLogLinks({ MAIL_LOG_LINKS: '1', APP_URL: 'http://localhost.evil.com' })).toBe(false);
  });

  it('Resend só conta como configurado com chave e remetente', () => {
    expect(resendConfigured({ MAIL_DRIVER: 'resend' })).toBe(false);
    expect(resendConfigured({ MAIL_DRIVER: 'resend', RESEND_API_KEY: 'x', MAIL_FROM: ' ' })).toBe(false);
    expect(resendConfigured({ MAIL_DRIVER: 'resend', RESEND_API_KEY: 'x', MAIL_FROM: 'Loja <a@b.com>' })).toBe(true);
  });

  it('Gmail só conta como configurado com a conta e a senha de app (16 letras, com ou sem espaços)', () => {
    expect(gmailConfigured({ MAIL_DRIVER: 'gmail' })).toBe(false);
    expect(gmailConfigured({ MAIL_DRIVER: 'gmail', GMAIL_USER: 'loja@gmail.com' })).toBe(false);
    expect(gmailConfigured({ MAIL_DRIVER: 'gmail', GMAIL_USER: 'loja@gmail.com', GMAIL_APP_PASSWORD: 'curta' })).toBe(false);
    expect(gmailConfigured({ MAIL_DRIVER: 'gmail', GMAIL_USER: 'sem-arroba', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' })).toBe(false);
    expect(gmailConfigured({ MAIL_DRIVER: 'gmail', GMAIL_USER: 'loja@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' })).toBe(true);
    expect(gmailConfigured({ MAIL_DRIVER: 'console', GMAIL_USER: 'loja@gmail.com', GMAIL_APP_PASSWORD: 'abcdefghijklmnop' })).toBe(false);
    const gm = { MAIL_DRIVER: 'gmail', GMAIL_USER: 'loja@gmail.com', GMAIL_APP_PASSWORD: 'abcdefghijklmnop', APP_URL: 'https://site.com.br' };
    expect(realDeliveryConfigured(gm)).toBe(true);
    expect(emailDeliveryActive(gm)).toBe(true);
    expect(emailConfirmationRequired({ ...gm, EMAIL_CONFIRMATION_REQUIRED: '1' })).toBe(true);
  });

  it('remetente do Gmail é sempre a própria conta; o nome não injeta cabeçalho', () => {
    expect(gmailFrom({ GMAIL_USER: ' loja@gmail.com ' })).toBe('"Cardápio Online" <loja@gmail.com>');
    expect(gmailFrom({ GMAIL_USER: 'loja@gmail.com', MAIL_FROM_NAME: 'Next Cardápio' })).toBe('"Next Cardápio" <loja@gmail.com>');
    expect(gmailFrom({ GMAIL_USER: 'loja@gmail.com', MAIL_FROM_NAME: 'X"\r\nBcc: a@b.com <c>' })).toBe('"XBcc: a@b.com c" <loja@gmail.com>');
  });

  it('confirmação de e-mail só é exigida quando há envio real', () => {
    expect(emailDeliveryActive({ MAIL_DRIVER: 'console', APP_URL: 'https://site.com.br' })).toBe(false);   // produção sem e-mail: não trava
    expect(emailDeliveryActive({ MAIL_DRIVER: 'resend', APP_URL: 'https://site.com.br' })).toBe(false);    // Resend sem chave: não trava
    expect(emailDeliveryActive({ MAIL_DRIVER: 'resend', RESEND_API_KEY: 'x', MAIL_FROM: 'a@b.com' })).toBe(true);
    expect(emailDeliveryActive({ MAIL_DRIVER: 'console', MAIL_LOG_LINKS: '1', APP_URL: 'http://localhost:3100' })).toBe(true); // CI
  });

  it('confirmação de e-mail fica desligada até o dono ligar (EMAIL_CONFIRMATION_REQUIRED=1)', () => {
    const resend = { MAIL_DRIVER: 'resend', RESEND_API_KEY: 'x', MAIL_FROM: 'a@b.com' };
    expect(emailConfirmationRequired(resend)).toBe(false);
    expect(emailConfirmationRequired({ ...resend, EMAIL_CONFIRMATION_REQUIRED: '0' })).toBe(false);
    expect(emailConfirmationRequired({ ...resend, EMAIL_CONFIRMATION_REQUIRED: '1' })).toBe(true);
    expect(emailConfirmationRequired({ MAIL_DRIVER: 'console', APP_URL: 'https://site.com.br', EMAIL_CONFIRMATION_REQUIRED: '1' })).toBe(false); // sem envio, nunca trava
  });

  it('redactLinks remove URLs', () => {
    expect(redactLinks('abra https://x.com/verificar-email/abc123 agora')).toBe('abra [link oculto] agora');
  });
});

describe('monitoramento sem dados pessoais', () => {
  it('scrub remove e-mail, telefone, CPF, URL e tokens', () => {
    const t = scrub('falha para maria.silva@gmail.com tel (11) 98888-7777 cpf 123.456.789-09 em https://site.com/x?t=1 token AbCdEf0123456789AbCdEf0123456789xyz');
    expect(t).not.toMatch(/maria|gmail|98888|123\.456|site\.com|AbCdEf/);
    expect(t).toContain('[email]');
    expect(t).toContain('[numero]');
    expect(t).toContain('[url]');
    expect(t).toContain('[token]');
  });

  it('scrub esconde a senha da URL do banco', () => {
    expect(scrub('connect postgres://user:senha@host:5432/db failed')).not.toContain('senha');
  });

  it('rotas perdem identificadores e tokens', () => {
    expect(normalizeRoute('/verificar-email/abcDEF123?x=1')).toBe('/verificar-email/:token');
    expect(normalizeRoute('/loja/pizzaria-do-ze')).toBe('/loja/:slug');
    expect(normalizeRoute('/admin/x/123e4567-e89b-12d3-a456-426614174000')).toBe('/admin/x/:id');
  });
});
