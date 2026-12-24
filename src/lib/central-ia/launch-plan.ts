/** Calendário dos 30 dias de lançamento. Dia 1 = data escolhida ao importar. Só cita recurso que já funciona. */
export interface LaunchPost { day: number; hour: 10 | 15; format: 'reel' | 'carrossel'; title: string; cta: string; slug: string; caption?: string }

export const LAUNCH_PLAN: readonly LaunchPost[] = [
  { day: 1, hour: 10, format: 'reel', slug: 'pedido-chegando', title: 'Um pedido chegando no painel, do link à cozinha', cta: 'Comente CARDÁPIO',
    caption: 'Pedido no papel some.\n\nA gente fez um pedido na nossa loja de teste: X-Burguer com adicional, entrega no Centro, pagamento em dinheiro com troco pra R$ 50. Tudo pelo link, sem baixar aplicativo.\n\nO painel tocou na hora. E a mensagem já sai pronta pro WhatsApp da loja, com número do pedido e endereço.\n\nQuer ver na sua loja? Comenta CARDÁPIO que eu te mando o link.' },
  { day: 3, hour: 15, format: 'carrossel', slug: '7-coisas-no-cardapio', title: '7 coisas para arrumar no cardápio hoje', cta: 'Salvar o post',
    caption: 'Abre o seu cardápio agora e confere essas 7 coisas. Leva uns 10 minutos, e serve pra qualquer cardápio, com ou sem a NextMenu.\n\n1. Foto do prato que mais sai, tirada perto da janela\n2. Tamanho em cm ou em fatias ("grande" não diz nada)\n3. Preço do adicional ao lado dele\n4. Taxa de cada bairro\n5. Horário certo, com feriado\n6. Acabou? Marca esgotado\n7. Pix, cartão, dinheiro: o que você aceita na entrega\n\nQual tá faltando no seu? Salva e arruma antes de abrir.' },
  { day: 5, hour: 10, format: 'reel', slug: '3-perguntas', title: 'As 3 perguntas que o WhatsApp repete a noite toda', cta: 'Responder qual delas',
    caption: '"Tem de calabresa?"\n"Quanto é a entrega no Centro?"\n"Já saiu?"\n\nSe você atende no WhatsApp, digita isso a noite toda. Com o cardápio da NextMenu num link, o cliente vê preço, foto e taxa do bairro antes de te chamar. Fez o pedido? Ele acompanha por outro link, e você não precisa parar a chapa pra responder "tá saindo".\n\nO WhatsApp continua sendo seu.\n\nQual dessas 3 você mais responde aí?' },
  { day: 6, hour: 15, format: 'reel', slug: 'meio-a-meio', title: 'Pizza meio a meio: maior preço ou média?', cta: 'Votar no comentário',
    caption: 'Meia calabresa, meia camarão. Cobra quanto?\n\nTem pizzaria que cobra pelo sabor mais caro. Tem pizzaria que faz a média dos dois, e as duas contas estão certas, desde que o cliente saiba antes de pedir.\n\nNa NextMenu você escolhe a regra uma vez. O cliente monta com até 4 sabores, põe a borda e vê o valor mudar na tela.\n\nE na sua, é o maior preço ou a média?' },
  { day: 8, hour: 10, format: 'reel', slug: 'esgotado', title: 'Acabou o produto? Marcar esgotado com um toque', cta: 'Comente CARDÁPIO' },
  { day: 10, hour: 15, format: 'carrossel', slug: 'comissao-ou-mensalidade', title: 'Comissão por pedido ou mensalidade fixa: como fazer a conta', cta: 'Salvar o post' },
  { day: 12, hour: 10, format: 'reel', slug: 'pedido-parado', title: 'O pedido que ninguém viu: aviso de pedido parado há 10 minutos', cta: 'Enviar ao sócio' },
  { day: 13, hour: 15, format: 'carrossel', slug: 'quem-e-a-nextmenu', title: 'Quem é a NextMenu e o que já funciona', cta: 'Link da bio' },
  { day: 15, hour: 10, format: 'reel', slug: 'cardapio-do-zero', title: 'Montar um cardápio do zero, com a tela acelerada', cta: 'Comente CARDÁPIO' },
  { day: 17, hour: 15, format: 'carrossel', slug: 'taxa-por-bairro', title: 'Como pensar a taxa de entrega por bairro', cta: 'Salvar o post' },
  { day: 19, hour: 10, format: 'reel', slug: 'balcao-mesa-delivery', title: 'Balcão, mesa e delivery no mesmo sistema', cta: 'Pedir demonstração' },
  { day: 20, hour: 15, format: 'reel', slug: 'fechar-caixa', title: 'Fechar o caixa sem planilha', cta: 'Pedir demonstração' },
  { day: 22, hour: 10, format: 'reel', slug: 'funcionario-e-dono', title: 'O que o funcionário vê e o que só o dono vê', cta: 'Enviar ao sócio' },
  { day: 24, hour: 15, format: 'carrossel', slug: 'qr-code', title: 'QR Code na mesa e no balcão: onde colar', cta: 'Salvar o post' },
  { day: 26, hour: 10, format: 'reel', slug: 'robo-whatsapp', title: 'O robô do WhatsApp respondendo um cliente', cta: 'Pedir demonstração' },
  { day: 27, hour: 15, format: 'carrossel', slug: 'os-3-planos', title: 'Os 3 planos e para quem é cada um', cta: 'Link da bio' },
  { day: 29, hour: 10, format: 'reel', slug: 'duvidas-do-mes', title: 'As dúvidas que mais chegaram no direct neste mês', cta: 'Mandar a sua dúvida' },
];
