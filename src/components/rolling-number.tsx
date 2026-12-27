/**
 * Número que "rola" como um odômetro quando muda (inspirado nos contadores de placar).
 *
 * - Só os algarismos que mudaram entram rolando de baixo para cima, um depois do outro (35 ms).
 *   As casas iguais ficam paradas: a chave de cada casa é a posição contada da direita + o caractere.
 * - Roda uma vez quando o valor aparece ou muda (o painel se atualiza sozinho a cada pedido novo).
 *   Nada fica em loop.
 * - Quem pede menos movimento no aparelho vê o número parado.
 * - Leitor de tela e testes leem o valor inteiro de uma vez (o desenho de cada casa vem do CSS).
 * - Funciona sem JavaScript: é HTML e CSS do servidor.
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  const chars = Array.from(value);
  return (
    <span className={className}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="numero-rola">
        {chars.map((c, i) => {
          const fromRight = chars.length - i;
          return <span key={`${fromRight}:${c}`} className="numero-casa" data-c={c} style={{ '--i': i } as React.CSSProperties} />;
        })}
      </span>
    </span>
  );
}
