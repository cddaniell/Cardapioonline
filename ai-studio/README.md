# Next Menu AI Studio — v1.0

Agência local de marketing, com 16 subagentes Claude Code e revisão opcional
por OpenAI (total: 17 especialidades). O visual e a arquitetura foram criados
para a Next Menu. Nenhum código ou personagem de terceiros foi copiado.

## Requisitos
- Python 3.10+ (sem dependências externas para o painel).
- Claude Code CLI instalado e autenticado conforme https://code.claude.com/docs/en/overview .
- Internet, conta e limite de uso suficientes para as chamadas aos modelos.
- Windows: use PowerShell e o comando `py -3` no lugar de `python3`, se necessário.

## Instalação no Claude Code (Windows, macOS ou Linux)
Extraia o ZIP. Abra o terminal na pasta **NextMenu_AI_Studio**.
Para instalar os agentes e o comando no projeto existente:

    python3 install.py --project "/caminho/para/Cardapioonline"

No Windows:

    py -3 install.py --project "C:\Projetos\Cardapioonline"

O instalador preserva todos os arquivos existentes, inclusive se houver nomes
iguais. Use uma nova sessão do Claude Code na pasta do projeto:

    claude

No Claude digite:

    /next-marketing Crie uma campanha de 30 dias para captar restaurantes

Você pode usar o comando nativo /agents para visualizar as definições (em
versões que o disponibilizam). A skill orienta a delegação real conforme o
recurso da CLI. Em ambiente interativo, você também pode solicitar explicitamente
uma equipe de agentes quando a funcionalidade estiver disponível. Agent Teams
é experimental e usa mais tokens; não é necessário para operar este pacote.

## Painel visual local
Na pasta extraída:

    python3 studio.py

No Windows: `py -3 studio.py`. Abra http://127.0.0.1:8765 se o navegador não
abrir automaticamente. Se a porta estiver ocupada, use `--port 8766`.

Preencha o briefing de cinco perguntas, selecione um fluxo ou especialista e
inicie uma tarefa. A fila executa etapas sequenciais reais com Claude Code,
registra resultados e erros e permite aprovar, solicitar ajustes, exportar e
interromper. Ao solicitar ajustes, crie nova tarefa com as observações.
O painel usa os agentes dentro da pasta extraída, independente do projeto
escolhido na instalação. Os jobs do painel não leem o seu repositório; forneça
informações verificadas no briefing. Para trabalhar com arquivos reais do
projeto, use /next-marketing diretamente no Claude Code.

## Revisão OpenAI (opcional)
Crie uma chave no painel oficial https://platform.openai.com/api-keys e
escolha um modelo compatível com Responses API disponível para sua conta.
Defina OPENAI_API_KEY e OPENAI_MODEL no ambiente do processo (use o
gerenciador de segredos do seu sistema; não cole chave no chat ou no Git).
Reinicie o painel. Marque a caixa de revisão OpenAI somente quando autorizar
o envio dos dados do briefing e entregas anteriores. O modelo OpenAI revisa
o trabalho Claude; a auditoria Claude recebe a revisão e consolida a entrega.
As APIs são cobradas de forma separada. Não há necessidade de chave OpenAI
para a execução somente pelo Claude. Nenhuma API paga é acionada na instalação.

## Limites reais da edição
- O painel gera entregas de texto: planejamento, roteiros, carrossel estruturado,
  planos de gravação e edição, campanhas e revisão. Não renderiza vídeos,
  artes ou páginas automaticamente; a skill interativa pode orientar o Claude
  a produzir arquivos quando as ferramentas e permissões necessárias existirem.
- Não conecta Instagram/WhatsApp e não publica nem envia DMs. Aprovação é
  registro interno. Integração futura deve usar OAuth, APIs oficiais Meta e
  permissões adequadas. Não automatize a sessão pessoal do Instagram.
- Uma tarefa por vez; etapas sequenciais, sem gastar com 17 instâncias abertas.
  O painel não avalia saldo, nem impõe teto financeiro global; as chamadas
  Claude possuem timeout de cinco minutos e OpenAI de 90 segundos. A interrupção
  de chamada OpenAI aguarda a resposta ou timeout. Custos Claude, se reportados,
  são estimativas da CLI, não valores de faturamento confirmados.
- O painel detecta a presença da CLI, não confirma autenticação. Erros reais
  aparecem na execução. OPENAI configurada significa variáveis presentes,
  não credenciais validadas.
- O painel é local; não exponha a porta publicamente. Não há autenticação
  multiusuário, HTTPS remoto, hospedagem 24h, agendamento, CRM ou relatórios
  externos nesta versão. Fechar o serviço encerra a operação local.
- Não é uma cópia nem auditoria de funcionamento do produto do vídeo.

## Dados e segurança
A pasta data/ guarda briefing e histórico em JSON, sem credenciais. O painel
faz chamadas de texto à CLI com ferramentas integradas desabilitadas e
configuração MCP vazia. A instalação interativa respeita as permissões do
Claude. Não inclua informações confidenciais no briefing. As execuções
anteriormente interrompidas são identificadas na reinicialização.
Mantenha data/ fora do Git. Para backup, pare o painel e copie data/.
Não execute dois painéis sobre a mesma pasta de dados ao mesmo tempo.
Para desinstalar as definições, remova apenas os arquivos nextmenu-*.md
adicionados e .claude/skills/next-marketing/SKILL.md no seu projeto;
preserve alterações próprias e arquivos preexistentes.

## Referências oficiais
https://code.claude.com/docs/en/sub-agents
https://code.claude.com/docs/en/skills
https://code.claude.com/docs/en/cli-reference
https://developers.openai.com/api/docs/
https://developers.facebook.com/documentation/instagram-platform/
