# Quando algo falhar

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| "Acabou o limite grátis de hoje" | 10 pedidos por dia | Espere as horas indicadas. Não troque de voz nem ative cobrança |
| "Chave do Google ausente ou recusada" | Segredo errado | Ambiente `cardapioonline`, Segredos de rede: tipo Bearer, cabeçalho `x-goog-api-key`, prefixo vazio |
| "Google ocupado (503)" | Pico de uso | O motor tenta 5 vezes. Se falhar, rode de novo mais tarde |
| "pouco clara" | Frase longa ou palavra difícil | Encurte a frase. Palavra estranha: escreva como soa em `audio/pronuncia-falada.json` |
| "fala não cabia" | Cena com duração fixa curta | Apague `duracao` da cena para ela seguir a voz |
| Fidelidade abaixo de 0,85 no vídeo pronto | Trilha alta ou fala ruim | Baixe `trilha.volume` ou regrave a fala |
| TEXTO-CORTADO | Título comprido | Encurte o título. Confira também no quadrado e no YouTube |
| Gravação congela no fim | Cena maior que a gravação | Baixe `vel` ou comece antes, com `de` |
| Erro 429 ao baixar modelo | Limite do Hugging Face | Espere um minuto e rode o mesmo comando |
| "no space left on device" | Disco cheio | Apague `video-studio/out/`. Ela se refaz |
| Capturas não sobem | PostgreSQL ausente ou porta ocupada | Instale o PostgreSQL. Portas 5545 e 3105 precisam estar livres |
| Chromium não abre | Navegador do Remotion ausente | `npx remotion browser ensure`, ou aponte `REMOTION_BROWSER` |

Nunca resolva apagando `audio/narracoes/`, `producoes/`, `originais/` ou `briefings/`: são os trabalhos prontos.
