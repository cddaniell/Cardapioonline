// Copia todos os dados de um banco do sistema para outro (mudança de hospedagem), uma vez só.
// Roda junto com scripts/migrate.ts quando COPY_FROM_URL está definido (origem) e DATABASE_URL é o destino.
// Regras de segurança:
//  - só copia se o destino ainda não tiver lojas (nunca apaga dados de verdade);
//  - a origem é só lida;
//  - tudo numa transação no destino: ou copia tudo, ou nada;
//  - confere a quantidade de linhas de cada tabela antes de confirmar.
import postgres from 'postgres';

// optional: colunas da FK que aceitam NULL. Numa FK composta (MATCH SIMPLE), basta uma delas
// ficar NULL para o banco não conferir a FK naquele momento.
type Fk = { table: string; ref: string; cols: string[]; optional: string[] };

export async function copyDatabase(fromUrl: string, toUrl: string, log = console.log): Promise<boolean> {
  const src = postgres(fromUrl, { max: 1, onnotice: () => {} });
  const dst = postgres(toUrl, { max: 1, onnotice: () => {} });
  try {
    await src`SELECT set_config('app.scope', 'platform', false)`;
    await dst`SELECT set_config('app.scope', 'platform', false)`;

    const [{ n }] = await dst<{ n: number }[]>`SELECT count(*)::int AS n FROM stores`;
    if (n > 0) {
      log(`cópia ignorada: o destino já tem ${n} loja(s).`);
      return false;
    }

    const tables = (await src<{ t: string }[]>`
      SELECT c.relname::text AS t FROM pg_class c
      WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind = 'r' AND c.relname <> 'schema_migrations'
      ORDER BY 1`).map(r => r.t);
    const fks = (await src<Fk[]>`
      SELECT c.conrelid::regclass::text AS table, c.confrelid::regclass::text AS ref,
             array_agg(a.attname::text ORDER BY a.attnum) AS cols,
             coalesce(array_agg(a.attname::text ORDER BY a.attnum) FILTER (WHERE NOT a.attnotnull), '{}') AS optional
      FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace
      GROUP BY c.oid, c.conrelid, c.confrelid`).map(f => ({ ...f, table: bare(f.table), ref: bare(f.ref) }));

    const order = copyOrder(tables, fks);

    const counts: Record<string, number> = {};
    await dst.begin(async tx => {
      await tx`SELECT set_config('app.scope', 'platform', true)`;
      // Tira os dados iniciais que as migrations criaram (planos etc.): vêm todos da origem.
      await tx.unsafe(`TRUNCATE ${tables.map(q).join(', ')} CASCADE`);
      const fixes: { t: string; later: string[]; pk: string[]; rows: Record<string, unknown>[] }[] = [];
      for (const t of order.tables) {
        const identity = (await tx<{ a: string }[]>`
          SELECT attname::text AS a FROM pg_attribute
          WHERE attrelid = ${t}::regclass AND attidentity <> '' AND attnum > 0`).map(r => r.a);
        const later = [...(order.deferred.get(t) ?? [])];
        const pk = (await src<{ a: string }[]>`
          SELECT a.attname::text AS a FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
          WHERE i.indrelid = ${t}::regclass AND i.indisprimary`).map(r => r.a);
        if (later.length && !pk.length) throw new Error(`Tabela ${t} sem chave primária.`);

        let total = 0;
        const fix: Record<string, unknown>[] = [];
        // row_to_json mantém tudo exato (datas com microssegundos, bytea em hexadecimal, jsonb, listas).
        for await (const rows of src.unsafe(`SELECT row_to_json(x)::text AS j FROM ${q(t)} x`).cursor(500)) {
          const batch = rows.map(row => {
            const r = JSON.parse((row as unknown as { j: string }).j) as Record<string, unknown>;
            if (later.length) {
              const f: Record<string, unknown> = {};
              let filled = false;
              for (const c of pk) f[c] = r[c];
              for (const c of later) {
                f[c] = r[c];
                if (r[c] !== null) filled = true;
                r[c] = null;
              }
              if (filled) fix.push(f);
            }
            return r;
          });
          if (!batch.length) continue;
          const cols = Object.keys(batch[0]).map(q).join(', ');
          await tx.unsafe(
            `INSERT INTO ${q(t)} (${cols}) ${identity.length ? 'OVERRIDING SYSTEM VALUE ' : ''}` +
              `SELECT ${cols} FROM json_populate_recordset(NULL::${q(t)}, $1::text::json)`,
            [JSON.stringify(batch)],
          );
          total += batch.length;
        }
        if (fix.length) fixes.push({ t, later, pk, rows: fix });
        for (const col of identity) {
          await tx.unsafe(
            `SELECT setval(pg_get_serial_sequence($1, $2), GREATEST((SELECT coalesce(max(${q(col)}), 0) FROM ${q(t)}), 1))`,
            [t, col],
          );
        }
        counts[t] = total;
      }
      // Depois que todas as linhas existem, preenche as colunas que ficaram vazias por causa dos ciclos.
      for (const { t, later, pk, rows } of fixes) {
        for (let i = 0; i < rows.length; i += 500) {
          await tx.unsafe(
            `UPDATE ${q(t)} d SET ${later.map(c => `${q(c)} = j.${q(c)}`).join(', ')} ` +
              `FROM json_populate_recordset(NULL::${q(t)}, $1::text::json) j WHERE ${pk.map(c => `d.${q(c)} = j.${q(c)}`).join(' AND ')}`,
            [JSON.stringify(rows.slice(i, i + 500))],
          );
        }
      }
      for (const t of tables) {
        const [{ n: d }] = await tx.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${q(t)}`);
        const [{ n: s }] = await src.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${q(t)}`);
        if (d !== s) throw new Error(`Contagem não bate em ${t}: origem ${s}, destino ${d}.`);
      }
    });
    log(`cópia concluída: ${order.tables.length} tabelas; lojas ${counts.stores ?? 0}, pedidos ${counts.orders ?? 0}, usuários ${counts.users ?? 0}.`);
    return true;
  } finally {
    await src.end();
    await dst.end();
  }
}

/**
 * Ordem de cópia: quem é referenciado vem antes. Em ciclos e auto-referências, a coluna da FK
 * (que precisa aceitar NULL) entra vazia e é preenchida depois que todas as linhas existem.
 */
export function copyOrder(tables: string[], fks: Fk[]) {
  const deferred = new Map<string, Set<string>>();
  const isDeferred = (f: Fk) => f.optional.some(c => deferred.get(f.table)?.has(c));
  const defer = (f: Fk) => {
    if (!f.optional.length) throw new Error(`Chave estrangeira obrigatória em ciclo: ${f.table}(${f.cols.join(', ')}).`);
    const s = deferred.get(f.table) ?? new Set<string>();
    f.optional.forEach(c => s.add(c));
    deferred.set(f.table, s);
  };
  for (const f of fks) if (f.table === f.ref) defer(f);
  const edges = fks.filter(f => f.table !== f.ref);
  const out: string[] = [];
  const pending = new Set(tables);
  while (pending.size) {
    const ready = [...pending].filter(t => !edges.some(e => e.table === t && pending.has(e.ref) && !isDeferred(e)));
    if (ready.length) {
      for (const t of ready.sort()) { out.push(t); pending.delete(t); }
      continue;
    }
    const cut = edges.find(e => pending.has(e.table) && pending.has(e.ref) && !isDeferred(e) && e.optional.length > 0);
    if (!cut) throw new Error('Ciclo de chaves estrangeiras sem coluna opcional: cópia impossível.');
    defer(cut);
  }
  return { tables: out, deferred };
}

function q(id: string) {
  return '"' + id.replace(/"/g, '""') + '"';
}
function bare(name: string) {
  return name.replace(/^.*\./, '').replace(/"/g, '');
}
