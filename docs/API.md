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
| `saveProfileAction`, `profileStateFormAction` | `src/app/admin/(painel)/comissoes/actions.ts` | superadmin + MFA |
| `tenantBillingAction` (perfil de taxa e isenção do estabelecimento) | idem | superadmin + MFA |

## HTTP

`GET /api/health` → `200 {"status":"ok","db":"ok","latencyMs":n}` ou `503` se o banco não responder.

Webhooks de pagamento e WhatsApp (fase 2/6) ficarão em `/api/webhooks/<provedor>` com assinatura verificada e idempotência.
