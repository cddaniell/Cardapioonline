---
name: nextmenu-video-marketing
description: Produz vídeos profissionais da NextMenu (Reels, Stories, TikTok, Shorts, feed e YouTube) com narração em português, telas reais, legendas e trilha original. Use quando o usuário pedir vídeo, reel, anúncio em vídeo, tutorial gravado, capa de vídeo, narração ou nova versão de uma campanha da NextMenu.
---

# Vídeos da NextMenu

O estúdio fica em `video-studio/`, separado do sistema. Um vídeo é um arquivo JSON em `video-studio/briefings/`. O comando faz o resto: narra, sincroniza, compõe a trilha, renderiza, ajusta o volume, cria legenda e capa e mede o resultado.

## Passo a passo

1. **Prepare.** Se `video-studio/node_modules` ou `video-studio/audio/.venv` não existir, rode `bash video-studio/instalar.sh`.
2. **Confirme os fatos.** Leia `references/produto.md` e confira no site preço, teste grátis e recurso citado.
3. **Escreva o briefing.** Copie o modelo mais próximo de `video-studio/modelos/` para `video-studio/briefings/<id>.json` e edite. Campos em `video-studio/src/tipos.ts`.
4. **Telas.** Use as de `video-studio/public/telas/`. Se o sistema mudou, rode `npm run capturar`, que sobe uma loja fictícia num banco descartável.
5. **Quadros soltos.** `npm run produzir -- briefings/<id>.json --quadros 0.5,4,9` e olhe as imagens em `producoes/<id>/quadros/`.
6. **Prévia.** Mesmo comando com `--rascunho`. Olhe as duas folhas de quadros e corrija.
7. **Final.** Sem opção nenhuma. Para outras medidas, `--formatos reels,feed,youtube`.
8. **Revise.** Siga `references/revisao.md`. Medição automática não substitui olhar.
9. **Entregue** MP4, capa, SRT, roteiro e `publicacao.md`. Diga o que não foi verificado e espere aprovação.

## Limites

- Nada é publicado, agendado ou impulsionado sem o proprietário aprovar aquele vídeo.
- Não invente depoimento, número de vendas, cliente ou recurso. Módulo "Em breve" não aparece.
- Não clone voz, não use música de terceiros sem licença, não contrate serviço pago.
- Não redesenhe a marca. Não altere o sistema para gravar vídeo.

## Referências

| Arquivo | Quando ler |
|---|---|
| `references/produto.md` | Antes de escrever qualquer frase sobre a NextMenu |
| `references/identidade.md` | Cores, logotipo, letras |
| `references/producao.md` | Estrutura de roteiro, modelos e campos |
| `references/cinema.md` | Planos, câmera e ritmo |
| `references/narracao.md` | Vozes, velocidade, pronúncia, gravação própria |
| `references/animacoes.md` | O que já existe pronto para usar |
| `references/edicao.md` | Cortes, trilha e legendas |
| `references/exportacao.md` | Formatos, áreas seguras, volume |
| `references/revisao.md` | Antes de entregar |
| `references/campanhas.md` | Histórico, aprovação e publicação |

## Equipe

Há 8 agentes em `.claude/agents/`. Chame-os só quando o usuário pedir a equipe; para um vídeo simples, siga os passos acima. Ordem: 01 direção, 02 roteiro, depois 03, 05 e 06, então 04 edição, 08 auditoria e 07 publicação.
