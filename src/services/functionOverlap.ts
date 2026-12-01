import { parse } from "mathjs";
import { canonicalExpression } from "./functionContext";
import { conditionDomains, readPieces } from "./piecewise";
import { domainContains, isSmoothExpression } from "./expressionParser";
import type { Domain, FunctionDefinition } from "../types/function";
import { ALL_DOMAIN } from "../types/function";

type Branch = { expression: string; spans: Domain[] };

function layers(fn: FunctionDefinition): Branch[] | undefined {
  if (
    fn.kind !== "function" ||
    fn.domainConstraints?.length ||
    fn.differentiabilityChecks?.length ||
    Object.keys(fn.bindings ?? {}).length
  )
    return;
  try {
    const expression = canonicalExpression(fn);
    const pieces = readPieces(expression);
    const branches = pieces.length
      ? pieces.map((piece) => ({
          expression: parse(piece.expression).toString(),
          spans: conditionDomains(piece.condition, "x"),
        }))
      : [{ expression: parse(expression).toString(), spans: [ALL_DOMAIN] }];
    // Equality and coverage are only reported here when each branch is real
    // and defined on its entire declared interval.
    return branches.every((branch) =>
      isSmoothExpression(parse(branch.expression)),
    )
      ? branches
      : undefined;
  } catch {
    return undefined;
  }
}

function mergeAdjacent(spans: Domain[]) {
  const merged: Domain[] = [];
  for (const span of spans) {
    const previous = merged.at(-1);
    if (
      previous &&
      previous.max === span.min &&
      (previous.maxInclusive || span.minInclusive)
    ) {
      previous.max = span.max;
      previous.maxInclusive = span.maxInclusive;
    } else merged.push({ ...span });
  }
  return merged;
}

export function analyzeOverlap(
  a: FunctionDefinition,
  b: FunctionDefinition,
): { common: Domain[]; overlap: Domain[] } | undefined {
  const left = layers(a),
    right = layers(b);
  if (!left || !right) return;
  const edges = new Set([
    -Infinity,
    Infinity,
    a.domain.min,
    a.domain.max,
    b.domain.min,
    b.domain.max,
  ]);
  for (const branch of [...left, ...right])
    for (const span of branch.spans) {
      edges.add(span.min);
      edges.add(span.max);
    }
  const sorted = [...edges].sort((x, y) => x - y);
  function compare(x: number) {
    if (!domainContains(a.domain, x) || !domainContains(b.domain, x))
      return [false, false];
    const xBranch = left!.find((branch) =>
      branch.spans.some((domain) => domainContains(domain, x)),
    );
    const yBranch = right!.find((branch) =>
      branch.spans.some((domain) => domainContains(domain, x)),
    );
    return [
      !!xBranch && !!yBranch,
      !!xBranch && !!yBranch && xBranch.expression === yBranch.expression,
    ];
  }
  const common: Domain[] = [],
    overlap: Domain[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const min = sorted[i],
      max = sorted[i + 1];
    if (Number.isFinite(min)) {
      const [included, equal] = compare(min);
      const point = { min, max: min, minInclusive: true, maxInclusive: true };
      if (included) common.push(point);
      if (equal) overlap.push(point);
    }
    if (max === undefined) continue;
    const probe =
      min === -Infinity
        ? max === Infinity
          ? 0
          : max - Math.max(1, Math.abs(max))
        : max === Infinity
          ? min + Math.max(1, Math.abs(min))
          : min / 2 + max / 2;
    if (!(min < probe && probe < max)) continue;
    const [included, equal] = compare(probe);
    const interval = { min, max, minInclusive: false, maxInclusive: false };
    if (included) common.push(interval);
    if (equal) overlap.push(interval);
  }
  return { common: mergeAdjacent(common), overlap: mergeAdjacent(overlap) };
}
