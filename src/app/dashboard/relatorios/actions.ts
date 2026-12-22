'use server';
import { runAction, type ActionState } from '@/server/action';
import { audit } from '@/server/audit';
import { requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { AppError } from '@/server/errors';
import { storeForOrders } from '@/server/orders/admin';
import { rateLimit } from '@/server/ratelimit';
import { managementAiEnabled, managementInsight } from '@/server/reports/insights';
import { isPeriod, periodBounds, salesReport } from '@/server/reports/service';

type InsightState = NonNullable<ActionState> & Awaited<ReturnType<typeof managementInsight>> | ActionState;

export async function analyzeReportAction(_: InsightState, form: FormData): Promise<InsightState> {
  const state = await runAction(form, async () => {
    const { access, user } = await requireTenant();
    requirePermission(access, 'relatorios.exportar');
    requireFeature(access.entitlements, 'ia');
    if (!managementAiEnabled()) throw new AppError('recurso_indisponivel', 'A análise por IA está desativada.');
    const period = form.get('period');
    if (!isPeriod(period)) throw new AppError('invalido', 'Selecione um período válido.');

    const report = await withTenant(access.tenantId, async tx => {
      const store = await storeForOrders(tx);
      const { start, end } = periodBounds(period, new Date(), store.timezone);
      await rateLimit(tx, `analise-gerencial:${access.tenantId}`, 10, 86400);
      const report = await salesReport(tx, store.id, store.timezone, start, end);
      if (!report.orders) throw new AppError('invalido', 'O período não tem vendas para analisar.');
      await audit(tx, { tenantId: access.tenantId, actorUserId: user.userId, targetType: 'store', targetId: store.id,
        action: 'relatorios.analise_solicitada', metadata: { period } });
      return report;
    });
    const insight = await managementInsight(period, report).catch(() => null);
    if (!insight) throw new AppError('recurso_indisponivel', 'A IA não retornou uma análise. Tente novamente mais tarde.');
    return { ok: true, ...insight };
  });
  return state;
}
