# Quando algo falhar

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| "Chatterbox falhou, usando a reserva" | Pouca memória ou modelo ausente | Feche programas e rode de novo, ou aceite a voz Faber. O vídeo sai mesmo assim |
| "sem tentativa clara" | Frase longa ou palavra difícil | Encurte a frase. Palavra estranha: escreva como soa em `audio/pronuncia-falada.json` |
| Narração dezenas de vezes mais lenta | Dois processos pesados juntos | Não renderize enquanto narra. O motor já espera a vez de outro igual |
| "fala não cabia" | Cena com duração fixa curta | Apague `duracao` da cena para ela seguir a voz |
| Fidelidade abaixo de 0,85 no vídeo pronto | Trilha alta ou fala ruim | Baixe `trilha.volume` ou regrave a fala |
| TEXTO-CORTADO | Título comprido | Encurte o título. Confira também no quadrado e no YouTube |
| Gravação congela no fim | Cena maior que a gravação | Baixe `vel` ou comece antes, com `de` |
| Erro 429 ao baixar modelo | Limite do Hugging Face | Espere um minuto e rode o mesmo comando |
| "no space left on device" | Disco cheio | Apague `video-studio/out/` e `video-studio/audio/modelos/tentativas/`. As duas se refazem |
| Capturas não sobem | PostgreSQL ausente ou porta ocupada | Instale o PostgreSQL. Portas 5545 e 3105 precisam estar livres |
| Chromium não abre | Navegador do Remotion ausente | `npx remotion browser ensure`, ou aponte `REMOTION_BROWSER` |

Nunca resolva apagando `producoes/`, `originais/` ou `briefings/`: são os trabalhos prontos.
