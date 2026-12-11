import { NextResponse } from 'next/server';
import { withTenant } from '@/server/db';
import { can } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { storeForOrders } from '@/server/orders/admin';
import { customersCsv } from '@/server/reports/export';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { user, access } = await requireTenant();
  if (!access || !can(access, 'clientes.exportar')) return NextResponse.json({ error: 'proibido' }, { status: 403 });
  const ip = await clientIp();
  const csv = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    return customersCsv(tx, { tenantId: access.tenantId, userId: user.userId, ip }, store.id, store.timezone, new Date());
  });
  return new NextResponse(csv, { headers: {
    'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="clientes.csv"', 'Cache-Control': 'no-store',
  } });
}
