# Regras de edição

## Cortes e trilha

- A trilha é composta por `audio/trilha.py` para a duração exata, sem amostra de terceiros. A 120 BPM a batida cai a cada 0,5 s: prefira cortes em múltiplos de 0,5.
- Energia: 1 pulso, 2 tensão, 3 batida, 4 pico, 5 respiro, 6 acorde final.
- `trilha.clima`: `animado` para anúncio, `tensao` para problema.
- Efeito sonoro acompanha algo que se vê. Um por ação.
- A trilha cai pela metade sob a voz e volta nas pausas.

## Legendas

- O texto vem do roteiro. O tempo vem do Whisper.
- Até 25 letras por bloco, quebrando na pontuação. Artigo e preposição não ficam sozinhos no fim.
- `grande` no gancho, `normal` no resto, `nao` quando o texto da cena já é a fala.
- Número em algarismo: "14 dias".

## Leitura

- Título com até 4 palavras. Cada tela fica ao menos 1 segundo parada na frente.
- Recorte a tela no que importa. Texto do sistema menor que 24 px no quadro final não é lido.
- Mantenha o aviso de dados de demonstração nas cenas com tela.
