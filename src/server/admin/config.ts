import 'server-only';
import { z } from 'zod';
import type { Tx } from '../db';
import { audit } from '../audit';
import { forgetBrand, forgetCompany } from '../settings';
import { isValidDocument } from '@/lib/cpf';
import { appUrl, emailConfirmationRequired, emailDeliveryActive, gmailConfigured, realDeliveryConfigured, resendConfigured } from '../mailer';
import { storageDriver } from '../media/storage';
import { platformWalletId } from '../payments/pix';
import { asaasEnv } from '../payments/asaas';
import { aiConfigured, aiEnvCap, aiModel } from '../whatsapp/ai';
import { transcriptionConfigured } from '../whatsapp/transcribe';

/** Identidade da plataforma (platform_settings.marca). O WhatsApp é guardado só com números e DDI. */
export const brandSchema = z.object({
  nome: z.string().trim().min(2, 'Informe o nome.').max(40),
  emailSuporte: z.union([z.literal(''), z.email('E-mail inválido.').max(120)]),
  whatsappSuporte: z.string().trim().transform(v => v.replace(/\D/g, '')).transform(v => (v.length === 10 || v.length === 11 ? `55${v}` : v))
    .refine(v => v === '' || /^\d{12,13}$/.test(v), 'WhatsApp com DDD, ex.: (11) 98888-7777.'),
});

export async function saveBrand(tx: Tx, a: { userId: string; ip?: string | null }, input: unknown) {
  const d = brandSchema.parse(input);
  const [cur] = await tx`SELECT value FROM platform_settings WHERE key = 'marca'`;
  const value = { ...(cur?.value ?? {}), nome: d.nome, emailSuporte: d.emailSuporte || null, whatsappSuporte: d.whatsappSuporte || null };
  await tx`INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ('marca', ${tx.json(value)}, ${a.userId}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  forgetBrand();
  await audit(tx, { actorUserId: a.userId, action: 'plataforma.configuracoes_alteradas', targetType: 'platform_settings', targetId: 'marca', metadata: { campos: ['nome', 'emailSuporte', 'whatsappSuporte'] }, ip: a.ip });
}

const companySchema = z.object({
  razaoSocial: z.string().trim().max(160, 'Use até 160 caracteres.'),
  cnpj: z.string().trim().transform(v => v.replace(/\D/g, '')).refine(v => v === '' || isValidDocument(v), 'CNPJ ou CPF inválido.'),
  endereco: z.string().trim().max(240, 'Use até 240 caracteres.'),
  foro: z.string().trim().max(80, 'Use até 80 caracteres.'),
  emailPrivacidade: z.union([z.literal(''), z.email('E-mail inválido.').max(120)]),
  encarregado: z.string().trim().max(120, 'Use até 120 caracteres.'),
});

/** Dados da empresa (razão social, CNPJ, endereço, foro, canal de privacidade) para o site e os termos. */
export async function saveCompany(tx: Tx, a: { userId: string; ip?: string | null }, input: unknown) {
  const d = companySchema.parse(input);
  const value = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v || null]));
  await tx`INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ('empresa', ${tx.json(value)}, ${a.userId}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  forgetCompany();
  await audit(tx, { actorUserId: a.userId, action: 'plataforma.dados_empresa_alterados', targetType: 'platform_settings', targetId: 'empresa', metadata: { campos: Object.keys(d) }, ip: a.ip });
}

export interface Integration { key: string; name: string; on: boolean; detail: string; howTo?: string }

/** Situação de cada integração, só pelos NOMES das variáveis: nenhum valor secreto é lido para a tela. */
export function integrations(env = process.env): Integration[] {
  const s3 = storageDriver(env) === 's3';
  return [
    { key: 'google', name: 'Login Google', on: !!(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()), detail: 'Login de contas previamente vinculadas; administração mantém senha e MFA.', howTo: 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e APP_URL. Veja docs/GOOGLE-LOGIN.md.' },
    { key: 'site', name: 'Endereço do site', on: !!(env.APP_URL || env.RENDER_EXTERNAL_URL), detail: appUrl(env), howTo: 'Variável APP_URL com o endereço definitivo (seu domínio).' },
    { key: 'email', name: 'Envio de e-mails', on: realDeliveryConfigured(env), detail: gmailConfigured(env) ? `Gmail · remetente: ${env.GMAIL_USER?.trim()}` : resendConfigured(env) ? `Resend · remetente: ${env.MAIL_FROM}` : emailDeliveryActive(env) ? 'Modo de teste (links no log)' : 'Desligado: confirmação de e-mail e recuperação de senha não são enviadas.', howTo: 'Gmail: MAIL_DRIVER=gmail, GMAIL_USER e GMAIL_APP_PASSWORD (docs/FIREBASE.md). Ou Resend: MAIL_DRIVER=resend, RESEND_API_KEY e MAIL_FROM (docs/PRODUCAO.md, seção 1).' },
    { key: 'confirmacao', name: 'Confirmação de e-mail', on: emailConfirmationRequired(env), detail: emailConfirmationRequired(env) ? 'Exigida para publicar o cardápio.' : 'Desligada: as lojas publicam sem confirmar o e-mail.', howTo: 'EMAIL_CONFIRMATION_REQUIRED=1 (precisa do envio de e-mails ligado).' },
    { key: 'pix', name: 'Pix online (Asaas)', on: !!platformWalletId(), detail: platformWalletId() ? `Ligado · ambiente ${asaasEnv() === 'producao' ? 'produção (dinheiro real)' : 'de testes (sandbox)'}` : 'Desligado: as lojas só aceitam Pix na entrega.', howTo: 'ASAAS_PLATFORM_WALLET_ID e ASAAS_ENV (docs/PRODUCAO.md, seção 5).' },
    { key: 'ia', name: 'IA do robô do WhatsApp', on: aiConfigured(env), detail: aiConfigured(env) ? `Ligada · modelo ${aiModel(env)} · respostas por loja por dia pelo plano (Essencial 100; Pro, Premium e teste grátis sem limite; até 30 por conversa por dia contra abuso)${aiEnvCap(env) !== null ? `, com teto de ${aiEnvCap(env)} no servidor` : ''}. Cada loja escolhe se usa.` : 'Desligada: o robô responde só com botões.', howTo: 'Segredo ANTHROPIC_API_KEY (chave da Anthropic). Opcional: WHATSAPP_AI_MODEL e WHATSAPP_AI_DAILY_LIMIT (teto para todas as lojas; docs/WHATSAPP.md).' },
    { key: 'audio', name: 'Áudios no WhatsApp', on: transcriptionConfigured(env), detail: transcriptionConfigured(env) ? `Ligado · Speech-to-Text do Google · áudios de até 1 minuto${aiConfigured(env) ? '' : ' (precisa da IA ligada para funcionar)'}.` : 'Desligado: quando o cliente manda áudio, o robô pede para escrever.', howTo: 'Ative a API Cloud Speech-to-Text no projeto do Google, dê o papel "Cloud Speech Client" à conta de serviço do servidor e defina WHATSAPP_AUDIO_DRIVER=google (docs/WHATSAPP.md).' },
    { key: 'fotos', name: 'Fotos dos produtos', on: true, detail: s3 ? 'Cloudflare R2 (recomendado)' : 'Guardadas no banco de dados (funciona; para muitas lojas, use o R2).', howTo: s3 ? undefined : 'S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY e S3_PUBLIC_URL (docs/PRODUCAO.md, seção 3).' },
    { key: 'cripto', name: 'Chave de criptografia', on: (env.APP_ENCRYPTION_KEY?.length ?? 0) >= 32, detail: (env.APP_ENCRYPTION_KEY?.length ?? 0) >= 32 ? 'Configurada (protege o MFA e as chaves do Asaas).' : 'Faltando ou curta demais.', howTo: 'APP_ENCRYPTION_KEY com 32+ caracteres. Nunca troque depois de usar.' },
  ];
}
