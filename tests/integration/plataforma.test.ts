import { describe, expect, it } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import { loadEntitlements, requireFeature, requireWithinLimit } from '@/server/authz/entitlements';
import { checkCredentials, consumeToken, createSession, findSession, issueToken, registerUser, resetPassword, revokeSession } from '@/server/auth/service';
import { createTenantWithStore } from '@/server/tenants/service';
import { rateLimit } from '@/server/ratelimit';
import { audit } from '@/server/audit';
import { hashToken } from '@/server/auth/tokens';
import { newOwnerWithStore } from '../support/factory';

describe('autenticação', () => {
  it('cadastro, login, sessão e logout', async () => {
    const userId = await withPlatform(tx => registerUser(tx, { fullName: 'Bia', email: 'bia@exemplo.test', phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' }));
    await expect(withPlatform(tx => registerUser(tx, { fullName: 'Bia 2', email: 'BIA@exemplo.test', phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' }))).rejects.toThrow(/Já existe/);
    expect(await withPlatform(tx => checkCredentials(tx, 'bia@exemplo.test', 'errada-123'))).toBeNull();
    expect(await withPlatform(tx => checkCredentials(tx, 'ninguem@exemplo.test', 'senha-forte-123'))).toBeNull();
    expect(await withPlatform(tx => checkCredentials(tx, 'bia@exemplo.test', 'senha-forte-123'))).toBe(userId);

    const token = await withPlatform(tx => createSession(tx, userId, 'teste'));
    const [stored] = await withPlatform(tx => tx`SELECT token_hash FROM sessions WHERE user_id = ${userId}`);
    expect(Buffer.from(stored.token_hash).equals(hashToken(token))).toBe(true);   // só o hash é guardado
    const s = await withPlatform(tx => findSession(tx, token));
    expect(s?.userId).toBe(userId);
    await withPlatform(tx => revokeSession(tx, s!.sessionId));
    expect(await withPlatform(tx => findSession(tx, token))).toBeNull();
  });

  it('token de redefinição é de uso único e revoga sessões', async () => {
    const userId = await withPlatform(tx => registerUser(tx, { fullName: 'Caio', email: 'caio@exemplo.test', phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' }));
    const session = await withPlatform(tx => createSession(tx, userId));
    const token = await withPlatform(tx => issueToken(tx, userId, 'redefinir_senha', 60));
    await withPlatform(tx => resetPassword(tx, token, 'nova-senha-456'));
    await expect(withPlatform(tx => resetPassword(tx, token, 'outra-senha-789'))).rejects.toThrow(/inválido ou expirado/);
    expect(await withPlatform(tx => findSession(tx, session))).toBeNull();
    expect(await withPlatform(tx => checkCredentials(tx, 'caio@exemplo.test', 'nova-senha-456'))).toBe(userId);
  });

  it('token de verificação expirado é recusado', async () => {
    const userId = await withPlatform(tx => registerUser(tx, { fullName: 'Duda', email: 'duda@exemplo.test', phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' }));
    const token = await withPlatform(tx => issueToken(tx, userId, 'verificar_email', 60));
    await withPlatform(tx => tx`UPDATE auth_tokens SET expires_at = now() - interval '1 minute' WHERE user_id = ${userId}`);
    expect(await withPlatform(tx => consumeToken(tx, token, 'verificar_email'))).toBeNull();
  });
});

describe('planos e recursos (validados no servidor)', () => {
  it('plano gratuito não libera PDV e limita a 30 produtos', async () => {
    const A = await newOwnerWithStore('plano');
    const e = await withPlatform(tx => loadEntitlements(tx, A.tenantId));
    expect(e.planCode).toBe('gratuito');
    expect(() => requireFeature(e, 'pdv')).toThrow(/não faz parte do plano/);
    expect(() => requireFeature(e, 'whatsapp_link')).not.toThrow();
    expect(() => requireWithinLimit(e, 'produtos', 29)).not.toThrow();
    expect(() => requireWithinLimit(e, 'produtos', 30)).toThrow(/até 30/);
  });

  it('cenário 12: assinatura vencida além da carência fica restrita', async () => {
    const A = await newOwnerWithStore('vencida');
    await withPlatform(tx => tx`
      UPDATE subscriptions SET status = 'inadimplente', current_period_end = now() - interval '10 days',
             plan_id = (SELECT id FROM plans WHERE code = 'profissional')
      WHERE tenant_id = ${A.tenantId}`);
    const e = await withTenant(A.tenantId, tx => loadEntitlements(tx, A.tenantId));
    expect(e.restricted).toBe(true);
    expect(() => requireFeature(e, 'pdv')).toThrow(/vencida/);
  });

  it('slug duplicado é recusado', async () => {
    const A = await newOwnerWithStore('slugdup');
    await expect(withPlatform(tx => createTenantWithStore(tx, A.userId, { name: 'Outra', slug: A.slug, segment: 'Outro', whatsapp: '11999990000' }))).rejects.toThrow(/já está em uso/);
  });
});

describe('auditoria e limites', () => {
  it('registro de auditoria não pode ser alterado nem apagado', async () => {
    await withPlatform(tx => audit(tx, { action: 'teste.imutavel' }));
    await expect(withPlatform(tx => tx`UPDATE audit_logs SET action = 'x' WHERE action = 'teste.imutavel'`)).rejects.toThrow(/somente inserção/);
    await expect(withPlatform(tx => tx`DELETE FROM audit_logs WHERE action = 'teste.imutavel'`)).rejects.toThrow(/somente inserção/);
  });

  it('auditoria de um tenant não aparece para outro', async () => {
    const A = await newOwnerWithStore('aud-a');
    const B = await newOwnerWithStore('aud-b');
    const rows = await withTenant(A.tenantId, tx => tx`SELECT tenant_id FROM audit_logs`);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(r => r.tenant_id === A.tenantId)).toBe(true);
    expect(rows.some(r => r.tenant_id === B.tenantId)).toBe(false);
  });

  it('rate limit bloqueia depois do limite', async () => {
    for (let i = 0; i < 3; i++) await withPlatform(tx => rateLimit(tx, 'teste:ip', 3, 60));
    await expect(withPlatform(tx => rateLimit(tx, 'teste:ip', 3, 60))).rejects.toThrow(/Muitas tentativas/);
  });
});
