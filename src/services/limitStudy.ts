import {
  parse,
  type MathNode,
  type OperatorNode,
  type FunctionNode,
} from "mathjs";
import { compileExpression, domainContains } from "./expressionParser";
import { expressionContext } from "./functionContext";
import { evaluateFunction } from "./functionSampler";
import { unwrapParentheses } from "./piecewise";
import type { FunctionDefinition } from "../types/function";

export interface Magnitude {
  sign: number;
  logAbs: number;
}
const zero: Magnitude = { sign: 0, logAbs: -Infinity };

function magnitude(value: number): Magnitude | undefined {
  if (!Number.isFinite(value)) return;
  return value === 0
    ? zero
    : { sign: Math.sign(value), logAbs: Math.log(Math.abs(value)) };
}

function combine(
  a: Magnitude | undefined,
  b: Magnitude | undefined,
  divide: boolean,
): Magnitude | undefined {
  if (!a || !b || (divide && !b.sign)) return;
  if (!a.sign || !b.sign) return zero;
  const logAbs = divide ? a.logAbs - b.logAbs : a.logAbs + b.logAbs;
  return Number.isFinite(logAbs)
    ? { sign: a.sign * b.sign, logAbs }
    : undefined;
}

function compileMagnitude(
  node: MathNode,
  fn: FunctionDefinition,
): (x: number) => Magnitude | undefined {
  const n = unwrapParentheses(node);
  const numeric = (part: MathNode) =>
    compileExpression(part.toString(), expressionContext(fn));
  if (n.type === "OperatorNode") {
    const { args, op } = n as OperatorNode;
    if (args.length === 2 && (op === "*" || op === "/")) {
      const left = compileMagnitude(args[0], fn),
        right = compileMagnitude(args[1], fn);
      return (x) => combine(left(x), right(x), op === "/");
    }
    if (
      args.length === 2 &&
      op === "^" &&
      unwrapParentheses(args[0]).toString() === "e"
    ) {
      const exponent = numeric(args[1]);
      return (x) => {
        const logAbs = exponent(x);
        return Number.isFinite(logAbs) ? { sign: 1, logAbs } : undefined;
      };
    }
  } else if (n.type === "FunctionNode") {
    const call = n as FunctionNode;
    if (call.fn.name === "exp" && call.args.length === 1) {
      const exponent = numeric(call.args[0]);
      return (x) => {
        const logAbs = exponent(x);
        return Number.isFinite(logAbs) ? { sign: 1, logAbs } : undefined;
      };
    }
  }
  const evaluate = numeric(n);
  return (x) => magnitude(evaluate(x));
}

export function limitCurves(fn: FunctionDefinition) {
  const root = unwrapParentheses(parse(fn.currentExpression));
  const ratio =
    root.type === "OperatorNode" && (root as OperatorNode).op === "/";
  const operands = ratio ? (root as OperatorNode).args : [root, parse("1")];
  const [num, den] = operands.map((node) => ({
    ...fn,
    currentExpression: node.toString(),
    calculusLink: undefined,
  }));
  function curve(
    label: string,
    body: FunctionDefinition,
    syntax: MathNode,
    color: string,
  ) {
    const stable = compileMagnitude(syntax, body);
    return {
      label,
      expression: body.currentExpression,
      color,
      at: (x: number) => {
        const value = evaluateFunction(body, x);
        const extended =
          domainContains(body.domain, x) &&
          !body.domainConstraints?.length &&
          !body.differentiabilityChecks?.length &&
          !body.calculusLink?.error
            ? stable(x)
            : magnitude(value);
        return { value, extended };
      },
    };
  }
  return [
    curve("分子", num, operands[0], "#237aa2"),
    curve("分母", den, operands[1], "#278366"),
    curve("比值", fn, root, "#b15332"),
  ] as const;
}

export function limitWindow(
  target: number,
  step: number,
  side: "left" | "right" | "both",
) {
  if (!Number.isFinite(target)) {
    const radius = 10 ** step;
    return target > 0
      ? { min: radius, max: 10 * radius, gap: undefined }
      : { min: -10 * radius, max: -radius, gap: undefined };
  }
  const radius = Math.max(1, Math.abs(target)) * 10 ** -step;
  return {
    min: side === "right" ? target : target - radius,
    max: side === "left" ? target : target + radius,
    gap: target,
  };
}
