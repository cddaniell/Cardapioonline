/**
 * E-mails com a cara da marca: logo no topo, cartão branco, botão laranja e rodapé com os dados da
 * empresa. Sempre com versão em texto puro (quem não abre HTML lê igual). Feito com tabelas e estilos
 * na própria tag, que é o que Gmail, Outlook e Apple Mail entendem.
 */
import { BRAND } from '@/lib/brand';
import { getBrand, getCompany } from '@/server/settings';
import { appUrl } from '@/server/mailer';
import { EMAIL_LOGO_CID } from './logo';

export interface EmailContent {
  subject: string;
  /** Texto curto que o Gmail mostra ao lado do assunto. */
  preheader: string;
  title: string;
  greeting?: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Aviso pequeno abaixo do botão (validade do link, "se não foi você"...). */
  note?: string;
}

export interface RenderedEmail { subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const ORANGE = BRAND.cores.laranja;
const INK = '#1c1917';
const MUTED = '#57534e';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** Logo: imagem anexada (cid) no Gmail; nos outros envios, o endereço público do site. */
function logoSrc(): string {
  return process.env.MAIL_DRIVER === 'gmail' ? `cid:${EMAIL_LOGO_CID}` : `${appUrl()}/brand/nextmenu-email-logo.png`;
}

export async function renderEmail(c: EmailContent): Promise<RenderedEmail> {
  const [brand, company] = await Promise.all([getBrand(), getCompany()]);
  const nome = brand.nome;
  const suporte = brand.emailSuporte;
  const empresa = company.razaoSocial ?? nome;
  const site = appUrl();

  const text = [
    c.title,
    '',
    ...(c.greeting ? [c.greeting, ''] : []),
    ...c.paragraphs.flatMap(p => [p, '']),
    ...(c.button ? [`${c.button.label}: ${c.button.url}`, ''] : []),
    ...(c.note ? [c.note, ''] : []),
    '—',
    `${nome} · O próximo nível do seu negócio`,
    ...(suporte ? [`Dúvidas: ${suporte}`] : []),
    `Enviado por ${empresa}. Este é um e-mail automático, não responda.`,
  ].join('\n');

  const button = c.button ? `
          <tr><td align="center" style="padding:8px 0 24px">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td align="center" bgcolor="${ORANGE}" style="border-radius:12px">
                <a href="${esc(c.button.url)}" target="_blank" style="display:inline-block;padding:15px 32px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${esc(c.button.label)}</a>
              </td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:0 0 8px;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">
            Se o botão não funcionar, copie e cole este endereço no navegador:<br>
            <a href="${esc(c.button.url)}" target="_blank" style="color:${ORANGE};word-break:break-all">${esc(c.button.url)}</a>
          </td></tr>` : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f4">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(c.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f5f4" style="background:#f5f5f4">
  <tr><td align="center" style="padding:32px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
      <tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.06)">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td bgcolor="${ORANGE}" height="6" style="background:${ORANGE};height:6px;line-height:6px;font-size:0;border-radius:20px 20px 0 0">&nbsp;</td></tr>
          <tr><td align="center" style="padding:28px 36px 22px;border-bottom:1px solid #f0efee">
            <a href="${esc(site)}" target="_blank"><img src="${logoSrc()}" width="200" height="52" alt="${esc(nome)}" style="display:block;width:200px;height:auto;border:0"></a>
          </td></tr>
          <tr><td style="padding:30px 36px 8px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr><td style="padding:0 0 16px;font-family:${FONT};font-size:24px;line-height:32px;font-weight:800;color:${INK}">${esc(c.title)}</td></tr>
              ${c.greeting ? `<tr><td style="padding:0 0 12px;font-family:${FONT};font-size:16px;line-height:26px;color:${INK}">${esc(c.greeting)}</td></tr>` : ''}
              ${c.paragraphs.map(p => `<tr><td style="padding:0 0 16px;font-family:${FONT};font-size:16px;line-height:26px;color:${INK}">${esc(p)}</td></tr>`).join('\n              ')}
              ${button}
              ${c.note ? `<tr><td style="padding:16px 0 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#fff4ed" style="background:#fff4ed;border-radius:12px;padding:14px 16px;font-family:${FONT};font-size:14px;line-height:22px;color:#7c2d12">${esc(c.note)}</td></tr></table></td></tr>` : '<tr><td style="padding:0 0 20px"></td></tr>'}
            </table>
          </td></tr>
        </table>
      </td></tr>
      <tr><td align="center" style="padding:24px 16px 0;font-family:${FONT};font-size:12px;line-height:19px;color:${MUTED}">
        <strong style="color:${INK}">${esc(nome)}</strong> · O próximo nível do seu negócio<br>
        ${suporte ? `Dúvidas? Escreva para <a href="mailto:${esc(suporte)}" style="color:${ORANGE}">${esc(suporte)}</a><br>` : ''}
        Enviado por ${esc(empresa)}. Este é um e-mail automático, não precisa responder.<br>
        <a href="${esc(site)}/termos" target="_blank" style="color:${MUTED}">Termos de uso</a> · <a href="${esc(site)}/privacidade" target="_blank" style="color:${MUTED}">Privacidade</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  return { subject: c.subject, text, html };
}

// ── Os e-mails do sistema ─────────────────────────────────────────────────────

export const verifyEmail = (url: string) => renderEmail({
  subject: 'Confirme seu e-mail na NextMenu',
  preheader: 'Falta só um toque para confirmar sua conta.',
  title: 'Confirme seu e-mail',
  greeting: 'Olá! Que bom ter você com a gente.',
  paragraphs: ['Para confirmar que este e-mail é seu e liberar a publicação do seu cardápio, toque no botão abaixo.'],
  button: { label: 'Confirmar meu e-mail', url },
  note: 'O link vale por 24 horas. Se você não criou uma conta na NextMenu, pode ignorar esta mensagem.',
});

export const ownerReset = (url: string) => renderEmail({
  subject: 'Criar nova senha da sua conta NextMenu',
  preheader: 'Use o link para criar uma nova senha do painel.',
  title: 'Criar nova senha',
  greeting: 'Olá!',
  paragraphs: ['Recebemos um pedido para criar uma nova senha do seu painel NextMenu. Toque no botão para escolher a nova senha.'],
  button: { label: 'Criar nova senha', url },
  note: 'O link vale por 30 minutos e só funciona uma vez. Se não foi você que pediu, ignore este e-mail: sua senha atual continua a mesma.',
});

export const customerReset = (url: string) => renderEmail({
  subject: 'Criar nova senha da sua conta de cliente',
  preheader: 'Use o link para criar uma nova senha e voltar a pedir.',
  title: 'Criar nova senha',
  greeting: 'Olá!',
  paragraphs: ['Recebemos um pedido para criar uma nova senha da sua conta de cliente. Toque no botão para escolher a nova senha e voltar a pedir.'],
  button: { label: 'Criar nova senha', url },
  note: 'O link vale por 30 minutos e só funciona uma vez. Ao trocar a senha, saímos da sua conta em todos os aparelhos. Se não foi você que pediu, ignore este e-mail.',
});

export const customerWelcome = (name: string, url: string) => renderEmail({
  subject: 'Sua conta de cliente foi criada',
  preheader: 'Agora é só escolher e pedir nas lojas da NextMenu.',
  title: 'Conta criada com sucesso',
  greeting: `Olá, ${name.split(' ')[0]}!`,
  paragraphs: [
    'Sua conta de cliente está pronta. Ela vale para todas as lojas que usam a NextMenu: seu nome e WhatsApp já vêm preenchidos nos próximos pedidos.',
    'Em "Minha conta" você acompanha seus pedidos e pode excluir a conta quando quiser.',
  ],
  button: { label: 'Ver minha conta', url },
  note: 'Se não foi você que criou esta conta, escreva para o suporte ou exclua a conta em "Minha conta". Nunca pedimos sua senha por e-mail ou WhatsApp.',
});
