# Login com Google

Botão **Continuar com Google** no login e no cadastro da loja (`/login`, `/cadastro`) e no entrar e
criar conta do cliente (`/conta/entrar`, `/conta/criar`). O botão só aparece quando `GOOGLE_CLIENT_ID`
e `GOOGLE_CLIENT_SECRET` estão configurados.

## Configuração (produção)

- Cliente OAuth "Aplicativo da Web" no Google Cloud, projeto `cardapio-onlinee` (Google Auth Platform → Clientes).
- URI de redirecionamento autorizado, exatamente: `APP_URL/auth/google/callback`
  (hoje `https://cardapio--cardapio-onlinee.us-east4.hosted.app/auth/google/callback`). Ao trocar de domínio, adicione o novo URI.
- `GOOGLE_CLIENT_ID`: valor público, em `apphosting.yaml`.
- `GOOGLE_CLIENT_SECRET`: só no Secret Manager. Criar com
  `firebase apphosting:secrets:set GOOGLE_CLIENT_SECRET --project cardapio-onlinee` (responder Y para dar acesso ao backend `cardapio`).
  **O segredo precisa existir antes do deploy**, senão a publicação falha.
- Público-alvo do app: **Em produção** (senão só usuários de teste entram).

## Regras

| Situação | Painel da loja | Cliente |
|---|---|---|
| Google já ligado à conta | entra | entra |
| E-mail sem conta | tela "Falta pouco": nome, telefone, WhatsApp e aceite dos termos | tela "Falta pouco": nome, WhatsApp e aceite dos termos |
| Conta com o mesmo e-mail, sem Google | liga sozinho **só se o e-mail já foi confirmado**; senão, entra com a senha e liga em Minha conta | liga e **apaga a senha antiga e as sessões** (fecha a brecha de quem criou a conta antes com o e-mail de outra pessoa) |
| Conta ligada a outro Google | recusa | recusa |
| Administrador da plataforma | nunca entra pelo Google (senha + código do celular) | — |
| Conta bloqueada | recusa | recusa |

- O e-mail precisa estar confirmado pelo Google (`email_verified`). Fluxo com PKCE e `state`.
- Os dados do cadastro pendente ficam num cookie cifrado (AES-GCM) por 15 minutos.
- A conta só nasce com o aceite dos termos, gravado como no cadastro comum.
- Dono criado pelo Google recebe uma senha aleatória (ninguém sabe); pode criar uma em "Esqueci a senha".
- Cliente só com Google não tem senha: exclui a conta só com "EXCLUIR"; pode criar senha em "Esqueci a senha".
- Tudo fica no registro de auditoria (`usuario.login_google`, `usuario.google_vinculado`, `cliente.login_google`, `cliente.google_vinculado`, `cliente.conta_criada` com `via: google`).
