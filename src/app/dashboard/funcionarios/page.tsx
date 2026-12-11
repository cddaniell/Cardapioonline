import type { Metadata } from 'next';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { assignableRoles, listStaff } from '@/server/staff/service';
import { formatPhone } from '@/lib/text';
import { ActiveToggle, AddStaffForm, RoleSelect } from './ui';

export const metadata: Metadata = { title: 'Funcionários' };
export const dynamic = 'force-dynamic';

const ROLE_HELP: Record<string, string> = {
  gerente: 'tudo, menos taxas da plataforma e exportar clientes',
  caixa: 'PDV, pedidos, mesas e caixa',
  atendente: 'pedidos e clientes',
  cozinha: 'vê os pedidos para preparar',
  garcom: 'mesas e comandas',
  entregador: 'tela de Entregas (endereço e mapa) e concluir entrega',
  financeiro: 'financeiro e relatórios',
  estoquista: 'estoque',
};

export default async function StaffPage() {
  const { user, access } = await requireTenant();
  if (!can(access, 'funcionarios.gerenciar')) return <><PageHeader title="Funcionários" /><EmptyState title="Seu papel não permite gerenciar a equipe." /></>;
  const { list, roles } = await withTenant(access.tenantId, async tx => ({ list: await listStaff(tx, access.tenantId, user.userId), roles: await assignableRoles(tx, access.roleKey) }));
  const editable = (roleKey: string, isMe: boolean) => !isMe && roleKey !== 'proprietario' && (roleKey !== 'gerente' || access.roleKey === 'proprietario');

  return (
    <>
      <PageHeader title="Funcionários" description="Cada pessoa entra com o próprio e-mail e senha e só vê o que o papel dela permite." />
      <Card className="mb-6 space-y-3">
        <h2 className="text-lg font-semibold">Cadastrar acesso</h2>
        <AddStaffForm roles={roles} />
        <details className="text-sm text-stone-600 dark:text-stone-400"><summary className="cursor-pointer font-medium">O que cada papel pode fazer</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{roles.map(r => <li key={r.key}><strong>{r.name}:</strong> {ROLE_HELP[r.key] ?? '—'}</li>)}</ul>
        </details>
      </Card>
      <h2 className="mb-3 text-lg font-semibold">Equipe ({list.filter(m => m.status === 'ativo').length} com acesso)</h2>
      <ul className="space-y-3" data-testid="equipe">
        {list.map(m => (
          <li key={m.membershipId}>
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{m.name}{m.isMe ? ' (você)' : ''} {m.status === 'ativo' ? null : <Badge tone="danger">Sem acesso</Badge>}</p>
                <p className="text-sm text-stone-600 dark:text-stone-400">{m.email}{m.whatsapp ? ` · ${formatPhone(m.whatsapp)}` : ''}</p>
                <p className="text-xs text-stone-500">{m.roleName}{m.lastLogin ? ` · último acesso ${m.lastLogin.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ' · ainda não entrou'}</p>
              </div>
              {editable(m.roleKey, m.isMe) && (
                <div className="flex flex-wrap items-center gap-2">
                  {m.status === 'ativo' && <RoleSelect membershipId={m.membershipId} current={m.roleKey} roles={roles} name={m.name} />}
                  <ActiveToggle membershipId={m.membershipId} active={m.status === 'ativo'} name={m.name} />
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
