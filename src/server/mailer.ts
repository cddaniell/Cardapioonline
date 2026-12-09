/**
 * Envio de e-mail. MAIL_DRIVER=console (padrão em desenvolvimento) escreve no log do servidor.
 * MAIL_DRIVER=resend usa a API HTTP do Resend — AGUARDA ATIVAÇÃO: requer RESEND_API_KEY e MAIL_FROM.
 */
export interface Mail { to: string; subject: string; text: string }

export async function sendMail(mail: Mail): Promise<void> {
  const driver = process.env.MAIL_DRIVER ?? 'console';
  if (driver === 'console') {
    if (process.env.NODE_ENV === 'production') console.warn('[mailer] MAIL_DRIVER=console em produção: e-mails não estão sendo enviados.');
    console.info(`[mailer] para=${mail.to} assunto="${mail.subject}"\n${mail.text}`);
    return;
  }
  if (driver === 'resend') {
    const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
    if (!key || !from) throw new Error('Resend aguardando ativação: defina RESEND_API_KEY e MAIL_FROM.');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) throw new Error(`Falha no envio de e-mail (HTTP ${res.status}).`);
    return;
  }
  throw new Error(`MAIL_DRIVER desconhecido: ${driver}`);
}

export const appUrl = () => (process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000').replace(/\/$/, '');
