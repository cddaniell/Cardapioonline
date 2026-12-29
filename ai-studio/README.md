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

## Painel (versão 2)
    python3 studio.py

Abre em http://127.0.0.1:8765. O painel desta pasta foi ampliado a partir do
pacote v1.0. Áreas:

- **Equipe:** pede a produção. "Imagem ou carrossel" e "Vídeo" passam pelo
  redator, pela auditoria (se ela pedir correção, o texto volta uma vez) e saem
  prontos. "Editar um vídeo que eu gravei" corta silêncios, põe em 9:16,
  legenda, coloca a marca e acerta o volume. Os fluxos de texto do v1.0 continuam.
- **Conteúdos:** revisar, corrigir, aprovar, agendar e baixar. Mudou o texto, a
  aprovação cai e precisa ser dada de novo.
- **Agenda:** publica no horário só o que foi aprovado. Atrasou mais de 6 horas
  (Studio desligado), não publica sozinho.
- **WhatsApp:** conversas, etapa de venda e sugestão de resposta. Só responde
  quem chamou, em até 24 horas, com clique seu. Quem pede para parar é bloqueado.
- **Memória:** fatos e ajustes que vão junto em toda tarefa. Os preços vêm do
  código do site (`src/lib/monthly-pricing.ts`).
- **Conexões:** o que está ligado e como ligar o resto.

Para vídeo e legendas é preciso preparar o estúdio uma vez: `bash
../video-studio/instalar.sh`. Toda narração usa a voz oficial `nextmenu`; se ela
não estiver disponível, a tarefa para e avisa.

## Chaves
Copie `.env.example` para `.env`. Nunca mande chaves pelo Git ou pelo chat.
A OpenAI é opcional e paga: só roda quando a opção é marcada, com limite mensal
de usos (`OPENAI_LIMITE_MES`). Defina também um limite de gasto na conta deles.

## Na nuvem, 24 horas
Guia em `nuvem/README.md`.

## Dados e segurança
- Tudo fica em `data/` (banco SQLite, mídias e a chave renovada do Instagram).
  Fora do Git. Backup: pare o painel e copie a pasta. Não abra dois painéis
  sobre a mesma pasta.
- Fora do computador, o painel exige senha de 12 caracteres ou mais e HTTPS.
- Os agentes rodam sem ferramentas, sem MCP e sem ver as chaves.
- Se o Instagram ou o WhatsApp não confirmar um envio, o Studio não repete às
  cegas: consulta a situação ou pede que você confira.
- As legendas são transcritas por programa e podem errar palavras. Confira antes
  de aprovar.

## Testes
    python3 -m unittest discover -s testes

Usam uma Meta de mentira, local, e uma pasta temporária. Nada sai para a internet.

## Referências oficiais
https://code.claude.com/docs/en/sub-agents
https://code.claude.com/docs/en/skills
https://code.claude.com/docs/en/cli-reference
https://developers.openai.com/api/docs/
https://developers.facebook.com/documentation/instagram-platform/
https://developers.facebook.com/documentation/business-messaging/whatsapp/

## Vídeos por categoria
Cada vídeo novo fala com um ramo e o painel alterna sozinho: pizzaria, hamburgueria, açaíteria, marmitaria e cafeteria. Para escolher, cite o ramo no objetivo (ex.: "vídeo para açaíteria sobre estoque").
