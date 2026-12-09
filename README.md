# Cardápio Online · Brasa Burger

Primeira versão funcional para um restaurante demonstrativo. O catálogo usa fotos do Unsplash e preços de exemplo. A loja aceita entrega com taxa fixa e retirada, com pagamento combinado na entrega ou retirada.

## Rodar

Requer Node.js 24 ou superior. O SQLite vem com o Node.

```sh
PANEL_PASSWORD='escolha-uma-senha-forte' npm start
```

Abra `/` ou `/loja/brasa-burger` para comprar, `/painel` para operar os pedidos, e `/cozinha` para ver a fila de preparo. O cliente recebe um link de acompanhamento. A senha do painel é compartilhada na demonstração e configurada por ambiente. Use HTTPS em acesso remoto. O banco fica em `data/cardapio.sqlite` por padrão. Configure `DATA_DIR` para armazenamento persistente e `PORT` para trocar a porta.

`npm run check` valida a sintaxe. Edite `menu.json` para definir catálogo, preços em centavos e imagens. O painel permite pausar ou reativar itens.

## Publicar no Render

O arquivo `render.yaml` configura o serviço. No Render, use **New → Blueprint**, escolha este repositório e informe `PANEL_PASSWORD` quando pedido. O blueprint usa o plano gratuito, que não tem disco persistente: o banco SQLite é apagado a cada reinício ou deploy, e o serviço hiberna sem acessos. Para guardar os pedidos, troque `plan` para `starter` e adicione um disco montado em `/var/data` com `DATA_DIR=/var/data`.

## Escopo

A versão cobre loja, checkout, rastreio, fila, cozinha e disponibilidade de catálogo. O painel mostra um resumo dos 200 pedidos mais recentes. Para produção, ainda são necessários acessos individuais por função, isolamento entre restaurantes, entrega por zonas, controles operacionais e de privacidade, PSP, mensageria e gestão de assinaturas.

As fotografias foram obtidas do Unsplash. Os arquivos e IDs originais estão registrados abaixo.

- classic · photo-1568901346375-23c9450c58cd
- bacon · photo-1550547660-d9450f859349
- combo · photo-1561758033-d89a9ad46330
- fries · photo-1573080496219-bb080dd4f877
- cola · photo-1622483767028-3f66f32aef97
- brownie · photo-1606313564200-e75d5e30476c
