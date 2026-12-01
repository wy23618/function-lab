import { fraction, parse, type MathNode, type OperatorNode } from "mathjs";
import { canonicalExpression } from "./functionContext";
import { unwrapParentheses } from "./piecewise";
import type { FunctionDefinition } from "../types/function";

type Rational = ReturnType<typeof fraction> & {
  add(other: Rational): Rational;
  sub(other: Rational): Rational;
  mul(other: Rational): Rational;
  div(other: Rational): Rational;
  neg(): Rational;
  compare(other: Rational): number;
  valueOf(): number;
};
type Coefficients = [Rational, Rational, Rational];
const rational = (value: number | bigint, denominator = 1n): Rational =>
  fraction(BigInt(value), denominator) as Rational;
const zero = rational(0),
  one = rational(1),
  two = rational(2),
  four = rational(4);

function decimal(value: number): Rational {
  if (!Number.isFinite(value)) throw new Error("nonfinite coefficient");
  const [coefficient, exp] = String(value).split("e");
  const [integral, fractional = ""] = coefficient.split(".");
  const power = Number(exp ?? 0) - fractional.length;
  const numerator = BigInt(integral + fractional);
  return power < 0
    ? rational(numerator, 10n ** BigInt(-power))
    : rational(numerator * 10n ** BigInt(power));
}

function extract(node: MathNode, depth = 0): Coefficients | undefined {
  if (depth > 80) return;
  const n = unwrapParentheses(node);
  if (n.type === "ConstantNode") {
    const value = (n as import("mathjs").ConstantNode).value;
    return typeof value === "number" && Number.isFinite(value)
      ? [decimal(value), zero, zero]
      : undefined;
  }
  if (n.type === "SymbolNode" && n.toString() === "x") return [zero, one, zero];
  if (n.type !== "OperatorNode") return;
  const { op, args } = n as OperatorNode;
  const a = extract(args[0], depth + 1);
  if (!a) return;
  if (args.length === 1)
    return op === "+"
      ? a
      : op === "-"
        ? [a[0].neg(), a[1].neg(), a[2].neg()]
        : undefined;
  let b = extract(args[1], depth + 1);
  if (!b) return;
  if (op === "+" || op === "-")
    return a.map((value, i) =>
      op === "+" ? value.add(b![i]) : value.sub(b![i]),
    ) as Coefficients;
  if (
    op === "/" &&
    b[0].compare(zero) !== 0 &&
    b[1].compare(zero) === 0 &&
    b[2].compare(zero) === 0
  )
    return a.map((value) => value.div(b![0])) as Coefficients;
  if (op === "^") {
    if (args[1].toString() === "1") return a;
    if (args[1].toString() !== "2") return;
    b = a;
  } else if (op !== "*") return;
  const [p, q, r] = a,
    [s, t, u] = b;
  if (
    r.mul(u).compare(zero) !== 0 ||
    q.mul(u).add(r.mul(t)).compare(zero) !== 0
  )
    return;
  return [
    p.mul(s),
    p.mul(t).add(q.mul(s)),
    p.mul(u).add(q.mul(t)).add(r.mul(s)),
  ];
}

export function polynomialCertificate(
  fn: FunctionDefinition,
  other?: FunctionDefinition,
) {
  const supported = (f: FunctionDefinition) =>
    f.kind === "function" &&
    f.domain.min === -Infinity &&
    f.domain.max === Infinity &&
    !f.domainConstraints?.length &&
    !f.differentiabilityChecks?.length &&
    !Object.keys(f.bindings ?? {}).length;
  if (!supported(fn) || (other && !supported(other))) return;
  try {
    const a = extract(parse(canonicalExpression(fn)));
    const b = other
      ? extract(parse(canonicalExpression(other)))
      : [zero, zero, zero];
    if (!a || !b) return;
    const [c, linear, squared] = a.map((value, index) => value.sub(b[index]));
    if (squared.compare(zero) === 0) {
      if (linear.compare(zero) !== 0)
        return { count: 1, tangent: false } as const;
      return {
        count: c.compare(zero) === 0 ? Infinity : 0,
        tangent: false,
      } as const;
    }
    const discriminant = linear.mul(linear).sub(four.mul(squared).mul(c));
    const sign = discriminant.compare(zero);
    const tangent = sign === 0;
    const contact = tangent
      ? linear.neg().div(two.mul(squared)).valueOf()
      : undefined;
    return { count: sign > 0 ? 2 : tangent ? 1 : 0, tangent, contact } as const;
  } catch {
    return undefined;
  }
}
