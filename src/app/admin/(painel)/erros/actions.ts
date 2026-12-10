'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';

export async function resolveErrorAction(form: FormData) {
  await requirePlatformAdmin(['superadmin']);
  const id = z.coerce.number().int().positive().safeParse(form.get('id'));
  if (!id.success) return;
  await withPlatform(tx => tx`UPDATE app_errors SET resolved_at = now() WHERE id = ${id.data}`);
  revalidatePath('/admin/erros');
}
