# WhatsApp: as duas formas de conectar

A NextMenu aceita as duas formas. O dono escolhe na tela **WhatsApp com IA**:

| Forma | O número fica | Como a equipe responde |
|---|---|---|
| **Mesmo número do app** (coexistência) | No app WhatsApp Business do celular **e** no robô | Pelo celular, como sempre, ou pelo painel. O que sair do celular aparece no painel e o robô fica quieto com aquele cliente por 2 horas. |
| **Número só do robô** | Só na plataforma (sem app no celular) | Pelo painel, em **Atendimento** (caixa "Responder pelo WhatsApp da loja"), dentro das 24 horas da última mensagem do cliente. |

O botão **Conectar com o Facebook** só aparece quando a plataforma tem as 3 variáveis abaixo.
Sem elas, o painel continua com a conexão manual (cada loja com o próprio app da Meta), que já funciona hoje.

## O que você (dono da NextMenu) precisa fazer na Meta, uma vez

A Meta só libera o mesmo número no app e no robô para empresas aprovadas como **provedor de tecnologia** (Tech Provider).
É de graça, mas pede a empresa verificada. Leva de alguns dias a algumas semanas.

1. **Conta empresarial da NextMenu**: em business.facebook.com, crie (ou use) o portfólio empresarial da NextMenu, com o nome igual ao do CNPJ.
2. **Verificação da empresa**: Configurações do negócio → Central de segurança → **Iniciar verificação**. Envie o CNPJ e um comprovante (cartão CNPJ ou conta no nome da empresa). Espere a aprovação.
3. **App da NextMenu**: em developers.facebook.com/apps → Criar app → tipo **Empresa** → ligue ao portfólio da NextMenu → adicione o produto **WhatsApp**.
4. **Virar provedor de tecnologia**: no painel do app, em WhatsApp → **Começar como provedor de tecnologia** (ou "Tech Provider onboarding") e siga as etapas.
5. **Login do Facebook para Empresas**: adicione o produto **Facebook Login for Business** → **Configurações** → crie uma configuração do tipo **WhatsApp Embedded Signup**, com as permissões `whatsapp_business_management` e `whatsapp_business_messaging`. Anote o **ID da configuração**.
6. **Domínio permitido**: em Facebook Login for Business → Configurações, em "Domínios permitidos para o SDK do JavaScript", coloque `https://cardapio--cardapio-onlinee.us-east4.hosted.app`. Em Configurações do app → Básico, coloque o mesmo domínio, o link dos Termos (`/termos`) e da Privacidade (`/privacidade`).
7. **Avisos (webhook) do app**: em WhatsApp → Configuração, assine os campos **messages** e **smb_message_echoes**. Não precisa colar endereço aqui: cada loja recebe o próprio endereço automaticamente quando conecta.
8. **Análise do app (App Review)**: peça acesso avançado a `whatsapp_business_management` e `whatsapp_business_messaging`. A Meta pede um vídeo curto mostrando a loja conectando e o robô respondendo (dá para gravar com a loja de teste). Depois mude o app para **Ao vivo**.
9. **Variáveis no servidor** (Firebase App Hosting → backend `cardapio` → Variáveis e segredos). Não cole no chat:
   - `META_APP_ID`: o ID do app (Configurações do app → Básico).
   - `META_ES_CONFIG_ID`: o ID da configuração do passo 5.
   - `META_APP_SECRET`: a chave secreta do app (Configurações do app → Básico → Mostrar). Guarde como **segredo** (Secret Manager), nunca no `apphosting.yaml`.

Depois de publicado com as variáveis, o botão aparece sozinho para as lojas que ainda não conectaram.

## O que o dono da loja faz

- **Mesmo número do app**: atualizar o WhatsApp Business do celular, tocar em **Usar o WhatsApp Business que já tenho**, entrar com o Facebook, escolher o número e confirmar no celular (a Meta mostra um QR code ou pede para abrir o app). As conversas continuam no celular.
- **Número só do robô**: tocar em **Usar um número só para o robô**, entrar com o Facebook, adicionar o número e confirmar com o código por SMS.

## Limites da Meta para o mesmo número

- O app WhatsApp Business precisa estar atualizado; a Meta pede para abrir o app de vez em quando para manter a ligação.
- Listas de transmissão do app ficam só leitura; mensagens em massa passam a ser pela API.
- Alguns países e números não aceitam ainda (a própria janela da Meta avisa).
- Grupos e chamadas continuam só no celular e não passam pelo robô.

## Como funciona por dentro

- O código do login vira token **no servidor** (`connectViaFacebook`); o token e o PIN ficam criptografados no banco e nunca voltam para a tela.
- A conta da loja é assinada com `override_callback_uri` para o endereço da própria loja (`/api/whatsapp/{hook_id}`), conferido com a chave secreta do app da NextMenu.
- Avisos `smb_message_echoes` (mensagens que o dono mandou pelo celular) entram no histórico marcados como **Equipe**, sem repetir, e pausam o robô com aquele cliente (`human_until`).
- Número novo (sem app) é registrado na API com um PIN de 6 dígitos gerado na hora. Com o mesmo número do app, não registra (a Meta recusaria).
- A política de conteúdo libera o SDK do Facebook só na tela `/dashboard/whatsapp`.
