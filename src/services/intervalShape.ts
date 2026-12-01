import { roots } from "./analysisEngine";
import { derivativeChain } from "./calculusEngine";
import { expressionBreaks } from "./expressionBreaks";
import { evaluateFunction } from "./functionSampler";
import type { FunctionDefinition } from "../types/function";

export function intervalShape(
  fn: FunctionDefinition,
  min: number,
  max: number,
) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max)
    throw new Error("请输入两端有限且非空的搜索区间。");
  const [first, second] = derivativeChain(fn, 2);
  const boundaries = [
    ...new Set([
      ...expressionBreaks(fn),
      ...expressionBreaks(first),
      ...expressionBreaks(second),
      ...roots(first, min, max).map((point) => point.x),
      ...roots(second, min, max).map((point) => point.x),
    ]),
  ]
    .filter((x) => x > min && x < max)
    .sort((a, b) => a - b);
  if (boundaries.length > 40)
    throw new Error("当前区间的分界点较多，请缩小研究范围。");
  const limits = [min, ...boundaries, max];
  return limits.slice(1).map((right, index) => {
    const left = limits[index];
    const xs = [0.23, 0.5, 0.77].map(
      (ratio) => (1 - ratio) * left + ratio * right,
    );
    const sign = (source: FunctionDefinition) => {
      const values = xs.map((x) => evaluateFunction(source, x));
      if (!values.every(Number.isFinite)) return undefined;
      return values.every((value) => Math.sign(value) === Math.sign(values[0]))
        ? Math.sign(values[0])
        : undefined;
    };
    return { left, right, derivative: sign(first), curvature: sign(second) };
  });
}
