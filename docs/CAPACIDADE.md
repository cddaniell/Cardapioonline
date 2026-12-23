# Capacidade: quantas lojas o sistema aguenta

## Resumo
- **10 lojas com folga.** Num teste de carga, 10 lojas receberam 20 pedidos por minuto cada (200 pedidos/min no total, uns 10 vezes o movimento de um pico normal), com clientes abrindo o cardápio e 3 telas do painel abertas por loja. Resultado: **nenhum erro**.
- O teste usou **um servidor só**, limitado a 1 processador e 5 conexões com o banco (igual a um servidor do site). Em produção o Firebase liga até 2 servidores quando precisa.
- **Limite medido** (1 servidor, rede lenta até o banco): uns 200 pedidos por minuto respondendo em menos de 1 segundo. Com 400 pedidos/min fica lento (6 a 10 s), mas continua sem erro e sem perder pedido.

## Resultados (23/12/2026)

10 lojas × 20 pedidos/min, 4 visitas ao cardápio por pedido, 3 telas do painel por loja, 2 minutos.

| | Banco no mesmo lugar | Com +12 ms de rede até o banco, antes das melhorias | Com +12 ms, depois das melhorias |
|---|---|---|---|
| Abrir o cardápio (mediana / p95) | 19 / 42 ms | 398 / 635 ms | **138 / 211 ms** |
| Enviar pedido | 15 / 47 ms | 554 / 799 ms | **283 / 354 ms** |
| Aviso de pedido novo no painel | 15 / 58 ms | 994 / 1.852 ms | **258 / 482 ms** |
| Lista de pedidos do painel | 31 / 94 ms | 1.059 / 1.769 ms | **324 / 511 ms** |
| Erros | 0 | 0 | 0 |

Os +12 ms simulam o caminho do servidor do site até o banco (o Supabase mede uns 6 ms em produção, então o teste é pessimista).

Estresse, com +12 ms e 1 servidor: 20 lojas (400 pedidos/min) → mediana de 6 s, 0 erros; 30 lojas (600 pedidos/min) → mediana de 18 s, 0 erros. O gargalo é o processador do servidor; um segundo servidor dobra o limite.

## Melhorias feitas por causa do teste (0.39.0)
- O cardápio público busca horários, entrega, categorias, produtos, Pix e avaliações **de uma vez** pela mesma conexão, em vez de uma consulta depois da outra.
- A marca da plataforma (nome, cores), lida em toda página, fica guardada 30 s no servidor.
- O aviso do painel (a cada 15 s) usa uma transação a menos, e a limpeza de Pix vencido roda no máximo 1 vez por minuto por loja.

## Repetir o teste
```bash
npm run build
# banco vazio só para o teste (nunca o de produção)
DATABASE_URL=postgres://.../cardapio_carga npx tsx scripts/migrate.ts
DATABASE_URL=postgres://.../cardapio_carga DB_POOL_MAX=5 PORT=3100 taskset -c 0 npm start &
DATABASE_URL=postgres://.../cardapio_carga BASE_URL=http://localhost:3100 \
  node --conditions=react-server --import tsx tests/load/carga.ts
```
Variáveis: `LOJAS` (10), `PEDIDOS_MIN_POR_LOJA` (20), `TELAS_POR_LOJA` (3), `SEGUNDOS` (120). O script cria lojas e pedidos de teste: **nunca** aponte para o banco de produção.

## Limites da hospedagem atual (para crescer além de 10 lojas)
| Item | Hoje | Quando mexer |
|---|---|---|
| Servidores (Firebase) | 0 a 2, 1 processador, 1 GB | Acima de ~50 lojas: subir `maxInstances`. |
| Servidor parado | `minInstances: 0`: a primeira visita depois de um tempo sem uso leva alguns segundos | Com lojas reais abertas, vale `minInstances: 1` (custo fixo pequeno; decisão sua). |
| Banco (Supabase grátis) | 500 MB; hoje 15 MB. Conexões: 5 por servidor | Perto de 400 MB ou de 50 lojas: plano pago do Supabase. |
| Backup | diário, testado, 30 dias (ver [BACKUP.md](BACKUP.md)) | — |
