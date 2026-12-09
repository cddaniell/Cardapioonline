/** Slugs reservados para rotas e termos da plataforma. */
export const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'dashboard', 'painel', 'login', 'logout', 'cadastro', 'planos', 'precos', 'funcionalidades',
  'termos', 'privacidade', 'suporte', 'ajuda', 'loja', 'lojas', 'acompanhar', 'checkout', 'static', 'www',
  'cardapio', 'blog', 'status', 'contato', 'sobre', 'novo', 'nova', 'config', 'configuracoes',
]);

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/;

export function slugify(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-').slice(0, 50).replace(/-+$/, '');
}

export function slugProblem(slug: string): string | null {
  if (!SLUG_PATTERN.test(slug)) return 'Use de 3 a 50 caracteres: letras minúsculas, números e hífens, sem hífen no início ou no fim.';
  if (slug.includes('--')) return 'Não use hífens seguidos.';
  if (RESERVED_SLUGS.has(slug)) return 'Este endereço é reservado. Escolha outro.';
  return null;
}
