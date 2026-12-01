import { approximateSide } from "./expressionBreaks";

export type SideTrend = {
  kind:
    | "finite"
    | "positive-infinity"
    | "negative-infinity"
    | "no-samples"
    | "unresolved";
  value?: number;
  samples: number;
};

/** Sampling describes local evidence only; it is not a proof of a limit or domain. */
export function sideTrend(
  evaluate: (x: number) => number,
  point: number,
  direction: -1 | 1,
): SideTrend {
  const scale = Math.max(1, Math.abs(point));
  const values: number[] = [];
  for (let exponent = 3; exponent <= 11; exponent++) {
    const x = Number.isFinite(point)
      ? point + direction * scale * 10 ** -exponent
      : Math.sign(point) * 10 ** exponent;
    if (x === point) continue;
    const value = evaluate(x);
    if (Number.isFinite(value)) values.push(value);
  }
  if (!values.length) return { kind: "no-samples", samples: 0 };
  const tail = values.slice(-4);
  const finite = Number.isFinite(point)
    ? approximateSide(evaluate, point, direction)
    : tail.length === 4 &&
        tail.every(
          (v) => Math.abs(v - tail[3]) < 1e-6 * (1 + Math.abs(tail[3])),
        )
      ? tail[3]
      : NaN;
  if (Number.isFinite(finite))
    return { kind: "finite", value: finite, samples: values.length };
  if (
    tail.length === 4 &&
    Math.abs(tail[3]) > 1e5 &&
    tail.every((v) => Math.sign(v) === Math.sign(tail[0])) &&
    tail.slice(1).every((v, i) => Math.abs(v) > 2 * Math.abs(tail[i]))
  )
    return {
      kind: tail[0] > 0 ? "positive-infinity" : "negative-infinity",
      samples: values.length,
    };
  return { kind: "unresolved", samples: values.length };
}
