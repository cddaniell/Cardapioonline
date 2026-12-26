import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform } from '@/server/db';
import { createSession, findSession, registerUser } from '@/server/auth/service';
import { createCustomerSession, findCustomerSession, registerCustomer } from '@/server/customers/account';

const uid = () => randomUUID().slice(0, 8);
const owner = () => withPlatform(tx => registerUser(tx, { fullName: 'Dono Lembrar', email: `lembrar-${uid()}@teste.test`, phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' }));
const daysLeft = async (table: 'sessions' | 'customer_sessions', token: string) => {
  const { hashToken } = await import('@/server/auth/tokens');
  const [s] = await withPlatform(tx => tx`SELECT extract(epoch FROM expires_at - now()) / 86400 AS d, remember FROM ${tx(table)} WHERE token_hash = ${hashToken(token)}`);
  return { days: Number(s.d), remember: s.remember as boolean };
};
const age = (table: 'sessions' | 'customer_sessions', token: string, days: number) => import('@/server/auth/tokens').then(({ hashToken }) =>
  withPlatform(tx => tx`UPDATE ${tx(table)} SET expires_at = now() + ${days + ' days'}::interval, last_seen_at = now() - interval '1 hour' WHERE token_hash = ${hashToken(token)}`));

describe('manter conectado: loja', () => {
  it('lembrada dura 60 dias e se renova a cada uso', async () => {
    const id = await owner();
    const token = await withPlatform(tx => createSession(tx, id, 'teste'));
    expect(await daysLeft('sessions', token)).toMatchObject({ remember: true });
    expect((await daysLeft('sessions', token)).days).toBeGreaterThan(59);
    // Ficou 50 dias sem abrir: ao voltar, entra direto e o prazo volta para 60 dias.
    await age('sessions', token, 10);
    expect(await withPlatform(tx => findSession(tx, token))).not.toBeNull();
    expect((await daysLeft('sessions', token)).days).toBeGreaterThan(59);
  });

  it('sem lembrar dura 12 horas e não se renova', async () => {
    const id = await owner();
    const token = await withPlatform(tx => createSession(tx, id, 'teste', false));
    const s = await daysLeft('sessions', token);
    expect(s.remember).toBe(false);
    expect(s.days).toBeLessThan(0.6);
    await withPlatform(tx => findSession(tx, token));
    expect((await daysLeft('sessions', token)).days).toBeLessThan(0.6);
  });

  it('administrador da plataforma fica com prazo fixo de 14 dias', async () => {
    const id = await owner();
    await withPlatform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE id = ${id}`);
    const token = await withPlatform(tx => createSession(tx, id, 'teste'));
    const s = await daysLeft('sessions', token);
    expect(s.remember).toBe(false);
    expect(s.days).toBeLessThan(14.1);
    await age('sessions', token, 3);
    await withPlatform(tx => findSession(tx, token));
    expect((await daysLeft('sessions', token)).days).toBeLessThan(3.1);
  });
});

describe('manter conectado: cliente', () => {
  it('lembrada dura 180 dias e se renova; sem lembrar dura 12 horas', async () => {
    const id = await withPlatform(tx => registerCustomer(tx, { name: 'Cliente Lembrar', email: `cli-${uid()}@teste.test`, phone: '11977776666', password: 'senha-forte-123', aceite: '1' } as never, {}));
    const longa = await withPlatform(tx => createCustomerSession(tx, id, 'teste'));
    expect((await daysLeft('customer_sessions', longa)).days).toBeGreaterThan(179);
    await age('customer_sessions', longa, 5);
    expect(await withPlatform(tx => findCustomerSession(tx, longa))).not.toBeNull();
    expect((await daysLeft('customer_sessions', longa)).days).toBeGreaterThan(179);
    const curta = await withPlatform(tx => createCustomerSession(tx, id, 'teste', false));
    expect((await daysLeft('customer_sessions', curta)).days).toBeLessThan(0.6);
  });
});
