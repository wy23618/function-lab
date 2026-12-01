import { canonicalExpression } from "./functionContext";
import type { Domain, FunctionDefinition } from "../types/function";

const closed = (min: number, max: number): Domain => ({
  min,
  max,
  minInclusive: Number.isFinite(min),
  maxInclusive: Number.isFinite(max),
});
export function inverseBranches(fn: FunctionDefinition): Domain[] {
  if (
    fn.kind !== "function" ||
    fn.domainConstraints?.length ||
    fn.differentiabilityChecks?.length ||
    Object.keys(fn.bindings ?? {}).length ||
    fn.domain.min !== -Infinity ||
    fn.domain.max !== Infinity
  )
    return [];
  const expression = canonicalExpression(fn).replace(/\s/g, "");
  switch (expression) {
    case "x^2":
      return [closed(0, Infinity), closed(-Infinity, 0)];
    case "sin(x)":
      return [
        closed(-Math.PI / 2, Math.PI / 2),
        closed(Math.PI / 2, (3 * Math.PI) / 2),
      ];
    default:
      return [];
  }
}
