import 'server-only';
import type { Tx } from '../db';
import { audit } from '../audit';
import { TERMS_VERSION } from '@/lib/legal';

export type AcceptanceContext = 'cadastro' | 'novo_aceite' | 'primeiro_acesso';

/**
 * Grava a prova do aceite (quem, versão, quando, IP, navegador) e atualiza a versão aceita no usuário.
 * A tabela term_acceptances só aceita inserção: nenhuma linha pode ser alterada ou apagada.
 */
export async function recordAcceptance(tx: Tx, a: { userId: string; context: AcceptanceContext; ip?: string | null; userAgent?: string | null }) {
  await tx`UPDATE users SET terms_accepted_at = now(), terms_version = ${TERMS_VERSION} WHERE id = ${a.userId}`;
  await tx`INSERT INTO term_acceptances (user_id, version, context, ip, user_agent)
    VALUES (${a.userId}, ${TERMS_VERSION}, ${a.context}, ${a.ip ?? null}, ${a.userAgent?.slice(0, 300) ?? null})`;
  await audit(tx, { actorUserId: a.userId, action: 'termos.aceitos', targetType: 'user', targetId: a.userId, metadata: { versao: TERMS_VERSION, momento: a.context }, ip: a.ip });
}

/** Precisa aceitar (de novo) os termos: nunca aceitou ou aceitou uma versão anterior. */
export const needsTermsAcceptance = (termsVersion: string | null | undefined) => termsVersion !== TERMS_VERSION;

/** Aceites de um usuário, do mais novo ao mais antigo (prova para o superadministrador). */
export async function listAcceptances(tx: Tx, userId: string) {
  return tx<{ version: string; context: AcceptanceContext; accepted_at: Date; ip: string | null; user_agent: string | null }[]>`
    SELECT version, context, accepted_at, host(ip) AS ip, user_agent FROM term_acceptances WHERE user_id = ${userId} ORDER BY accepted_at DESC LIMIT 20`;
}
