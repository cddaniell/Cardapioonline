# Interface 2.0

## Navegação e temas

- A gestão usa menu flutuante agrupado por área. A versão recolhida mantém a navegação por ícones e nomes acessíveis. No celular, a gaveta é um diálogo, fecha com Escape, mantém o foco dentro enquanto aberta e devolve o foco ao sair.
- Tema escuro inicial, alternância para claro e seis acentos. Laranja é o padrão. Azul, verde, violeta, rosa e ciano são alternativas. A preferência fica no navegador. A marca e as cores dos cardápios publicados continuam configuráveis por estabelecimento. As páginas do cliente final (cardápio, finalizar e acompanhar pedido) ficam sempre no tema claro, com as cores da loja.
- Botões têm reação curta ao pressionar e elevação apenas em dispositivos com hover. A ação primária ganha um brilho discreto no modo escuro. A confirmação de formulário e o item adicionado ao carrinho entram uma vez. Gaveta e login usam opacidade e deslocamento. Redução de movimento remove deslocamentos e efeitos decorativos.
- A visão geral preserva os indicadores calculados pelo servidor. A landing ilustra os fluxos reais de cardápio, pedidos, cozinha e WhatsApp com arte já pertencente ao projeto.

## Referências

A análise usou as imagens de capa e as descrições públicas dos cinco Reels. A página pública não expôs uma reprodução ou um arquivo de vídeo. Os estados animados foram desenhados para o Cardápio Online.

- Oito padrões de barra lateral. Navegação flutuante, modo compacto e gaveta móvel. [Referência principal](https://www.instagram.com/reel/Df5TYQDoAQ3/)
- Hierarquia de login e área de ação. [Comparação visual](https://www.instagram.com/reel/Dg1CcgPszkw/)
- Feedback ao confirmar, alvos de toque e escurecimento do fundo. [Detalhes de design](https://www.instagram.com/reel/Dg06bz9Mhxk/)
- Transição de entrada no login. [Referência de autenticação](https://www.instagram.com/reel/DhHq-Ojpyeq/)
- Toggle, botão de envio, estados de progresso e mensagens de confirmação. [Microinterações](https://www.instagram.com/reel/DgFUOPxtOJK/) · [Galeria Uiverse](https://uiverse.io/buttons)

No benchmark funcional, o Brendi apresenta delivery próprio, cardápio digital, WhatsApp com IA e zero comissão por pedido. O Anota AI apresenta centralização de pedidos, estoque, finanças e relatórios. A organização por áreas segue as necessidades desses fluxos, com componentes e identidade visual próprios. [Brendi](https://brendi.com.br/) · [Anota AI](https://www.anota.ai/)

## Movimento no cardápio e na compra

| Referência | O que a capa permite identificar | Aplicação |
| --- | --- | --- |
| `Df5TYQDoAQ3` | Painéis escuros e oito formas de abrir a navegação lateral | A navegação da gestão mantém o desenho agrupado e a gaveta. No cardápio, categorias e carrinho recebem feedback nos controles que já fazem parte da compra. |
| `Dg1CcgPszkw` | Comparação visual de duas telas móveis | A entrada do cabeçalho e a confirmação enfatizam a ação principal. |
| `Dg06bz9Mhxk` | Comparação de detalhes da interface e controle de confirmação | O detalhe do produto usa uma abertura curta com fundo escurecido. As opções condicionais aparecem junto ao campo que as abriu. |
| `DhHq-Ojpyeq` | Tela de autenticação com destaque visual para a ação principal | O botão principal do fluxo responde à pressão e recebe um brilho curto no acionamento. |
| `DgFUOPxtOJK` | Catálogo visual de controles, seletores e indicadores | A quantidade no carrinho, o preço, o envio do pedido e a etapa atual recebem feedback específico. |

As cinco páginas retornaram a capa, sem um arquivo de vídeo reproduzível no acesso disponível. A implementação usa efeitos CSS próprios e a galeria pública de botões do [Uiverse](https://uiverse.io/buttons) como referência adicional de pressão e brilho. A preferência por movimento reduzido mantém os estados visíveis sem deslocamento. O tema claro da loja, introduzido no PR #47 para preservar a legibilidade da ficha, continua ativo. As barras da compra reservam espaço para a área segura inferior do celular.

A abertura e o fechamento da ficha preservam o diálogo nativo. No celular, a ficha desliza pela parte inferior. No desktop, a transição usa um deslocamento menor. Escape e o retorno ao produto funcionam como no diálogo nativo. O aviso de item adicionado aparece acima da barra, sem mover o botão do carrinho, e reinicia nos toques consecutivos. O botão de envio mostra o estado de processamento durante a operação. A preferência por movimento reduzido elimina o deslocamento e o brilho, e os erros aparecem sem rolagem animada.

A confirmação de pedido usa o segmento salvo no cadastro da loja para escolher uma foto de embalagem. Cada uma das doze opções tem seu próprio WebP. Segmentos antigos fora da lista usam a caixa neutra. A arte é decorativa para leitores de tela, e a animação respeita a preferência por movimento reduzido. Os ativos têm linguagem visual própria, inspirada em apresentações comerciais de embalagens para delivery. [Referência de embalagens Packhelp](https://packhelp.com/food-packaging/)
