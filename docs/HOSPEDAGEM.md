# Hospedagem grátis (até umas 3 lojas) e quando passar para o pago

> **Decisão do dono (17/12/2026): site no Firebase App Hosting e banco no Supabase. Ver [FIREBASE.md](FIREBASE.md).** A Oracle (abaixo e em [ORACLE.md](ORACLE.md)) continua como alternativa pronta.
>
> Atualização anterior (dez/2026): a recomendação era a Oracle Cloud grátis, para até 5 lojas com muito movimento. Ver [ORACLE.md](ORACLE.md).** O Neon grátis tem limite de 100 horas de processamento por mês: com várias lojas abertas o dia todo, o banco para antes do fim do mês. O texto abaixo continua valendo só para poucas lojas com pouco movimento.

Consultado em dez/2026. Planos grátis mudam: confira a página de preço antes.

## O problema do jeito atual

| O que | Problema |
|---|---|
| Site no Render grátis | Dorme depois de 15 min sem visita. O primeiro cliente espera ~1 minuto. |
| Banco no Render grátis | **Expira em 30 dias e é apagado.** O banco atual (`cardapio-db`) vence em **08/01/2027**. |

## Recomendação (grátis)

| Peça | Serviço | Por quê |
|---|---|---|
| Site | Render grátis (o que já está) | Já está configurado, deploy automático do GitHub. 750 horas/mês dá para ficar ligado o mês todo. |
| Banco | **Neon grátis** | Não expira, sem cartão, 1 GB por projeto (sobra para 3 lojas), dorme sozinho quando ninguém usa e acorda em menos de 1 segundo. |
| Manter acordado | **cron-job.org** (grátis) | Chama `/api/ping` a cada 10 min: o site não dorme e o cliente não espera. `/api/ping` não toca no banco, então o Neon continua dormindo e não gasta a cota. |
| Fotos (opcional) | Cloudflare R2 (10 GB grátis) | Tira as fotos do banco. Ver `docs/PRODUCAO.md`. |

Opções avaliadas e não recomendadas agora:
- **Vercel grátis**: o plano Hobby proíbe uso comercial (a plataforma cobra taxa das lojas).
- **Oracle Cloud grátis**: máquina forte, mas dá muito trabalho (servidor para manter, atualizar e proteger).
- **Koyeb**: o plano grátis mudou em 2026 e hoje pede cartão; não dá para contar com ele.
- **Fly.io / Railway**: não têm mais plano grátis permanente.

## Passo a passo (você faz; nenhuma senha no chat)

1. **Criar o banco no Neon**: entre em neon.com → *Sign up* (pode usar o GitHub) → *Create project*.
   - Nome: `cardapio`. Postgres 16 ou mais novo. Região: **AWS US West 2 (Oregon)** (a mesma do Render).
2. **Copiar o endereço do banco**: no Neon, *Connect* → desligue **Connection pooling** → copie a *connection string* (começa com `postgresql://`).
3. **Colar no Render** (não no chat): Render → serviço `cardapio-online` → *Environment* → `DATABASE_URL` → *Edit* → cole → *Save, rebuild and deploy*.
   - No início o site cria as tabelas sozinho no banco novo (migrations).
4. **Dados**: o banco novo começa vazio. Cadastre a sua conta de novo com o e-mail que está em `SUPERADMIN_EMAILS` (vira administrador sozinho no próximo deploy). Se já houver loja de verdade com pedidos no banco antigo, avise antes do passo 3: a cópia dos dados é preparada junto.
5. **Manter acordado**: crie conta em cron-job.org → *Create cronjob* → URL `https://cardapioonline-q06k.onrender.com/api/ping` → a cada 10 minutos → salvar.
6. **Conferir**: abra `https://cardapioonline-q06k.onrender.com/api/health` → deve mostrar `"db":"ok"`.
7. Depois de conferir, o banco antigo do Render pode ser apagado (ou deixar expirar em 08/01/2027).

## Quando assinar (primeiras lojas pagando)

| Peça | Plano | Custo aprox. |
|---|---|---|
| Site | Render Starter (não dorme, sem o cron) | US$ 7/mês |
| Banco | Neon continua grátis até ~1 GB; depois Launch (paga o que usar) | US$ 0–15/mês |
| Backup | Neon guarda histórico para restaurar; no pago, mais dias | incluso |

Total para começar: **~US$ 7/mês**. Ver também `docs/CUSTOS.md`.
