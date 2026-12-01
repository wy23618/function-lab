import { derivativeChain } from "./calculusEngine";
import { expressionBreaks } from "./expressionBreaks";
import { evaluateFunction } from "./functionSampler";
import type { FunctionDefinition } from "../types/function";

const sign = (n: number) => (Number.isFinite(n) ? Math.sign(n) : undefined);

export function localShape(fn: FunctionDefinition, x: number) {
  const value = evaluateFunction(fn, x);
  const distance = Math.min(
    ...expressionBreaks(fn)
      .filter((b) => b !== x)
      .map((b) => Math.abs(b - x)),
  );
  const step = Math.min(1e-3 * Math.max(1, Math.abs(x)), distance / 4);
  const xs = [x - step, x - step / 2, x + step / 2, x + step];
  if (!Number.isFinite(value) || xs.includes(x)) return undefined;
  let first: FunctionDefinition | undefined,
    second: FunctionDefinition | undefined;
  try {
    [first] = derivativeChain(fn, 1);
    [second] = derivativeChain(first, 1);
  } catch {
    /* Show whichever derivative is supported. */
  }
  const stable = (a: number | undefined, b: number | undefined) =>
    a === b ? a : undefined;
  const signs = (curve?: FunctionDefinition) => {
    const [a, b, c, d] = xs.map((t) =>
      curve ? sign(evaluateFunction(curve, t)) : undefined,
    );
    return [stable(a, b), stable(c, d)] as const;
  };
  const [left, right] = signs(first);
  const [leftCurvature, rightCurvature] = signs(second);
  const centerDerivative = first ? evaluateFunction(first, x) : NaN;
  const offsets = xs.map((t) => sign(evaluateFunction(fn, t) - value));
  return {
    x,
    step,
    left,
    right,
    leftCurvature,
    rightCurvature,
    centerDerivative,
    extremum: offsets.every((offset) => offset === 1)
      ? "minimum"
      : offsets.every((offset) => offset === -1)
        ? "maximum"
        : offsets.includes(1) && offsets.includes(-1)
          ? "neither"
          : "unresolved",
  };
}
