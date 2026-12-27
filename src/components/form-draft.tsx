'use client';
import { useEffect, useRef } from 'react';

/**
 * Guarda o que a pessoa digitou num formulário enquanto ela sai (WhatsApp, outro app) e volta.
 * Se o navegador recarregar a página, os campos voltam preenchidos.
 *
 * - Só neste aparelho (localStorage), por 24 horas.
 * - Nunca guarda senha, campos ocultos, arquivos nem o aceite dos termos (o aceite é sempre um
 *   toque novo da pessoa).
 * - Some quando o envio dá certo (o formulário sai da tela depois de enviado).
 *
 * Uso: coloque <FormDraft id="cadastro-loja" /> dentro do <form>. Passe `again` com o estado do
 * formulário para preencher de novo depois que o envio voltar com erro.
 */
const TTL_MS = 24 * 60 * 60 * 1000;
const PREFIX = 'rascunho:';
const NEVER = new Set(['acceptTerms', 'aceite']);

type Saved = { at: number; values: Record<string, string | boolean> };

type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
function keep(el: Element): el is Campo {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return false;
  if (!el.name || NEVER.has(el.name)) return false;
  if (el instanceof HTMLInputElement && ['password', 'hidden', 'file', 'submit', 'button'].includes(el.type)) return false;
  return true;
}

export function readDraft<T>(id: string): T | null {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null');
    if (!v || typeof v.at !== 'number' || Date.now() - v.at > TTL_MS) { localStorage.removeItem(PREFIX + id); return null; }
    return v.values as T;
  } catch { return null; }
}
export function writeDraft(id: string, values: unknown) {
  try { localStorage.setItem(PREFIX + id, JSON.stringify({ at: Date.now(), values })); } catch { /* sem espaço: tudo bem */ }
}
export function clearDraft(id: string) {
  try { localStorage.removeItem(PREFIX + id); } catch { /* nada */ }
}

export function FormDraft({ id, again }: { id: string; again?: unknown }) {
  const ref = useRef<HTMLSpanElement>(null);
  const sent = useRef(false);

  // Preenche ao abrir e de novo quando o envio volta com erro (o React limpa o formulário).
  useEffect(() => {
    const form = ref.current?.closest('form');
    const saved = readDraft<Saved['values']>(id);
    if (!form || !saved) return;
    for (const el of Array.from(form.elements)) {
      if (!keep(el)) continue;
      const v = saved[el.name];
      if (v === undefined) continue;
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        el.checked = el.type === 'radio' ? v === el.value : v === true;
      } else if (typeof v === 'string' && !el.value) {
        el.value = v;
      }
    }
  }, [id, again]);

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const save = () => {
      const values: Saved['values'] = {};
      for (const el of Array.from(form.elements)) {
        if (!keep(el)) continue;
        if (el instanceof HTMLInputElement && el.type === 'checkbox') values[el.name] = el.checked;
        else if (el instanceof HTMLInputElement && el.type === 'radio') { if (el.checked) values[el.name] = el.value; }
        else values[el.name] = el.value;
      }
      writeDraft(id, values);
    };
    const submit = () => { sent.current = true; };
    form.addEventListener('input', save);
    form.addEventListener('change', save);
    form.addEventListener('submit', submit);
    return () => {
      form.removeEventListener('input', save);
      form.removeEventListener('change', save);
      form.removeEventListener('submit', submit);
      // Saiu da tela depois de enviar: deu certo, o rascunho não é mais necessário.
      if (sent.current) clearDraft(id);
    };
  }, [id]);

  return <span ref={ref} hidden />;
}
