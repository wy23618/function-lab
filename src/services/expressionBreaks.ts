import {
  parse,
  type MathNode,
  type OperatorNode,
  type ConditionalNode,
} from "mathjs";
import { compileExpression } from "./expressionParser";
import { conditionDomains, unwrapParentheses } from "./piecewise";
import type { FunctionDefinition } from "../types/function";

const cache = new WeakMap<FunctionDefinition, number[]>();
const syntax = new WeakMap<FunctionDefinition, MathNode>();
function expressionTree(fn: FunctionDefinition) {
  let node = syntax.get(fn);
  if (!node) {
    node = parse(fn.currentExpression);
    syntax.set(fn, node);
  }
  return node;
}

function affine(
  node: MathNode,
  fn: FunctionDefinition,
): [number, number] | undefined {
  const value = unwrapParentheses(node);
  const variable = fn.variable || "x";
  if (value.type === "SymbolNode" && value.toString() === variable)
    return [1, 0];
  let containsVariable = false;
  value.traverse((child) => {
    if (child.type === "SymbolNode" && child.toString() === variable)
      containsVariable = true;
  });
  if (!containsVariable) {
    try {
      const result = compileExpression(value.toString(), {
        variable,
        parameters: fn.parameters,
      })(0);
      if (Number.isFinite(result)) return [0, result];
    } catch {
      return;
    }
  }
  if (value.type !== "OperatorNode") return;
  const { op, args } = value as OperatorNode;
  if (!["+", "-", "*"].includes(op)) return;
  const left = affine(args[0], fn);
  if (!left) return;
  if (args.length === 1) return op === "-" ? [-left[0], -left[1]] : left;
  const right = affine(args[1], fn);
  if (!right) return;
  if (op === "+") return [left[0] + right[0], left[1] + right[1]];
  if (op === "-") return [left[0] - right[0], left[1] - right[1]];
  if (left[0] && right[0]) return;
  return [left[0] * right[1] + right[0] * left[1], left[1] * right[1]];
}

export function expressionBreaks(fn: FunctionDefinition, depth = 0): number[] {
  if (depth > 20) return [];
  const cached = cache.get(fn);
  if (cached) return cached;
  const result = new Set<number>([fn.domain.min, fn.domain.max]);
  function factors(node: MathNode) {
    const value = unwrapParentheses(node);
    if (value.type === "OperatorNode") {
      const { op, args } = value as OperatorNode;
      if (op === "*") {
        args.forEach(factors);
        return;
      }
      if (op === "^" && Number(args[1].toString()) > 0) {
        factors(args[0]);
        return;
      }
    }
    const coefficients = affine(value, fn);
    if (coefficients?.[0]) {
      result.add(-coefficients[1] / coefficients[0]);
      return;
    }
    // Only interpolate after proving that the syntax is a polynomial of degree <= 2.
    function degree(n: MathNode): number {
      const v = unwrapParentheses(n);
      if (v.type === "ConstantNode") return 0;
      if (v.type === "SymbolNode")
        return v.toString() === (fn.variable || "x") ? 1 : 0;
      if (v.type !== "OperatorNode") return Infinity;
      const { op, args } = v as OperatorNode;
      if (op === "+" || op === "-") return Math.max(...args.map(degree));
      if (op === "*") return args.map(degree).reduce((a, b) => a + b, 0);
      if (op === "^" && /^\d+$/.test(args[1].toString()))
        return degree(args[0]) * Number(args[1].toString());
      return Infinity;
    }
    if (degree(value) === 2) {
      try {
        const f = compileExpression(value.toString(), {
          variable: fn.variable || "x",
          parameters: fn.parameters,
        });
        const c = f(0),
          plus = f(1),
          minus = f(-1);
        const a = (plus + minus) / 2 - c,
          b = (plus - minus) / 2;
        const disc = b * b - 4 * a * c;
        if (a && disc >= 0) {
          result.add((-b - Math.sqrt(disc)) / (2 * a));
          result.add((-b + Math.sqrt(disc)) / (2 * a));
        }
      } catch {
        /* unsupported boundary */
      }
    }
  }
  function pullBack(node: MathNode, boundaries: number[]) {
    const coefficients = affine(node, fn);
    if (!coefficients?.[0]) return;
    const [scale, shift] = coefficients;
    for (const boundary of boundaries) {
      if (Number.isFinite(boundary)) result.add((boundary - shift) / scale);
    }
  }
  try {
    for (const constraint of fn.domainConstraints ?? []) {
      pullBack(parse(constraint.expression), [
        constraint.domain.min,
        constraint.domain.max,
      ]);
    }
    expressionTree(fn).traverse((node) => {
      if (node.type === "ConditionalNode") {
        const condition = unwrapParentheses(
          (node as ConditionalNode).condition,
        ).toString();
        try {
          conditionDomains(condition, fn.variable || "x").forEach((domain) => {
            result.add(domain.min);
            result.add(domain.max);
          });
        } catch {
          return;
        }
      } else if (node.type === "FunctionNode") {
        const call = node as MathNode & { name?: string; args: MathNode[] };
        if (!call.args[0]) return;
        if (["sqrt", "log", "ln"].includes(call.name ?? ""))
          factors(call.args[0]);
        const source = call.name && fn.bindings?.[call.name];
        if (source) pullBack(call.args[0], expressionBreaks(source, depth + 1));
      } else if (node.type === "OperatorNode") {
        const { op, args } = node as OperatorNode;
        if (op === "/") factors(args[1]);
      }
    });
  } catch {
    // Expressions already pass through the graph parser; unsupported cuts fall back to adaptive sampling.
  }
  const values = [...result]
    .filter(Number.isFinite)
    .sort((left, right) => left - right);
  cache.set(fn, values);
  return values;
}

/** Pixel-dependent features that cannot be represented by a fixed list of domain cuts. */
export function samplingFeatures(fn: FunctionDefinition, min: number, max: number, count: number) {
  const seeds: number[] = [], cuts: number[] = [];
  let unresolved = false;
  const step = (max - min) / count;
  try {
    expressionTree(fn).traverse(node => {
      if (node.type !== "FunctionNode") return;
      const call = node as MathNode & { name: string; args: MathNode[] };
      if (!call.args[0]) return;
      const argument = unwrapParentheses(call.args[0]);
      if (call.name === "tan") {
        const coeff = affine(argument, fn);
        if (!coeff?.[0]) return;
        const [a, b] = coeff;
        const lo = Math.ceil((Math.min(a * min + b, a * max + b) - Math.PI / 2) / Math.PI);
        const hi = Math.floor((Math.max(a * min + b, a * max + b) - Math.PI / 2) / Math.PI);
        if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || hi - lo > count / 2) { unresolved = true; return; }
        for (let k = lo; k <= hi; k++) cuts.push((Math.PI / 2 + k * Math.PI - b) / a);
      }
      if (argument.type !== "OperatorNode") return;
      const { op, args } = argument as OperatorNode;
      if (["sin", "cos"].includes(call.name) && op === "/") {
        const denom = affine(args[1], fn), num = affine(args[0], fn);
        if (denom?.[0] && num && !num[0] && num[1]) {
          const center = -denom[1] / denom[0];
          const radius = Math.sqrt(Math.abs(num[1] * step / denom[0]));
          unresolved ||= center + radius >= min && center - radius <= max;
        }
      }
      if (call.name !== "exp" || op !== "*") return;
      for (const [coefficient, power] of [[args[0], args[1]], [args[1], args[0]]]) {
        const multiplier = affine(coefficient, fn), term = unwrapParentheses(power);
        if (!multiplier || multiplier[0] || multiplier[1] >= 0 || term.type !== "OperatorNode") continue;
        const powered = term as OperatorNode;
        if (powered.op !== "^" || Number(powered.args[1].toString()) !== 2) continue;
        const base = affine(powered.args[0], fn);
        if (!base?.[0]) continue;
        const x0 = -base[1] / base[0], width = 1 / (Math.sqrt(-multiplier[1]) * Math.abs(base[0]));
        if (x0 < min || x0 > max) continue;
        seeds.push(...[x0 - width, x0, x0 + width].filter(x => x >= min && x <= max));
        unresolved ||= width < step;
      }
    });
  } catch { /* Other expressions still use the regular sample grid. */ }
  return { seeds, cuts, unresolved };
}

export function approximateSide(
  evaluate: (x: number) => number,
  point: number,
  direction: -1 | 1,
) {
  let previous = NaN;
  let converged = 0;
  let sample = NaN;
  for (let power = 3; power <= 11; power++) {
    const x = point + direction * Math.max(1, Math.abs(point)) * 10 ** -power;
    const value = evaluate(x);
    if (!Number.isFinite(value)) {
      previous = NaN;
      converged = 0;
      continue;
    }
    if (
      Number.isFinite(previous) &&
      Math.abs(value - previous) <= 1e-5 * (1 + Math.abs(value))
    ) {
      converged++;
      sample = value;
    } else converged = 0;
    previous = value;
  }
  return converged >= 2 ? sample : NaN;
}
