import type { Domain } from "../types/function";

export function formatNumber(value: number, digits = 7, fallback = "未定义") {
  if (!Number.isFinite(value)) return fallback;
  if (value !== 0 && Math.abs(value) < 1e-6)
    return value
      .toExponential(digits - 1)
      .replace(/(\.\d*?[1-9])0+e/, "$1e")
      .replace(/\.0+e/, "e");
  return Number(value.toPrecision(digits)).toString();
}

export function formatDomain(domain: Domain): string {
  const format = (value: number) =>
    value === -Infinity
      ? "−∞"
      : value === Infinity
        ? "+∞"
        : Number(value.toPrecision(8)).toString();
  return `${domain.minInclusive ? "[" : "("}${format(domain.min)}, ${format(domain.max)}${domain.maxInclusive ? "]" : ")"}`;
}
