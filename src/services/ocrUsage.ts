import { parseOcrUsage, type OcrUsage } from "../utils/ocrUsage";
const usageKey = "function-lab-ocr-usage-v1";
const emptyUsage = { input: 0, cached: 0, output: 0, calls: 0 };

export function loadOcrUsage() {
  try {
    const data = JSON.parse(localStorage.getItem(usageKey) ?? "null");
    const usage = parseOcrUsage(data);
    if (usage && Number.isSafeInteger(data.calls) && data.calls >= 0)
      return { ...usage, calls: data.calls as number };
  } catch {
    return emptyUsage;
  }
  return emptyUsage;
}

export function addOcrUsage(
  previous: ReturnType<typeof loadOcrUsage>,
  usage: OcrUsage,
) {
  const next = {
    input: previous.input + usage.input,
    cached: previous.cached + usage.cached,
    output: previous.output + usage.output,
    calls: previous.calls + 1,
  };
  try {
    localStorage.setItem(usageKey, JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export function formatOcrEstimate({ input, cached, output }: OcrUsage) {
  const peak =
    (cached * 0.006 + (input - cached) * 0.3 + output * 1.2) / 1_000_000;
  return peak > 0 ? `$${(peak / 2).toFixed(6)}–$${peak.toFixed(6)}` : "$0";
}
