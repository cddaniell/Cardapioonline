# Ferramentas e por que estas

| Função | Escolhida | Licença | Observação |
|---|---|---|---|
| Animação e render | Remotion 4 | Própria | **Grátis até 3 pessoas na empresa. Acima disso, paga** |
| Edição, som e exportação | FFmpeg | LGPL/GPL | Corte, legenda embutida, volume |
| Locutor principal | Chatterbox pt-BR | MIT | Ambiente Python separado |
| Reserva 1 | Piper, voz Faber | CC0 | Leve, sem internet |
| Reserva 2 | Kokoro | Apache 2.0 | Vozes Alex, Dora e Santa |
| Legenda e conferência da voz | Faster Whisper small | MIT | |
| Gravação do sistema | Playwright | Apache 2.0 | |
| Trilha e efeitos | Sintetizados em `audio/trilha.py` | Próprios | Sem música de terceiros |

## Avaliadas e deixadas de fora

- **Qwen3-TTS 1.7B** (Apache 2.0): sem placa de vídeo fica lento, e as vozes testadas saíram agudas e com palavras trocadas. Reavaliar num computador com GPU.
- **MoviePy, Whisper da OpenAI, GSAP, Motion**: repetem o que FFmpeg, Faster Whisper e Remotion já fazem.
- **Manim, Blender, OpenCV**: bons para matemática, 3D e visão computacional. Nada aqui precisa deles.
- **TTSMaker**: site externo, sem garantia de uso contínuo. Desnecessário.
- **Supertonic**: a licença obriga a avisar que a voz é de máquina e ele engolia sílabas.
