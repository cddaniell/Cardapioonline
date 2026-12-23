import 'server-only';

/**
 * Áudios do WhatsApp em texto, pelo Speech-to-Text do Google Cloud (API oficial, v2).
 * Usa a conta de serviço do próprio servidor (Firebase App Hosting / Cloud Run), pelo servidor
 * de metadados: não há chave para guardar. Liga com WHATSAPP_AUDIO_DRIVER=google.
 * O áudio vai só para o Google, só para virar texto, e não é guardado pelo sistema.
 */

type Env = Record<string, string | undefined>;

/** Áudios até 1 minuto (limite do reconhecimento direto). Mensagem de voz de 1 min tem ~150 KB. */
export const AUDIO_MAX_BYTES = 1_000_000;

export const transcriptionConfigured = (env: Env = process.env) => env.WHATSAPP_AUDIO_DRIVER?.trim() === 'google';

const metadataBase = (env: Env) => `http://${env.GCE_METADATA_HOST?.trim() || 'metadata.google.internal'}/computeMetadata/v1`;
let cached: { token: string; until: number } | null = null;
let cachedProject: string | null = null;

async function metadata(env: Env, path: string): Promise<Response> {
  return fetch(`${metadataBase(env)}/${path}`, { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3_000) });
}

async function accessToken(env: Env): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token;
  const res = await metadata(env, 'instance/service-accounts/default/token');
  if (!res.ok) throw new Error('Sem credencial do Google no servidor.');
  const d = await res.json() as { access_token?: string; expires_in?: number };
  if (!d.access_token) throw new Error('Sem credencial do Google no servidor.');
  cached = { token: d.access_token, until: Date.now() + Math.max(0, (Number(d.expires_in) || 300) - 60) * 1000 };
  return d.access_token;
}

async function projectId(env: Env): Promise<string> {
  const fromEnv = (env.GOOGLE_CLOUD_PROJECT ?? env.GCLOUD_PROJECT ?? '').trim();
  const id = fromEnv || cachedProject || (await (await metadata(env, 'project/project-id')).text()).trim();
  if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(id)) throw new Error('Projeto do Google não identificado.');
  if (!fromEnv) cachedProject = id;
  return id;
}

/** Transforma o áudio em texto (português do Brasil). Devolve null se não entender nada ou se falhar. */
/** Segundos cobrados: "15s" / "15.500s" do Google; sem isso, estimativa pelo tamanho (voz do WhatsApp ≈ 2 KB por segundo). */
export function billedSeconds(duration: string | undefined, bytes: number): number {
  const m = /^(\d+(?:\.\d+)?)s$/.exec(duration ?? '');
  return Math.max(1, Math.ceil(m ? Number(m[1]) : bytes / 2000));
}

export async function transcribe(audio: Buffer, env: Env = process.env, onBilled?: (seconds: number) => void): Promise<string | null> {
  if (!transcriptionConfigured(env) || !audio.length || audio.length > AUDIO_MAX_BYTES) return null;
  const [token, project] = await Promise.all([accessToken(env), projectId(env)]);
  const api = (env.SPEECH_API_URL?.trim() || 'https://speech.googleapis.com').replace(/\/$/, '');
  const model = env.WHATSAPP_AUDIO_MODEL?.trim() || 'long';
  const res = await fetch(`${api}/v2/projects/${project}/locations/global/recognizers/_:recognize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      config: { autoDecodingConfig: {}, languageCodes: ['pt-BR'], model, features: { enableAutomaticPunctuation: true } },
      content: audio.toString('base64'),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    if (res.status === 401) cached = null;
    throw new Error(`O Google não transcreveu o áudio (HTTP ${res.status}).`);
  }
  const d = await res.json() as { results?: { alternatives?: { transcript?: string }[] }[]; metadata?: { totalBilledDuration?: string } };
  onBilled?.(billedSeconds(d.metadata?.totalBilledDuration, audio.length));
  const text = (d.results ?? []).map(r => r.alternatives?.[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 1000) : null;
}

/** Só para testes: esquece a credencial guardada. */
export function resetTranscriptionCache() { cached = null; cachedProject = null; }
