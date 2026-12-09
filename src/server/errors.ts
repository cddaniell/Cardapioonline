/** Erro de negócio com mensagem segura para mostrar ao usuário. */
export class AppError extends Error {
  constructor(public code: 'nao_autenticado' | 'proibido' | 'nao_encontrado' | 'invalido' | 'conflito' | 'limite' | 'recurso_indisponivel', message: string) {
    super(message);
  }
}
export const forbidden = (msg = 'Você não tem permissão para esta ação.') => new AppError('proibido', msg);
