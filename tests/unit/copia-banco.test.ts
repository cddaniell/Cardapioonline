import { describe, expect, it } from 'vitest';
import { copyOrder } from '../../scripts/copy-db';

const fk = (table: string, ref: string, cols: string[], optional: string[] = []) => ({ table, ref, cols, optional });

describe('ordem da cópia entre bancos', () => {
  it('copia quem é referenciado antes', () => {
    const { tables } = copyOrder(['orders', 'stores', 'tenants'], [fk('orders', 'stores', ['store_id']), fk('stores', 'tenants', ['tenant_id'])]);
    expect(tables).toEqual(['tenants', 'stores', 'orders']);
  });

  it('em ciclo, adia só a coluna opcional da FK composta', () => {
    const { tables, deferred } = copyOrder(['media_files', 'stores'], [
      fk('media_files', 'stores', ['store_id']),
      fk('stores', 'media_files', ['id', 'logo_media_id'], ['logo_media_id']),
    ]);
    expect(tables).toEqual(['stores', 'media_files']);
    expect([...(deferred.get('stores') ?? [])]).toEqual(['logo_media_id']);
  });

  it('auto-referência opcional é adiada', () => {
    const { deferred } = copyOrder(['categories'], [fk('categories', 'categories', ['parent_id'], ['parent_id'])]);
    expect([...(deferred.get('categories') ?? [])]).toEqual(['parent_id']);
  });

  it('recusa ciclo sem nenhuma coluna opcional', () => {
    expect(() => copyOrder(['a', 'b'], [fk('a', 'b', ['b_id']), fk('b', 'a', ['a_id'])])).toThrow(/Ciclo/);
  });
});
