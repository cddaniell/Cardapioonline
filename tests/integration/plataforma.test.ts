import { describe, expect, it } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import { loadEntitlements, requireFeature, requireWithinLimit } from '@/server/authz/entitlements';
import { checkCredentials, consumeToken, createSession, findSession, issueToken, registerUser, resetPassword, revokeSession } from '@/server/auth/service';
import { createTenantWithStore } from '@/server/tenants/service';
import { rateLimit } from '@/server/ratelimit';
import { audit } from '@/server/audit';
import { hashToken } from '@/server/auth/tokens';
import { newOwnerWithStore } from '../support/factory';
import { saveProfile, setDefaultProfile, setProfileActive, setTenantBilling, tenantBilling } from '@/server/billing/service';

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

describe('recursos e cobrança por percentual', () => {
  it('todo estabelecimento novo tem todos os recursos, sem limite', async () => {
    const A = await newOwnerWithStore('recursos');
    const e = await withPlatform(tx => loadEntitlements(tx, A.tenantId));
    expect(e.planCode).toBe('completo');
    expect(() => requireFeature(e, 'pdv')).not.toThrow();
    expect(() => requireFeature(e, 'financeiro')).not.toThrow();
    expect(() => requireWithinLimit(e, 'produtos', 100_000)).not.toThrow();
    const [{ n }] = await withPlatform(tx => tx`SELECT count(*)::int AS n FROM plans`);
    expect(n).toBe(1);
  });

  it('novo estabelecimento usa o perfil de taxa padrão', async () => {
    const A = await newOwnerWithStore('taxa-padrao');
    const b = await withTenant(A.tenantId, tx => tenantBilling(tx, A.tenantId));
    expect(b.custom).toBe(false);
    expect(b.profile?.name).toBe('Padrão');
    expect(b.profile?.mode).toBe('fixo');
  });

  it('perfil por faixas, atribuição a um estabelecimento e auditoria', async () => {
    const A = await newOwnerWithStore('taxa-faixas');
    const id = await withPlatform(tx => saveProfile(tx, A.userId, {
      name: `Rede ${A.slug}`, description: '', mode: 'faixas', base: 'total', rateBps: null,
      tiers: [{ startsAtCents: 0, rateBps: 600 }, { startsAtCents: 1_000_000, rateBps: 400 }], minFeeCents: 50, maxFeeCents: null, monthlyCapCents: 50_000,
    }));
    await withPlatform(tx => setTenantBilling(tx, A.userId, A.tenantId, id, 'ativa'));
    const b = await withTenant(A.tenantId, tx => tenantBilling(tx, A.tenantId));
    expect(b.custom).toBe(true);
    expect(b.profile?.tiers).toEqual([{ startsAtCents: 0, rateBps: 600 }, { startsAtCents: 1_000_000, rateBps: 400 }]);
    expect(b.profile?.monthlyCapCents).toBe(50_000);
    const logs = await withTenant(A.tenantId, tx => tx`SELECT action FROM audit_logs WHERE action = 'comissao.estabelecimento_alterado'`);
    expect(logs).toHaveLength(1);
  });

  it('regras de validação dos perfis', async () => {
    const A = await newOwnerWithStore('taxa-invalida');
    const bad = { name: 'x-' + A.slug, description: '', base: 'subtotal' as const, minFeeCents: null, maxFeeCents: null, monthlyCapCents: null };
    await expect(withPlatform(tx => saveProfile(tx, A.userId, { ...bad, mode: 'fixo', rateBps: null, tiers: [] }))).rejects.toThrow(/percentual/);
    await expect(withPlatform(tx => saveProfile(tx, A.userId, { ...bad, mode: 'faixas', rateBps: null, tiers: [{ startsAtCents: 500, rateBps: 100 }] }))).rejects.toThrow(/R\$ 0,00/);
    await expect(withPlatform(tx => saveProfile(tx, A.userId, { ...bad, mode: 'fixo', rateBps: 100, tiers: [], minFeeCents: 500, maxFeeCents: 100 }))).rejects.toThrow(/mínimo/);
    await expect(withPlatform(tx => saveProfile(tx, A.userId, { ...bad, name: 'Padrão', mode: 'fixo', rateBps: 100, tiers: [] }))).rejects.toThrow(/mesmo nome|com esse nome/);
  });

  it('só existe um perfil padrão, e ele não pode ser desativado', async () => {
    const A = await newOwnerWithStore('taxa-padrao2');
    const id = await withPlatform(tx => saveProfile(tx, A.userId, { name: `Novo ${A.slug}`, description: '', mode: 'fixo', base: 'subtotal', rateBps: 300, tiers: [], minFeeCents: null, maxFeeCents: null, monthlyCapCents: null }));
    const [old] = await withPlatform(tx => tx`SELECT id FROM commission_profiles WHERE is_default`);
    await withPlatform(tx => setDefaultProfile(tx, A.userId, id));
    const defaults = await withPlatform(tx => tx`SELECT id FROM commission_profiles WHERE is_default`);
    expect(defaults.map(d => d.id)).toEqual([id]);
    await expect(withPlatform(tx => setProfileActive(tx, A.userId, id, false))).rejects.toThrow(/padrão não pode/);
    await withPlatform(tx => setDefaultProfile(tx, A.userId, old.id));
  });

  it('cenário 12: taxas em atraso além da carência bloqueiam os recursos', async () => {
    const A = await newOwnerWithStore('vencida');
    await withPlatform(tx => tx`
      UPDATE subscriptions SET status = 'inadimplente', current_period_end = now() - interval '10 days'
      WHERE tenant_id = ${A.tenantId}`);
    const e = await withTenant(A.tenantId, tx => loadEntitlements(tx, A.tenantId));
    expect(e.restricted).toBe(true);
    expect(() => requireFeature(e, 'pdv')).toThrow(/em atraso/);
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

describe('monitoramento de erros', () => {
  it('agrupa erros iguais, limpa dados pessoais e só a plataforma lê', async () => {
    const { recordError, recentErrors } = await import('@/server/monitoring');
    await recordError(new Error('falha ao avisar joao@exemplo.test'), { source: 'acao', route: '/dashboard' });
    await recordError(new Error('falha ao avisar joao@exemplo.test'), { source: 'acao', route: '/dashboard' });
    const rows = await recentErrors();
    const row = rows.find(r => r.route === '/dashboard');
    expect(row?.occurrences).toBe(2);
    expect(row?.message).toBe('falha ao avisar [email]');
    const { tenantId } = await newOwnerWithStore('monitor');
    expect(await withTenant(tenantId, tx => tx`SELECT * FROM app_errors`)).toHaveLength(0);
    await expect(withTenant(tenantId, tx => tx`INSERT INTO app_errors (fingerprint, source, kind, message) VALUES ('x', 'acao', 'E', 'm')`)).rejects.toThrow();
  });
});
