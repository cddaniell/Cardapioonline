import { db } from '../src/server/db';
import { drainWhatsappOutbox } from '../src/server/whatsapp/outbox';

async function main() {
  try {
    await drainWhatsappOutbox();
  } finally {
    await db().end();
  }
}

main().catch(() => {
  console.error('Não foi possível processar a fila de saída do WhatsApp.');
  process.exitCode = 1;
});
