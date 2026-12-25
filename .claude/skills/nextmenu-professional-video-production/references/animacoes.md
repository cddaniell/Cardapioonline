# Biblioteca de animações

Tudo em `video-studio/src/`. As medidas usam `u` (1 em 1080 px), então valem em qualquer formato.

- `anim/ambiente.tsx`: `Ambiente` (luz, piso em perspectiva, partículas), `Acabamento` (grão e vinheta).
- `anim/texto.tsx`: `TextoCinetico` (palavra por palavra, com desfoque), `Contador`.
- `anim/aparelhos.tsx`: `Celular` (troca de tela, rolagem, toque), `Painel` (pedaço de tela em vidro), `Notebook` (abre e aproxima). `Painel` e `Notebook` aceitam vídeo.
- `anim/elementos.tsx`: `IconeSino`, `IconeCerto`, `IconeX`, `Balao`, `Etiqueta`, `BotaoCTA`, `LogoRevelado`.
- `anim/legendas.tsx`: `Legendas` e `blocos` (a mesma divisão vai para o SRT).
- `remocn/light-leak.tsx`: `VazamentoDeLuz`, adaptado da Remocn (MIT).
- `cenas/dinamica.tsx`: `gritos` (pergunta e resposta em letra gigante, com letreiro correndo atrás) e `gravacao` (gravação real em celular, janela de computador ou os dois juntos, com câmera e som no instante do toque).
- `cenas/`: as 16 cenas prontas. `Video.tsx` junta cenas, cortes, efeitos e trilha.
- `tema.ts`: cores, formatos, áreas seguras, curvas `EASE`, `vai()` para interpolar em segundos.
- `Fiscal.tsx`: durante a renderização, avisa se um elemento com `data-texto` saiu do quadro.

Para criar uma cena: adicione o tipo em `tipos.ts`, o componente em `cenas/`, o registro em `Video.tsx` e um exemplo em `modelos/`.
