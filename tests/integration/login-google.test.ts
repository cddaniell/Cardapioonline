import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform } from '@/server/db';
import { registerUser } from '@/server/auth/service';
import { checkCustomerCredentials, createCustomerSession, deleteCustomerAccount, findCustomerSession, registerCustomer } from '@/server/customers/account';
import { createGoogleCustomer, createGoogleOwner, resolveGoogleCustomer, resolveGoogleOwner } from '@/server/auth/google-accounts';
import { openPending, sealPending } from '@/server/auth/google';

const uid = () => randomUUID().slice(0, 8);
const mail = (l: string) => `${l}-${uid()}@google.test`;
const sub = () => `g-${randomUUID()}`;
const owner = (email: string) => withPlatform(tx => registerUser(tx, { fullName: 'Dono Teste', email, phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' }));

describe('login com Google: painel da loja', () => {
  it('e-mail sem conta pede o cadastro; depois do cadastro entra direto', async () => {
    const g = { sub: sub(), email: mail('novo') };
    expect(await withPlatform(tx => resolveGoogleOwner(tx, g))).toEqual({ kind: 'novo' });
    const id = await withPlatform(tx => createGoogleOwner(tx, g, { fullName: 'Dona Google', phone: '11988887777', whatsapp: '11988887777' }, {}));
    const [u] = await withPlatform(tx => tx`SELECT google_subject, email_verified_at, terms_version FROM users WHERE id = ${id}`);
    expect(u.google_subject).toBe(g.sub);
    expect(u.email_verified_at).not.toBeNull();
    expect(u.terms_version).toBeTruthy();
    expect(await withPlatform(tx => resolveGoogleOwner(tx, g))).toEqual({ kind: 'login', id });
  });

  it('conta com e-mail confirmado liga sozinha; sem confirmação pede a senha', async () => {
    const email = mail('confirmado');
    const id = await owner(email);
    const g = { sub: sub(), email: email.toUpperCase() };
    expect(await withPlatform(tx => resolveGoogleOwner(tx, g))).toEqual({ kind: 'vincular' });
    await withPlatform(tx => tx`UPDATE users SET email_verified_at = now() WHERE id = ${id}`);
    expect(await withPlatform(tx => resolveGoogleOwner(tx, g))).toEqual({ kind: 'login', id });
    // Outro Google com o mesmo e-mail não entra.
    expect(await withPlatform(tx => resolveGoogleOwner(tx, { sub: sub(), email }))).toEqual({ kind: 'outra' });
  });

  it('administrador e conta bloqueada não entram pelo Google', async () => {
    const adminEmail = mail('admin');
    const admin = await owner(adminEmail);
    await withPlatform(tx => tx`UPDATE users SET platform_role = 'superadmin', email_verified_at = now() WHERE id = ${admin}`);
    expect(await withPlatform(tx => resolveGoogleOwner(tx, { sub: sub(), email: adminEmail }))).toEqual({ kind: 'admin' });
    const blockedEmail = mail('bloq');
    const blocked = await owner(blockedEmail);
    await withPlatform(tx => tx`UPDATE users SET status = 'bloqueado', email_verified_at = now() WHERE id = ${blocked}`);
    expect(await withPlatform(tx => resolveGoogleOwner(tx, { sub: sub(), email: blockedEmail }))).toEqual({ kind: 'bloqueado' });
  });
});

describe('login com Google: cliente', () => {
  it('cliente novo: conta sem senha, com aceite dos termos; exclui sem senha', async () => {
    const g = { sub: sub(), email: mail('cli') };
    expect(await withPlatform(tx => resolveGoogleCustomer(tx, g))).toEqual({ kind: 'novo' });
    const id = await withPlatform(tx => createGoogleCustomer(tx, g, { name: 'Joana', phone: '11977776666' }, { ip: '127.0.0.1' }));
    const [a] = await withPlatform(tx => tx`SELECT password_hash, terms_version FROM customer_accounts WHERE id = ${id}`);
    expect(a.password_hash).toBeNull();
    expect(a.terms_version).toBeTruthy();
    const [acc] = await withPlatform(tx => tx`SELECT count(*)::int AS n FROM customer_term_acceptances WHERE account_id = ${id}`);
    expect(acc.n).toBe(1);
    expect(await withPlatform(tx => resolveGoogleCustomer(tx, g))).toEqual({ kind: 'login', id });
    await withPlatform(tx => deleteCustomerAccount(tx, id, ''));
    expect(await withPlatform(tx => resolveGoogleCustomer(tx, g))).toEqual({ kind: 'novo' });
  });

  it('conta antiga com o mesmo e-mail: liga, apaga a senha e derruba as sessões', async () => {
    const email = mail('antiga');
    const id = await withPlatform(tx => registerCustomer(tx, { name: 'Quem criou', email, phone: '11966665555', password: 'senha-forte-123' }, {}));
    const token = await withPlatform(tx => createCustomerSession(tx, id));
    const g = { sub: sub(), email };
    expect(await withPlatform(tx => resolveGoogleCustomer(tx, g))).toEqual({ kind: 'login', id });
    expect(await withPlatform(tx => findCustomerSession(tx, token))).toBeNull();
    expect(await withPlatform(tx => checkCustomerCredentials(tx, email, 'senha-forte-123'))).toBeNull();
    expect(await withPlatform(tx => resolveGoogleCustomer(tx, { sub: sub(), email }))).toEqual({ kind: 'outra' });
    // Com senha de novo (Esqueci a senha), a exclusão volta a pedir a senha.
    await withPlatform(tx => tx`UPDATE customer_accounts SET password_hash = (SELECT password_hash FROM users LIMIT 1) WHERE id = ${id}`);
    await expect(withPlatform(tx => deleteCustomerAccount(tx, id, 'errada'))).rejects.toThrow('A senha não confere');
  });

  it('cadastro pendente: cifrado, do tipo certo e com prazo', () => {
    const raw = sealPending({ kind: 'cliente', sub: 'abc', email: 'a@b.test', name: 'Ana', back: '/loja/x/finalizar' });
    expect(raw).not.toContain('a@b.test');
    expect(openPending(raw, 'cliente')?.back).toBe('/loja/x/finalizar');
    expect(openPending(raw, 'loja')).toBeNull();
    expect(openPending(raw.slice(0, -4) + 'AAAA', 'cliente')).toBeNull();
    expect(openPending(undefined, 'cliente')).toBeNull();
  });
});
