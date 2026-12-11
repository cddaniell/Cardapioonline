# Estimativa inicial de infraestrutura

Valores aproximados em dólar, consultados em dez/2026; confira as páginas de preço antes de contratar.

## Hipóteses
- Fase inicial: até 200 lojas, ~20 mil pedidos/mês, imagens comprimidas (~150 KB).
- Um único servidor web + PostgreSQL gerenciado. Sem Redis.

| Item | Opção econômica | Custo/mês |
|---|---|---|
| Web (Next.js) | Render Starter ou Railway | ~US$ 7 |
| PostgreSQL com backup diário | Render Basic 1 GB ou Supabase Pro | US$ 19–25 |
| Storage + CDN de imagens | Cloudflare R2 (10 GB grátis, sem tráfego de saída) | US$ 0–2 |
| E-mail transacional | Resend (3 mil/mês grátis) | US$ 0–20 |
| Monitoramento de erros | Sentry Developer (grátis) | US$ 0 |
| Domínio .com.br | Registro.br | ~R$ 40/ano |
| **Total** | | **~US$ 30–55** |

Custos variáveis que **não** são de infraestrutura: taxa do provedor de pagamento por fatura de taxas cobrada (ou por transação, no split); WhatsApp Cloud API (cobrança da Meta por conversa iniciada pela empresa, paga por cada estabelecimento com conta própria).

## Para testar agora (gratuito)
Render Free (web) + **Neon Free** (banco que não expira) + cron-job.org chamando `/api/ping` para o site não dormir. Passo a passo em `docs/HOSPEDAGEM.md`. O Render Postgres Free expira em 30 dias e não serve para lojas de verdade.
