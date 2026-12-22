import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/tarefas/whatsapp/route';
import { drainWhatsappOutbox } from '@/server/whatsapp/outbox';

vi.mock('@/server/whatsapp/outbox', () => ({ drainWhatsappOutbox: vi.fn() }));

const good = 'token-de-teste-para-agendamento-123';
const endpoint = 'https://app.example/api/tarefas/whatsapp';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('agendador da fila do WhatsApp', () => {
  it('fica desabilitado sem segredo', async () => {
    vi.stubEnv('WHATSAPP_OUTBOX_JOB_TOKEN', '');
    expect((await POST(new Request(endpoint))).status).toBe(404);
    expect(drainWhatsappOutbox).not.toHaveBeenCalled();
  });

  it('recusa token incorreto antes de processar a fila', async () => {
    vi.stubEnv('WHATSAPP_OUTBOX_JOB_TOKEN', good);
    const request = new Request(endpoint, { headers: { Authorization: 'Bearer incorreto' } });
    expect((await POST(request)).status).toBe(401);
    expect(drainWhatsappOutbox).not.toHaveBeenCalled();
  });

  it('processa quando a credencial é válida', async () => {
    vi.stubEnv('WHATSAPP_OUTBOX_JOB_TOKEN', good);
    const request = new Request(endpoint, { headers: { Authorization: 'Bearer ' + good } });
    expect((await POST(request)).status).toBe(200);
    expect(drainWhatsappOutbox).toHaveBeenCalledOnce();
  });
});
