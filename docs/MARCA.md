# NextMenu Design System

**NextMenu — O próximo nível do seu negócio.**

Identidade oficial da plataforma (antiga "Cardápio Online"). Tudo da marca fica num lugar só:

| O quê | Onde |
|---|---|
| Nome, slogan, título, descrição, cores, caminhos dos arquivos, nomes dos produtos | `src/lib/brand.ts` (`BRAND`, `PRODUCTS`) |
| Cores do tema (claro/escuro e acentos) | `src/app/globals.css` (`--color-*`) |
| Logo no código | `src/components/logo.tsx` (`compact`: símbolo + nome; `full`: logotipo com slogan) |
| Arquivos | `public/brand/` e `public/icons/` |
| Nome exibido | `platform_settings.marca` (Admin → Configurações). Migration 0035 troca o nome antigo por NextMenu |

## Cores

| Elemento | Cor | Uso |
|---|---|---|
| Laranja principal | `#FF641C` | marca, botões no tema escuro, destaques (`--color-neon`, `--color-brand-500`) |
| Preto principal | `#101010` | fundo do app, ícones, `theme_color` (`--color-ink`) |
| Branco | `#FFFFFF` | texto no escuro, fundo no claro |
| Grafite secundário | `#242424` | cartões no tema escuro (`--color-graphite`) |

Texto laranja sobre fundo branco usa os tons mais escuros (`brand-600` `#C2410C`, `brand-700`), porque `#FF641C` sobre branco não tem contraste suficiente para texto. Os acentos (azul, verde…) e o tema claro/escuro continuam funcionando.

## Arquivos (gerados das imagens oficiais aprovadas)

- `brand/nextmenu-logo.svg` (texto branco, para fundo escuro) e `brand/nextmenu-logo-light.svg` (texto preto, para fundo claro): vetorizados do original e conferidos lado a lado.
- `brand/nextmenu-logo-dark.png`, `-light.png` (com fundo), `-transparent.png`, `-light-transparent.png`.
- `brand/nextmenu-symbol.svg` / `.png`: só o símbolo, fundo transparente.
- `brand/favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png` (180).
- `icons/icon-{72…1024}.png`: símbolo sobre `#101010`. `icons/maskable-{192,512}.png`: símbolo dentro da área segura (52%) para recortes redondos do Android.
- `brand/nextmenu-symbol-1024.png`: ícone mestre para App Store e Google Play.
- `brand/nextmenu-compartilhar.jpg` (1200×630): imagem de compartilhamento (Open Graph/WhatsApp).

Não alterar a geometria do símbolo nem trocar por uma letra N genérica.

## Onde aparece

- **Logotipo completo**: login, cadastro, cadastro da loja (onboarding) e rodapé do site.
- **Símbolo**: favicon, ícone do app (PWA do painel), atalho do iPhone, topo do site, menu lateral do painel e do admin.
- **Cardápio público**: a identidade é da loja. Só a assinatura discreta "Tecnologia NextMenu" no fim da página.
- **Produtos** (só os que já existem): NextMenu Digital (cardápio), NextMenu Pay (pagamentos), NextMenu Gestão (gestão), em Funcionalidades. Planos: NextMenu Essencial (R$ 79,99), NextMenu Pro (R$ 149,99) e NextMenu Premium (R$ 349,99), só na página Preços.

## O que não mudou de propósito

IDs do Firebase (`cardapio-onlinee`), nome do repositório, schema do banco, variáveis de ambiente e o nome do webhook já registrado no Asaas das lojas. Trocar isso quebraria integrações sem ganho para o cliente.
