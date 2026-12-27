---
name: nextmenu-professional-video-production
description: Produz vídeos e anúncios profissionais da NextMenu do pedido ao MP4 (Reels, Stories, feed, quadrado, YouTube), com locutor próprio em português, gravação real do sistema, tipografia animada, trilha original, legendas, versões com e sem legenda e auditoria. Use quando o usuário pedir vídeo, reel, anúncio, comercial, demonstração gravada, narração, versão A/B, capa ou nova versão de uma campanha da NextMenu, mesmo que não cite esta skill.
---

# Produção de vídeo da NextMenu

O estúdio fica em `video-studio/`, separado do sistema. Cada vídeo é um JSON em `video-studio/briefings/`. Um comando narra, sincroniza, compõe a trilha, renderiza, aplica legenda, nivela o som, faz a capa e mede o resultado. Custo por vídeo: zero.

## Pedido novo

O usuário só precisa dizer o assunto, por exemplo "faz um vídeo de 20 segundos sobre estoque". Não peça de novo marca, voz ou formato: os padrões estão em `video-studio/presets.json`. Pergunte só se faltar um fato que você não consegue conferir (preço promocional, depoimento, data).

1. **Prepare.** `bash .claude/skills/nextmenu-professional-video-production/scripts/verificar.sh`. Se faltar algo, ele diz o comando.
2. **Fatos.** Leia `references/produto.md` e confira no código ou no site cada recurso e preço citado.
3. **Roteiro.** Escolha a estrutura em `modelos/roteiros.md` e crie o arquivo: `npm run novo -- --id estoque-20s --base c5-conversao`. Edite as falas e as cenas. Campos em `video-studio/src/tipos.ts`.
4. **Voz primeiro.** `npm run produzir -- briefings/<id>.json --preparar`. Leia as notas de clareza. Fala com nota baixa: reescreva mais curta, não insista. O plano grátis dá 10 pedidos por dia: feche o texto antes de narrar.
5. **Quadros.** Mesmo comando com `--quadros 0.8,3,7`. Olhe cada imagem.
6. **Prévia** com `--rascunho`, depois **final** sem opção. Outras medidas: `--formatos reels,feed,quadrado,youtube`.
7. **Auditoria.** Siga `references/revisao.md`. Achou problema, corrija e renderize de novo.
8. **Entrega.** `npm run organizar` monta `video-studio/entrega/`. Mostre os vídeos, diga o que não foi verificado e espere aprovação.

## O que faz um vídeo daqui parecer anúncio

- Frases de 2 a 6 palavras, em pergunta e resposta. "Pedido se perdeu? Chega disso!"
- Gancho nos 3 primeiros segundos, com a cena `gritos`.
- Produto em movimento: cena `gravacao`, com gravação real de `public/gravacoes/`. Imagem parada é exceção.
- Troca de plano a cada 1 a 2,5 segundos, presa a uma palavra da narração (`palavra`).
- Uma chamada só no fim.

## Limites

- Nada é publicado, agendado ou impulsionado sem o proprietário aprovar aquele vídeo.
- Não invente depoimento, cliente, resultado, desconto ou recurso. Módulo "Em breve" não aparece.
- **Voz única:** toda narração usa `nextmenu` ("Homem comercial 1"). Nunca troque, nem como reserva ou teste A/B. Sem ela, pare e avise. Gravação de pessoa, só se o proprietário pedir.
- Nenhum serviço pago e nenhuma chave no repositório.
- Dados sempre da loja fictícia. Não altere o sistema nem a marca para fazer vídeo.

## Arquivos

| Arquivo | Quando ler |
|---|---|
| `references/produto.md` | Antes de escrever qualquer frase |
| `modelos/roteiros.md` | Para escolher a estrutura |
| `references/narracao.md` | Voz oficial, limite diário, emoção, pronúncia |
| `references/producao.md`, `references/animacoes.md` | Campos e cenas disponíveis |
| `references/cinema.md`, `references/edicao.md` | Ritmo, câmera, cortes, trilha |
| `references/identidade.md` | Marca |
| `references/exportacao.md` | Formatos e áreas seguras |
| `references/revisao.md` | Antes de entregar |
| `references/campanhas.md` | Aprovação, histórico, teste A/B |
| `references/dependencias.md` | O que está instalado, licença e por quê |
| `references/recuperacao.md` | Quando algo falhar |
| `scripts/` | `instalar.sh`, `verificar.sh`, `gerar-voz.sh` |

## Equipe

Há 10 agentes em `.claude/agents/`. Chame só quando o usuário pedir a equipe. Ordem: 01 marketing, 02 roteiro, 03 voz e 06 som, 04 motion, 05 edição, 07 marca, 08 auditoria, 09 Instagram. O 10 cuida de instalação e falhas.
