/**
 * Number helpers that reproduce Java behaviour exactly.
 */

/** ScoringStrategy.clamp(): keep a score inside 0..100. */
export function clamp(score: number): number {
  if (score < 0.0) return 0.0;
  if (score > 100.0) return 100.0;
  return score;
}

/**
 * Java's String.format("%.Nf", value).
 *
 * Java rounds HALF_UP on the shortest decimal representation of the double. JavaScript's
 * Number.prototype.toFixed rounds on the exact binary value instead, so the two disagree on
 * values such as 1.005 (Java "1.01", toFixed "1.00"). The explanation texts of the allocation
 * engine are compared character by character with the Java output, so this port follows Java.
 */
export function javaFixed(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return String(value);
  const negative = value < 0 || Object.is(value, -0);
  const abs = Math.abs(value);

  // Shortest round-trip digits: "d.ddddde±x"
  const [mantissa, exponentText] = abs.toExponential().split('e');
  const digits = mantissa.replace('.', '');
  const exponent = parseInt(exponentText, 10);

  let intPart: string;
  let fracPart: string;
  if (exponent >= 0) {
    if (digits.length > exponent + 1) {
      intPart = digits.slice(0, exponent + 1);
      fracPart = digits.slice(exponent + 1);
    } else {
      intPart = digits + '0'.repeat(exponent + 1 - digits.length);
      fracPart = '';
    }
  } else {
    intPart = '0';
    fracPart = '0'.repeat(-exponent - 1) + digits;
  }

  let scaled: bigint;
  if (fracPart.length > decimals) {
    const roundUp = fracPart.charCodeAt(decimals) >= 53; // first dropped digit >= '5'
    scaled = BigInt(intPart + fracPart.slice(0, decimals));
    if (roundUp) scaled += 1n;
  } else {
    scaled = BigInt(intPart + fracPart.padEnd(decimals, '0'));
  }

  let text = scaled.toString();
  if (decimals > 0) {
    text = text.padStart(decimals + 1, '0');
    text = `${text.slice(0, text.length - decimals)}.${text.slice(text.length - decimals)}`;
  }
  return negative ? `-${text}` : text;
}
