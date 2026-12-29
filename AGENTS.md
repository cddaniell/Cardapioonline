# Regras do projeto para agentes (Claude Code, Codex e outros)

Leia também ARCHITECTURE.md, DATABASE.md e SECURITY.md antes de mudanças estruturais.

## Idioma
- Interface, mensagens, documentação e commits em português do Brasil. Nomes de código (variáveis, tabelas) em inglês.

## Regras invioláveis
1. **Tenant vem da sessão.** Use `requireTenant()`; nunca aceite `tenant_id` do navegador como prova de acesso.
2. **Toda consulta a dados de estabelecimento roda em `withTenant(access.tenantId, ...)`.** `withPlatform` só para auth, superadmin, criação de tenant e leitura de campos públicos.
3. **Toda tabela nova com dados de estabelecimento** tem `tenant_id`, RLS com `ENABLE` + `FORCE` + política `tenant_isolation`, índice por `tenant_id`, e FK composta `(store_id, tenant_id)` se pertencer a uma loja. Adicione um teste de acesso cruzado.
4. **Autorização no servidor**: `requirePermission` e `requireFeature`/`requireWithinLimit` em toda Server Action e rota. Esconder botão não é autorização.
5. **Valores do navegador não são confiáveis**: preços, totais, descontos e estoque são recalculados no servidor.
6. **Dinheiro em centavos inteiros.** Datas em `timestamptz`.
7. **Migrations são imutáveis** depois de aplicadas. Crie uma nova.
8. **Ações sensíveis vão para `audit()`** sem dados pessoais desnecessários.
9. **Nada de dados falsos apresentados como reais**, botões sem função ou integração simulada. Módulo futuro aparece desabilitado com a fase.
10. **Segredos só em variáveis de ambiente.** Nunca em código cliente nem em commits.

## Voz oficial (regra do proprietário, 25/12/2026)

- Toda narração da NextMenu, de qualquer vídeo, anúncio ou áudio, usa **uma só voz**: `nextmenu`, o "Homem comercial 1" (Google Gemini TTS, voz `pt-br-commercial-4`, modelo `gemini-3.8-flash-tts`), definida em `video-studio/audio/vozes.json`.
- Não ofereça, teste nem troque por outra voz ou modelo, nem como reserva ou variação A/B. Só o proprietário muda esta regra.
- Se a voz não estiver disponível (limite do dia, chave, rede), pare a narração, avise e espere. Não entregue com outra voz.
- Amostra aprovada: `video-studio/interface/vozes/nextmenu.m4a`. Mantenha o som sem equalização nem compressão.

## Vídeos por categoria (regra do proprietário, 27/12/2026)

- Cada vídeo de divulgação fala com **um ramo** (pizzaria, hamburgueria, açaíteria, marmitaria, cafeteria/doceria), para o dono se reconhecer. O próximo vídeo usa outro ramo, em rodízio.
- Gancho, falas, cardápio, cores e banner são do ramo. Não mostre comida de outro ramo.
- Lojas de demonstração em `video-studio/capturas/lojas/lojas.ts`; roteiros em `video-studio/briefings/cat-*.json`; a pizzaria usa o modelo Lou Pizza (`c6-loupizza.json`). Cardápio no tema escuro.
- Ramo novo precisa de ilustração própria antes. Nome, clientes e valores são de demonstração, com o aviso na tela.

## Comandos
- `npm run dev` · `npm run build` · `npm run typecheck`
- `npm test` (precisa de `TEST_DATABASE_URL` com "test" no nome; o schema é recriado)
- `npm run test:e2e` (precisa do app rodando; ver README)
- `npm run db:migrate` · `npm run db:seed` (só desenvolvimento) · `npm run admin:promote -- email`

## Padrões
- Server Actions em `actions.ts` com `'use server'`, envolvidas por `runAction()`; validação com Zod em `src/lib/validation.ts`.
- Regras de negócio em `src/server/<dominio>/service.ts`, recebendo `tx`, testáveis sem Next.
- Componentes de UI em `src/components/ui`; tokens em `src/app/globals.css`.
- Antes de concluir: `npm run typecheck && npm test && npm run build`.
