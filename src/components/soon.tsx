/** Selo "Em breve" para o que ainda não funciona (ver src/lib/availability.ts). */
export function Soon({ className = '' }: { className?: string }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200 ${className}`}>Em breve</span>;
}
