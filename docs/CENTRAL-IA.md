# Central de IA (NextMenu AI Command Center)

Equipe de 17 agentes de marketing e vendas da própria NextMenu, em **Admin → Central de IA**. Só superadministrador com MFA entra. Nenhuma loja lê esses dados.

## Situação (24/12/2026)

| Parte | Situação |
|---|---|
| 17 agentes, fila, conversa entre Claude e OpenAI, auditoria, memória com versões | Pronto. Testado com servidores falsos das duas APIs. **Falta testar com as chaves reais** |
| Calendário, CRM em etapas, origem das contas (UTM), resultados | Pronto |
| Limites de gasto, modo de teste, quatro níveis, botão Parar tudo | Pronto |
| Execução com o computador desligado | Rota pronta. Falta criar o agendador |
| Instagram, WhatsApp da NextMenu, Meta Ads, Google Analytics, Search Console | Não construído. Aparece como indisponível |
| Criação de imagem e vídeo | Não construído. Os agentes entregam texto, roteiro e direção visual |

## Como uma tarefa anda

1. O especialista escreve a proposta (Claude).
2. O diretor de inteligência critica e dá nota (OpenAI).
3. O diretor geral escreve a versão final (Claude).
4. Nota abaixo de 7 abre **uma** rodada extra de crítica.
5. O auditor confere (OpenAI). Uma conferência por código barra preço, teste grátis, promessa e link errados.
6. Vale a menor nota entre revisor e auditor. Você aprova, edita ou rejeita.
7. Post aprovado vira rascunho no calendário, com link rastreável.

Cada etapa é gravada. Se o servidor cair, ela volta depois de 3 minutos, e o que já foi feito não é refeito. Uma etapa roda por vez em toda a plataforma.

## Ligar o modo real

As chaves são cobradas à parte das assinaturas do Claude e do ChatGPT. **Não cole chave no chat nem em arquivo.**

1. Crie as chaves em platform.claude.com e platform.openai.com. Defina um limite de gasto mensal em cada conta.
2. No Cloud Shell, no projeto `cardapio-onlinee`:
   ```sh
   firebase apphosting:secrets:set ANTHROPIC_API_KEY --project cardapio-onlinee
   firebase apphosting:secrets:set OPENAI_API_KEY --project cardapio-onlinee
   ```
   Cole a chave quando ele pedir e libere o acesso ao backend `cardapio`.
3. No `apphosting.yaml`, em `env`, acrescente (só depois do passo 2, senão a publicação falha):
   ```yaml
     - variable: ANTHROPIC_API_KEY
       secret: ANTHROPIC_API_KEY
       availability: [RUNTIME]
     - variable: OPENAI_API_KEY
       secret: OPENAI_API_KEY
       availability: [RUNTIME]
   ```
   `ANTHROPIC_API_KEY` também libera a IA do robô do WhatsApp para as lojas que a ligarem.
4. Publique e, em **Regras da equipe**, troque para o modo real. Comece no nível 1.

## Agendador

Sem ele, as tarefas andam pelo botão **Executar**. Para andar sozinho, crie o segredo `CENTRAL_IA_JOB_TOKEN` (32 caracteres ou mais, `openssl rand -hex 32`) do mesmo jeito e agende um POST a cada 5 minutos para `/api/tarefas/central-ia`, com o cabeçalho `Authorization: Bearer <segredo>`. O Google Cloud Scheduler serve. Confira o preço antes.

## Custos

Preços por milhão de tokens (entrada / saída), conferidos em 24/12/2026 para a OpenAI; os da Anthropic são os de `src/lib/ai-cost.ts`.

| Uso | Claude | OpenAI |
|---|---|---|
| Dia a dia | `claude-haiku-5-5` US$ 0,10 / 0,50 | `gpt-6-luna` US$ 0,10 / 0,50 |
| Campanha e análise | `claude-sonnet-5-6` US$ 2 / 10 | `gpt-6.2-sol` US$ 2 / 10 |

Estimativa com 3 mil tokens de entrada e mil de saída por etapa: **cerca de US$ 0,003 por post** e **US$ 0,05 por campanha**. O valor real aparece em cada tarefa. Limites iniciais: US$ 0,50 por dia e US$ 5 por mês. O limite é conferido antes de cada etapa, então a última pode passar um pouco. Chamada que cai por tempo esgotado pode ser cobrada pelo provedor sem aparecer aqui: por isso o limite na conta do provedor também importa.

Modelos podem ser trocados por `CENTRAL_IA_CLAUDE_ECONOMICO`, `CENTRAL_IA_CLAUDE_AVANCADO`, `CENTRAL_IA_OPENAI_ECONOMICO` e `CENTRAL_IA_OPENAI_AVANCADO`. Só vale modelo com preço cadastrado em `src/lib/ai-cost.ts`; outro nome é ignorado.

## Níveis de autonomia

1. Tudo espera aprovação. 2. Análise interna aprovada pelo auditor é concluída sozinha. 3. Cria a revisão semanal do funil. 4. Cria também três sugestões de post por semana.

Em todos os níveis, publicar, enviar mensagem, mudar preço, cobrar e anunciar dependem de uma pessoa. Os agentes não têm ferramenta para nada disso.

## Privacidade e segurança

- Nome, telefone e Instagram do interessado ficam só no Comercial. A IA recebe estabelecimento, segmento, cidade e etapa. E-mail, telefone e CPF escritos no pedido são removidos antes. Nome de pessoa escrito no pedido **não** é detectado: não escreva.
- Mensagem só é preparada para quem autorizou contato. "Pediu para não receber" cancela o que estava na fila. Há exclusão definitiva.
- Texto de fora vai marcado como material, e a saída tem formato fixo. Mesmo se um modelo for enganado, ele só consegue entregar texto para aprovação.
- A OpenAI recebe `store: false`. O raciocínio interno dos modelos não é gravado.
- A origem da conta usa os parâmetros do link, sem cookie.
- Antes do primeiro contato real, revise a política de privacidade para citar interessados comerciais, OpenAI e origem do cadastro.

## Mudar um agente

Edite `src/lib/central-ia/agents.ts`, rode `npm run agentes:gerar` e os testes. Os arquivos em `.claude/agents/` são gerados e servem para usar a mesma equipe no Claude Code. As skills ficam em `.claude/skills/` (equipe, conteúdo, vendas e dados).

## Ferramentas avaliadas

Entrou só o SDK oficial `openai` (Apache-2.0). LangGraph, CrewAI, OpenAI Agents SDK, n8n e filas externas ficaram de fora: o fluxo tem quatro etapas fixas e o PostgreSQL já faz a fila. Remotion e FFmpeg ficam para quando houver produção de vídeo.

## Reverter

Reverta o código. As tabelas da migration 0042 são novas e podem ficar no banco sem efeito. O botão **Parar tudo** interrompe as próximas etapas sem precisar publicar.
