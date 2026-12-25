# Narração

Kokoro-82M (Apache 2.0) no próprio computador, sem custo por uso. As três vozes são do modelo, não são cópia de pessoa real.

| Voz | Uso |
|---|---|
| `alex` | Padrão comercial, masculina |
| `dora` | Educativo e tutorial, feminina |
| `santa` | Outra opção masculina, quase no mesmo tom |

| Estilo | Velocidade | Uso |
|---|---|---|
| `publicitario` | 1,18 | Gancho e chamada |
| `comercial` | 1,10 | Miolo de anúncio |
| `natural` | 1,02 | Tutorial, dica |
| `institucional` | 0,96 | Marca, 60 s |

- Amostras das 12 combinações: botão "Ouvir a voz" na interface.
- Por cena: `voz`, `estilo`, `velocidade`, `intensidade` (dB), `[pausa 0.3]` no texto.
- Pronúncia: `video-studio/audio/pronuncia.json`. Já tem NextMenu, WhatsApp e Pix.
- Se a fala não cabe, a produção acelera até 1,32 e, se ainda não couber, alonga a cena. O ajuste sai em `conferencia.md`. Melhor cortar palavra do que acelerar.
- Gravação própria: WAV no campo `arquivo` da cena, caminho a partir de `video-studio/` (ex.: `public/envios/fala.wav`). Passa por corte de grave, redução de ruído, compressão e nivelamento. Escreva também o texto em `fala`, para a legenda.
- Evite abrir frase com "lotou": o modelo engole o começo da palavra.
- Não clone voz de ninguém sem autorização por escrito.
