export type OcrUsage = { input: number; cached: number; output: number };

export function parseOcrUsage(value: unknown): OcrUsage | null {
  if (!value || typeof value !== "object") return null;
  const { input, cached, output } = value as Partial<OcrUsage>;
  if (
    typeof input !== "number" ||
    typeof cached !== "number" ||
    typeof output !== "number" ||
    ![input, cached, output].every(
      (amount) => Number.isSafeInteger(amount) && amount >= 0,
    ) ||
    cached > input
  )
    return null;
  return { input, cached, output };
}
