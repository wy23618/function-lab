import { formatDomain } from "../utils/formatMath";
import { parseDomain } from "./expressionParser";
import type { Domain } from "../types/function";
import { ALL_DOMAIN } from "../types/function";
import { normalizeMathCharacters } from "../utils/userExpression";
import {
  parse,
  type MathNode,
  type ParenthesisNode,
  type ConditionalNode,
} from "mathjs";

export type Piece = { expression: string; condition: string };

export function conditionDomains(
  condition: string,
  variable: string,
): Domain[] {
  const value = normalizeMathCharacters(condition)
    .replace(/^(?:(?:if|当|若)\s*)/i, "")
    .replace(/≠/g, "!=")
    .trim();
  if (/^(otherwise|else|其他|其余|其它|否则)$/i.test(value))
    return [{ ...ALL_DOMAIN }];
  const interval = value.match(/^([A-Za-z])\s*∈\s*(.+)$/);
  if (interval) {
    if (interval[1] !== variable)
      throw new Error(`条件需使用自变量 ${variable}。`);
    return [parseDomain(interval[2], variable)];
  }
  const multiple = value.split(/\s+and\s+/i);
  if (multiple.length > 1) {
    let intersection = { ...ALL_DOMAIN };
    for (const item of multiple) {
      const itemDomain = parseDomain(item, variable);
      if (!intersects(intersection, itemDomain))
        throw new Error("成立条件为空。");
      intersection = {
        min: Math.max(intersection.min, itemDomain.min),
        max: Math.min(intersection.max, itemDomain.max),
        minInclusive:
          intersection.min === itemDomain.min
            ? intersection.minInclusive && itemDomain.minInclusive
            : intersection.min > itemDomain.min
              ? intersection.minInclusive
              : itemDomain.minInclusive,
        maxInclusive:
          intersection.max === itemDomain.max
            ? intersection.maxInclusive && itemDomain.maxInclusive
            : intersection.max < itemDomain.max
              ? intersection.maxInclusive
              : itemDomain.maxInclusive,
      };
    }
    return [intersection];
  }
  const point = value.match(/^([A-Za-z])\s*(!=|==|=)\s*(.+)$/);
  if (point) {
    if (point[1] !== variable)
      throw new Error(`条件需使用自变量 ${variable}。`);
    if (point[2] === "!=")
      return [
        parseDomain(`${variable}<${point[3]}`, variable),
        parseDomain(`${variable}>${point[3]}`, variable),
      ];
    return [parseDomain(`[${point[3]},${point[3]}]`, variable)];
  }
  if (!value) throw new Error("请填写成立条件。");
  return [parseDomain(value, variable)];
}

export function unwrapParentheses(node: MathNode): MathNode {
  let value = node;
  while (value.type === "ParenthesisNode")
    value = (value as ParenthesisNode).content;
  return value;
}

export function readPieces(expression: string): Piece[] {
  try {
    let node = unwrapParentheses(parse(expression));
    const pieces: Piece[] = [];
    while (node.type === "ConditionalNode" && pieces.length < 20) {
      const branch = node as ConditionalNode;
      pieces.push({
        expression: unwrapParentheses(branch.trueExpr).toString(),
        condition: unwrapParentheses(branch.condition).toString(),
      });
      node = unwrapParentheses(branch.falseExpr);
    }
    if (pieces.length && node.toString().replace(/\s/g, "") !== "0/0")
      pieces.push({ expression: node.toString(), condition: "其他" });
    return pieces;
  } catch {
    return [];
  }
}

function intersects(left: Domain, right: Domain) {
  const min = Math.max(left.min, right.min);
  const max = Math.min(left.max, right.max);
  if (min < max) return true;
  return (
    min === max &&
    (min !== left.min || left.minInclusive) &&
    (min !== right.min || right.minInclusive) &&
    (max !== left.max || left.maxInclusive) &&
    (max !== right.max || right.maxInclusive)
  );
}

export function buildPiecewise(pieces: Piece[], variable = "x") {
  if (!pieces.length || pieces.length > 20) throw new Error("请输入 1–20 段。");
  const domains: Domain[][] = [];
  const conditions = pieces.map(({ expression, condition }, index) => {
    if (!expression.trim()) throw new Error(`第 ${index + 1} 行缺少表达式。`);
    if (/^(otherwise|else|其他|其余|其它|否则)$/i.test(condition.trim())) {
      if (index !== pieces.length - 1)
        throw new Error("「其他」只能放在最后一行。");
      return "";
    }
    let spans;
    try {
      spans = conditionDomains(condition, variable);
    } catch (error) {
      throw new Error(
        `第 ${index + 1} 行条件：${error instanceof Error ? error.message : "请确认区间。"}`,
      );
    }
    const conflict = domains.findIndex((existing) =>
      existing.some((left) => spans.some((right) => intersects(left, right))),
    );
    if (conflict >= 0) {
      const overlap = domains[conflict].flatMap(left => spans.filter(right => intersects(left, right)).map(right => {
        const min = Math.max(left.min, right.min), max = Math.min(left.max, right.max);
        return formatDomain({ min, max,
          minInclusive: (min !== left.min || left.minInclusive) && (min !== right.min || right.minInclusive),
          maxInclusive: (max !== left.max || left.maxInclusive) && (max !== right.max || right.maxInclusive),
        });
      }));
      throw new Error(`第 ${conflict + 1} 行与第 ${index + 1} 行的条件在 ${overlap.join(" ∪ ")} 重叠。`);
    }
    domains.push(spans);
    const interval = condition
      .trim()
      .match(/^([A-Za-z])\s*∈\s*([[(])([^,]+),([^,]+)([\])])$/);
    if (interval) {
      const [span] = spans;
      const lower = Number.isFinite(span.min)
        ? `${variable}${span.minInclusive ? ">=" : ">"}(${interval[3]})`
        : "";
      const upper = Number.isFinite(span.max)
        ? `${variable}${span.maxInclusive ? "<=" : "<"}(${interval[4]})`
        : "";
      return (
        [lower, upper].filter(Boolean).join(" and ") ||
        `${variable}==${variable}`
      );
    }
    return normalizeMathCharacters(condition.trim())
      .replace(/^(?:if|当|若)\s*/i, "")
      .replace(/≤/g, "<=")
      .replace(/≥/g, ">=")
      .replace(/≠/g, "!=")
      .replace(/(?<![<>=!])=(?!=)/g, "==");
  });
  return pieces.reduceRight(
    (fallback, piece, index) =>
      conditions[index]
        ? `((${conditions[index]}) ? (${piece.expression.trim()}) : ${fallback})`
        : `(${piece.expression.trim()})`,
    "(0/0)",
  );
}
