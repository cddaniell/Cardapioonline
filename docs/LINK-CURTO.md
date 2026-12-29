# Link curto grátis (nome.web.app)

O link que a loja divulga fica curto, por exemplo `nextmenu.web.app/loupizza`, sem comprar domínio.

Como funciona: um site do **Firebase Hosting**, grátis, só **redireciona**. `nextmenu.web.app/<loja>` leva
para `<site>/<loja>`, e essa rota já leva para o cardápio (`src/app/[slug]/page.tsx`). Ele não serve o site
inteiro, porque o Firebase Hosting não repassa os cookies de login para outro servidor.

Depois de criar o site, configure `SHORT_LINK_URL` em `apphosting.yaml`. Com ela, o painel (Compartilhar,
QR Code) e o cartaz passam a mostrar o link curto. Sem ela, continuam mostrando o link completo.

## Criar (uma vez, no Cloud Shell do projeto cardapio-onlinee)

Troque `S=` se o nome estiver ocupado. O script usa o login do próprio Cloud Shell (gcloud) e não guarda chave.

```bash
P=cardapio-onlinee; S=nextmenu; A=https://cardapio--cardapio-onlinee.us-east4.hosted.app
API=https://firebasehosting.googleapis.com/v1beta1
T=$(gcloud auth print-access-token)
H=(-H "Authorization: Bearer $T" -H "Content-Type: application/json" -H "x-goog-user-project: $P")
gcloud services enable firebasehosting.googleapis.com --project $P
curl -s "${H[@]}" -X POST "$API/projects/$P/sites?siteId=$S" -d '{}'
V=$(curl -s "${H[@]}" -X POST "$API/sites/$S/versions" -d "{\"config\":{\"redirects\":[{\"glob\":\"/\",\"location\":\"$A/\",\"statusCode\":302},{\"glob\":\"/:loja\",\"location\":\"$A/:loja\",\"statusCode\":302}]}}" | python3 -c 'import sys,json; print(json.load(sys.stdin)["name"])')
curl -s "${H[@]}" -X PATCH "$API/$V?update_mask=status" -d '{"status":"FINALIZED"}' >/dev/null
curl -s "${H[@]}" -X POST "$API/sites/$S/releases?versionName=$V" -d '{}' >/dev/null
curl -sI https://$S.web.app/loupizza | grep -i '^location'
```

A última linha deve mostrar `location: https://cardapio--…/loupizza`.

Para desfazer: Firebase console → Hosting → site → Excluir site. Remova também `SHORT_LINK_URL`.

## Nome "NextMenu" no login com Google

Sem a marca verificada, o Google mostra o endereço técnico (`cardapio--cardapio-onlinee.us-east4.hosted.app`) na tela
"Escolha uma conta". Com a marca verificada, ele mostra **NextMenu** e o logo. Não há custo (só os escopos básicos: e-mail e perfil).

1. Google Search Console → Adicionar propriedade → **Prefixo do URL** → `https://cardapio--cardapio-onlinee.us-east4.hosted.app/`
   → método **Tag HTML**. Copie só o código do `content="..."` (é público, não é senha).
2. No Firebase (App Hosting → backend `cardapio` → Variáveis) crie `GOOGLE_SITE_VERIFICATION` com esse código e publique.
   Volte ao Search Console e clique em **Verificar**.
3. Google Cloud Console (projeto do login) → **Google Auth Platform → Branding**: nome do app `NextMenu`, e-mail de suporte,
   logo quadrado 120×120, página inicial, política de privacidade (`/privacidade`) e termos (`/termos`) no mesmo endereço,
   e em **Domínios autorizados** o domínio `cardapio--cardapio-onlinee.us-east4.hosted.app`.
4. **Central de verificação → Verificar a marca**. O Google costuma responder em 2 a 3 dias úteis.
