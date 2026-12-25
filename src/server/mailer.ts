/**
 * Envio de e-mail.
 *
 * MAIL_DRIVER=resend   envia pela API do Resend (precisa de RESEND_API_KEY e MAIL_FROM).
 * MAIL_DRIVER=gmail    envia pelo Gmail (SMTP) com uma "senha de app" do Google
 *                      (precisa de GMAIL_USER e GMAIL_APP_PASSWORD; grátis, ~500 e-mails/dia).
 *                      O remetente é sempre a própria conta do Gmail (o Gmail não aceita outro).
 * MAIL_DRIVER=console  não envia. Escreve no log só o assunto. Destinatário e links
 *                      (confirmação, nova senha) só aparecem com MAIL_LOG_LINKS=1 e o app
 *                      em endereço local (localhost), para desenvolvimento e CI.
 *                      Em produção o link nunca vai para o log.
 *
 * A confirmação de e-mail só é exigida quando existe uma forma real de receber o link
 * (`emailDeliveryActive`). Enquanto o envio não estiver configurado, ninguém fica travado
 * esperando um e-mail que não vai chegar.
 */
import nodemailer from 'nodemailer';
import { EMAIL_LOGO_CID, EMAIL_LOGO_PNG_BASE64 } from './mail/logo';

/** `html` é opcional: quem não abre HTML lê o `text`. */
export interface Mail { to: string; subject: string; text: string; html?: string }

export class MailNotConfiguredError extends Error {
  constructor() { super('Envio de e-mail não configurado.'); this.name = 'MailNotConfiguredError'; }
}

type Env = Record<string, string | undefined>;

export const appUrl = (env: Env = process.env) => (env.APP_URL ?? env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const isLocalUrl = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(url);

/** Links só vão para o log quando pedido explicitamente E o app roda em endereço local (nunca no Render). */
export function mayLogLinks(env: Env = process.env): boolean {
  return env.MAIL_LOG_LINKS === '1' && !env.RENDER && isLocalUrl(appUrl(env));
}

export function resendConfigured(env: Env = process.env): boolean {
  return env.MAIL_DRIVER === 'resend' && !!env.RESEND_API_KEY?.trim() && !!env.MAIL_FROM?.trim();
}

/** Senha de app do Google: 16 letras (o Google mostra em grupos de 4 com espaços). */
const appPassword = (env: Env) => (env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');

export function gmailConfigured(env: Env = process.env): boolean {
  return env.MAIL_DRIVER === 'gmail' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.GMAIL_USER?.trim() ?? '') && appPassword(env).length >= 16;
}

/** Remetente do Gmail: o nome pode mudar (MAIL_FROM_NAME), o endereço é sempre a conta. */
export function gmailFrom(env: Env = process.env): string {
  const name = (env.MAIL_FROM_NAME ?? 'NextMenu').replace(/["<>\r\n]/g, '').trim() || 'NextMenu';
  return `"${name}" <${env.GMAIL_USER?.trim()}>`;
}

/** Envio real ligado (Resend ou Gmail)? */
export function realDeliveryConfigured(env: Env = process.env): boolean {
  return resendConfigured(env) || gmailConfigured(env);
}

/** Há uma forma real de o usuário receber o link? Só então a confirmação de e-mail é exigida. */
export function emailDeliveryActive(env: Env = process.env): boolean {
  return realDeliveryConfigured(env) || ((env.MAIL_DRIVER ?? 'console') === 'console' && mayLogLinks(env));
}

let gmailTransport: ReturnType<typeof nodemailer.createTransport> | null = null;
function gmail() {
  gmailTransport ??= nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: process.env.GMAIL_USER!.trim(), pass: appPassword(process.env) },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  return gmailTransport;
}

/**
 * A confirmação de e-mail está DESLIGADA até segunda ordem do dono da plataforma.
 * Para voltar a exigir (e enviar o link no cadastro): EMAIL_CONFIRMATION_REQUIRED=1 com o envio ativo.
 */
export function emailConfirmationRequired(env: Env = process.env): boolean {
  return env.EMAIL_CONFIRMATION_REQUIRED === '1' && emailDeliveryActive(env);
}

/** Remove URLs do texto (para log). */
export const redactLinks = (text: string) => text.replace(/https?:\/\/\S+/g, '[link oculto]');

export async function sendMail(mail: Mail): Promise<void> {
  const driver = process.env.MAIL_DRIVER ?? 'console';
  if (driver === 'console') {
    if (!mayLogLinks()) {
      console.info(`[mailer] e-mail não enviado (envio não configurado): assunto="${mail.subject}"`);
      throw new MailNotConfiguredError();
    }
    console.info(`[mailer] para=${mail.to} assunto="${mail.subject}"\n${mail.text}`);
    return;
  }
  if (driver === 'resend') {
    if (!resendConfigured()) throw new MailNotConfiguredError();
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, ...(mail.html ? { html: mail.html } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Falha no envio de e-mail (HTTP ${res.status}).`);
    return;
  }
  if (driver === 'gmail') {
    if (!gmailConfigured()) throw new MailNotConfiguredError();
    try {
      await gmail().sendMail({
        from: gmailFrom(), to: mail.to, subject: mail.subject, text: mail.text,
        ...(mail.html ? {
          html: mail.html,
          // Logo anexado dentro do e-mail: aparece sem o leitor precisar baixar imagens de fora.
          attachments: mail.html.includes(`cid:${EMAIL_LOGO_CID}`)
            ? [{ filename: 'nextmenu.png', content: EMAIL_LOGO_PNG_BASE64, encoding: 'base64', cid: EMAIL_LOGO_CID, contentType: 'image/png' }]
            : [],
        } : {}),
      });
    } catch (e) {
      // Sem detalhes do servidor na mensagem (podem citar o endereço); o código basta para diagnosticar.
      const code = (e as { code?: string; responseCode?: number }).code ?? (e as { responseCode?: number }).responseCode ?? 'desconhecido';
      throw new Error(`Falha no envio de e-mail pelo Gmail (${code}).`);
    }
    return;
  }
  throw new Error(`MAIL_DRIVER desconhecido: ${driver}`);
}
