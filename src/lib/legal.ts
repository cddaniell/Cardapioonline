/**
 * Versão dos termos de uso e da política de privacidade. Ao mudar o texto de forma relevante,
 * troque a versão: quem já tem conta precisa aceitar de novo antes de usar o painel.
 */
export const TERMS_VERSION = '2026-12-23';
export const TERMS_UPDATED_LABEL = '23 de dezembro de 2026';

/**
 * Versão dos termos de uso do cliente (quem faz pedido). Ao mudar o texto de forma relevante, troque
 * a versão: o cliente aceita de novo antes do próximo pedido.
 */
export const CUSTOMER_TERMS_VERSION = '2026-12-23';
export const CUSTOMER_TERMS_UPDATED_LABEL = '23 de dezembro de 2026';

/** Volta segura depois de entrar ou criar a conta: só páginas do próprio site (evita redirecionamento aberto). */
export function safeReturnPath(v: unknown): string {
  if (typeof v !== 'string') return '/conta';
  return /^\/(loja\/[a-z0-9-]{3,50}(\/finalizar)?|conta)$/.test(v) ? v : '/conta';
}
