import { NextResponse } from 'next/server';
import { withTenant } from '@/server/db';
import { can } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { storeForOrders } from '@/server/orders/admin';
import { isPeriod, periodBounds } from '@/server/reports/service';
import { salesCsv } from '@/server/reports/export';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { user, access } = await requireTenant();
  if (!access || !can(access, 'relatorios.exportar')) return NextResponse.json({ error: 'proibido' }, { status: 403 });
  const p = new URL(req.url).searchParams.get('periodo');
  const period = isPeriod(p) ? p : '7d';
  const ip = await clientIp();
  const csv = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    const { start, end } = periodBounds(period, new Date(), store.timezone);
    return salesCsv(tx, { tenantId: access.tenantId, userId: user.userId, ip }, store.id, store.timezone, period, start, end);
  });
  return new NextResponse(csv, { headers: {
    'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="vendas-${period}.csv"`, 'Cache-Control': 'no-store',
  } });
}
