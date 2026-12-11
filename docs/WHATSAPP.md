# Robô do WhatsApp: como a loja conecta

O robô usa a **API oficial do WhatsApp (Meta)**. Cada loja usa o próprio número e o próprio app da Meta. Nenhuma senha passa pela plataforma por chat: tudo é colado direto no painel e fica criptografado.

## Antes de começar
- Um número de telefone **que não esteja no app WhatsApp do celular** (o número da API não pode ficar no app ao mesmo tempo). Pode ser um chip novo só para o robô.
- Uma conta do Facebook da loja.

## Passo a passo
1. Entre em **developers.facebook.com** → *Meus apps* → *Criar app* → tipo **Negócios** → adicione o produto **WhatsApp**.
2. Em **WhatsApp → Configuração da API**: *Adicionar número de telefone*, preencha o nome da loja e confirme o código por SMS.
3. Copie a **Identificação do número de telefone** (Phone number ID).
4. Token permanente: **Configurações do negócio → Usuários → Usuários do sistema → Adicionar** (função Admin) → *Atribuir ativos* (o app, com controle total) → *Gerar token* com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`, validade **Nunca**.
5. Chave secreta: no app, **Configurações do app → Básico → Chave secreta do app → Mostrar**.
6. No painel do Cardápio Online: **Robô do WhatsApp** → cole os três dados → *Conectar WhatsApp*.
7. O painel mostra a **URL de callback** e o **Verificar token**. Na Meta: **WhatsApp → Configuração → Webhook → Editar**, cole os dois e salve. Em *Campos do webhook*, assine **messages**.
8. Pronto: o painel mostra "Aviso confirmado pela Meta". Mande "oi" para o número da loja de outro celular para testar.
9. Para atender clientes de verdade, a Meta pede que o app esteja **publicado** (modo ativo) e que um meio de pagamento esteja cadastrado na conta do WhatsApp Business (só é cobrado o que for usado; responder quem mandou mensagem é grátis).

## O que o robô faz
- Responde qualquer mensagem com a saudação, a situação da loja (aberta/fechada) e três botões: **Ver cardápio**, **Meu pedido**, **Falar com atendente**.
- **Meu pedido**: situação do último pedido feito com aquele número e o link de acompanhamento.
- **Falar com atendente**: o robô fica quieto com aquele cliente por 2 horas e o painel avisa. A equipe responde pelo WhatsApp e toca em "Devolver ao robô" quando terminar. O cliente também pode mandar "menu".
- Perguntas de horário e endereço são respondidas sozinhas.
- O robô **só responde**: nunca manda mensagem por conta própria.

## Problemas comuns
| Mensagem no painel | O que fazer |
|---|---|
| Token do WhatsApp inválido ou vencido | Gere o token permanente (passo 4) e conecte de novo. O token temporário de 24 h expira. |
| Identificação do número não encontrada | Confira o Phone number ID (não é o número de telefone). |
| Falta salvar o aviso na Meta | Faça o passo 7. |
| Última falha ao responder | Veja o texto: em geral, app não publicado ou número sem pagamento cadastrado na Meta. |
