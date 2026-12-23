# API

A interface usa **Server Actions** (POST automático do Next.js com verificação de origem). Todas validam entrada com Zod e checam sessão, permissão e plano no servidor.

| Ação | Arquivo | Exige |
|---|---|---|
| `signupAction`, `loginAction`, `logoutAction` | `src/app/(auth)/actions.ts` | — / rate limit |
| `requestResetAction`, `resetPasswordAction`, `resendVerificationAction` | idem | rate limit |
| `createStoreAction`, `checkSlugAction` | `src/app/onboarding/actions.ts` | sessão |
| `switchTenantAction` | `src/app/dashboard/actions.ts` | vínculo ativo |
| `updateStoreAction` | idem | `loja.configurar` |
| `setPublishedAction` | idem | `loja.publicar`, e-mail confirmado, assinatura não restrita |
| `verifyMfaAction` | `src/app/admin/mfa/actions.ts` | papel de plataforma, rate limit |
| `setTenantStatusAction` | `src/app/admin/(painel)/actions.ts` | superadmin + MFA |
| `subscribeAction` | `src/app/assinar/actions.ts` | proprietário (`assinatura.gerenciar`), 10 por hora |
| `cancelSubscriptionAction` | `src/app/dashboard/cobranca/actions.ts` | proprietário, confirmação CANCELAR |
| `customerSignupAction`, `customerLoginAction`, `customerLogoutAction` | `src/app/(auth)/conta/actions.ts` | aceite (cadastro) / rate limit |
| `customerAcceptTermsAction`, `customerResetRequestAction`, `customerResetAction`, `customerDeleteAction` | idem | sessão de cliente ou link; rate limit; excluir pede senha e EXCLUIR |
| `placeOrderAction` | `src/app/loja/[slug]/actions.ts` | sessão de cliente com termos atuais; antifraude na gravação |
| `customerBlockAction` | `src/app/dashboard/pedidos/actions.ts` | `pedidos.cancelar` |
| `acceptTermsAction` | `src/app/aceitar-termos/actions.ts` | logado, 10 por hora |
| `courtesyAction` | `src/app/admin/(painel)/estabelecimentos/billing-actions.ts` | superadmin + MFA |
| `saveCompanyAction` | `src/app/admin/(painel)/configuracoes/actions.ts` | superadmin + MFA |
| `tenantBillingAction` (perfil de taxa e isenção do estabelecimento) | idem | superadmin + MFA |

## HTTP

`GET /api/health` → `200 {"status":"ok","db":"ok","latencyMs":n}` ou `503` se o banco não responder.

Webhooks de pagamento e WhatsApp (fase 2/6) ficarão em `/api/webhooks/<provedor>` com assinatura verificada e idempotência.
