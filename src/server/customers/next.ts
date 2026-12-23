import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { withPlatform } from '../db';
import { CUSTOMER_SESSION_DAYS, findCustomerSession, type CustomerSession } from './account';

const isProd = process.env.NODE_ENV === 'production';
/** Cookie próprio do cliente, separado do cookie do painel (__Host-: só HTTPS, sem subdomínios). */
export const CUSTOMER_COOKIE = isProd ? '__Host-cliente' : 'cliente';

export async function setCustomerCookie(token: string) {
  (await cookies()).set(CUSTOMER_COOKIE, token, {
    httpOnly: true, secure: isProd, sameSite: 'lax', path: '/', maxAge: CUSTOMER_SESSION_DAYS * 86_400,
  });
}

export async function clearCustomerCookie() {
  (await cookies()).delete(CUSTOMER_COOKIE);
}

export const currentCustomer = cache(async (): Promise<CustomerSession | null> => {
  const token = (await cookies()).get(CUSTOMER_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  return withPlatform(tx => findCustomerSession(tx, token));
});
