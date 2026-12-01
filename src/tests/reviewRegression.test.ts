import { limitCurves, limitWindow } from "../services/limitStudy";
import { polynomialCertificate } from "../services/polynomialCertificate";
import { intervalShape } from "../services/intervalShape";
import { analyzeOverlap } from "../services/functionOverlap";
import { buildPiecewise } from "../services/piecewise";
import { estimatePrincipalValue, integrate } from "../services/calculusEngine";
import { inverseBranches } from "../services/inverseBranches";
import { createInverse } from "../services/inverseEngine";
import { localShape } from "../services/localShape";
import { logLinearRoots } from "../services/logLinear";
import { describe, it, expect } from "vitest";
import { prepareFunction } from "../services/functionContext";
import { roots, intersections } from "../services/analysisEngine";
import { expressionBreaks } from "../services/expressionBreaks";
import { evaluateFunction, sampleFunction } from "../services/functionSampler";
import { parseFiniteConstant } from "../services/expressionParser";
import { sideTrend } from "../services/sideTrend";
import { formulaSlots } from "../utils/mathInput";
import { piAxisUsage } from "../utils/piTicks";
import { observationX } from "../components/PointObservation";

describe("review regressions", () => {
  it("distinguishes near roots independently of scaling", () => {
    for (const scale of ["1", "1e-12", "1e12"]) {
      for (const [term, count] of [
        ["", 1],
        ["-1e-8", 2],
        ["+1e-8", 0],
      ] as const) {
        const f = prepareFunction(`${scale}*((x-0.234)^2${term})`);
        expect(roots(f, -2, 2), `${scale} ${term}`).toHaveLength(count);
        expect(
          intersections(f, prepareFunction("0"), -2, 2),
          `${scale} ${term}`,
        ).toHaveLength(count);
      }
    }
  });
  it("recognizes quadratic boundaries and preserves holes", () => {
    for (const expression of [
      "(x^2-1)/(x^2-1)",
      "1/(x^2-1)",
      "sqrt(1-x^2)",
      "ln(x^2-1)",
    ]) {
      const f = prepareFunction(expression);
      expect(expressionBreaks(f)).toEqual([-1, 1]);
      const segments = sampleFunction(f, -2, 2, 160);
      expect(
        segments.every((s) =>
          [-1, 1].every((x) => !(s[0].x < x && s.at(-1)!.x > x)),
        ),
      ).toBe(true);
    }
    const f = prepareFunction("(x^2-1)/(x^2-1)");
    expect(evaluateFunction(f, 1)).toBeNaN();
    expect(evaluateFunction(f, -1)).toBeNaN();
  });
  it("accepts mathematical constants without accepting variables", () => {
    expect(observationX("π/2")).toBeCloseTo(Math.PI / 2);
    expect(parseFiniteConstant("1/e")).toBeCloseTo(1 / Math.E);
    expect(parseFiniteConstant("sqrt(2)")).toBeCloseTo(Math.SQRT2);
    expect(() => parseFiniteConstant("x+1")).toThrow();
  });
  it("keeps all formula positions and permits pi ticks only on x", () => {
    expect(
      formulaSlots(
        Array.from({ length: 30 }, (_, i) => `x^(${i + 1})`).join("+"),
      ).length,
    ).toBe(30);
    expect(piAxisUsage([], "pi-x")).toEqual({ x: true, y: false });
  });
  it("distinguishes sampled side trends without claiming proof", () => {
    expect(sideTrend((x) => Math.sin(x) / x, 0, 1).kind).toBe("finite");
    expect(sideTrend((x) => 1 / x, 0, -1).kind).toBe("negative-infinity");
    expect(sideTrend((x) => Math.sqrt(x), 0, -1).kind).toBe("no-samples");
    expect(sideTrend((x) => Math.sin(1 / x), 0, 1).kind).toBe("unresolved");
  });
  it("counts log equation solutions across the five parameter cases", () => {
    expect(logLinearRoots(-1)).toHaveLength(1);
    expect(logLinearRoots(0)).toEqual([1]);
    expect(logLinearRoots(0.1)).toHaveLength(2);
    expect(logLinearRoots(1 / Math.E)).toEqual([Math.E]);
    expect(logLinearRoots(1)).toEqual([]);
    const close = logLinearRoots(1 / Math.E - Number.EPSILON);
    expect(close[0]).toBeLessThan(Math.E);
    expect(close[1]).toBeGreaterThan(Math.E);
    expect(logLinearRoots(1e-20)[1]).toBeGreaterThan(1e20);
  });
  it("checks first and second derivative signs on both sides of a point", () => {
    expect(localShape(prepareFunction("x^3"), 0)).toMatchObject({
      left: 1,
      right: 1,
      centerDerivative: 0,
      extremum: "neither",
    });
    expect(localShape(prepareFunction("abs(x)"), 0)).toMatchObject({
      left: -1,
      right: 1,
      centerDerivative: NaN,
      extremum: "minimum",
    });
    expect(localShape(prepareFunction("x^4"), 0)).toMatchObject({
      leftCurvature: 1,
      rightCurvature: 1,
      extremum: "minimum",
    });
  });
  it("suggests reversible square and sine branches", () => {
    for (const expression of ["x^2", "sin(x)"]) {
      const fn = prepareFunction(expression);
      const branches = inverseBranches(fn);
      expect(branches).toHaveLength(2);
      for (const domain of branches)
        expect(createInverse({ ...fn, domain }).valid).toBe(true);
    }
  });
  it("tracks original domain boundaries through affine arguments of named functions", () => {
    const source = prepareFunction("f(x)=(x^2-1)/(x^2-1)");
    const caller = prepareFunction("g(x)=f(2*x+1)", 1, [source]);
    expect(expressionBreaks(caller)).toEqual([-1, 0]);
    expect(evaluateFunction(caller, 0)).toBeNaN();
    expect(evaluateFunction(caller, -1)).toBeNaN();
  });
  it("keeps a symmetric Cauchy PV separate from an ordinary improper integral", () => {
    const reciprocal = (x: number) => 1 / x;
    expect(integrate(reciprocal, -1, 1, [0]).status).toBe("unresolved");
    expect(estimatePrincipalValue(reciprocal, -1, 1, 0)?.value).toBeCloseTo(0);
  });
  it("avoids cancellation in the sine third-order remainder", () => {
    const fn = prepareFunction("(x-sin(x))/x^3");
    expect(evaluateFunction(fn, 1e-10)).toBeCloseTo(1 / 6, 14);
    expect(evaluateFunction(fn, 0)).toBeNaN();
  });
  it("finds overlap in one piece even though the other branch differs", () => {
    const f = prepareFunction(
      buildPiecewise([
        { expression: "x", condition: "x<0" },
        { expression: "2*x", condition: "其他" },
      ]),
    );
    const result = analyzeOverlap(f, prepareFunction("x"));
    expect(result?.common).toEqual([
      {
        min: -Infinity,
        max: Infinity,
        minInclusive: false,
        maxInclusive: false,
      },
    ]);
    expect(result?.overlap).toEqual([
      { min: -Infinity, max: 0, minInclusive: false, maxInclusive: false },
    ]);
  });
  it("seeds a narrow peak and splits known tangent poles", () => {
    const peak = prepareFunction("exp(-10000*(x-0.234)^2)");
    expect(sampleFunction(peak, -100, 100, 16).flat()).toContainEqual({
      x: 0.234,
      y: 1,
    });
    const tan = prepareFunction("tan(x)");
    for (const segment of sampleFunction(tan, -2, 2, 64)) {
      expect(
        [-Math.PI / 2, Math.PI / 2].some(
          (pole) => segment[0].x < pole && segment.at(-1)!.x > pole,
        ),
      ).toBe(false);
    }
  });
  it("distinguishes stationary points, corners, and same-sign curvature", () => {
    const signs = (input: string) =>
      intervalShape(prepareFunction(input), -1, 1).map((row) => [
        row.derivative,
        row.curvature,
      ]);
    expect(signs("x^3")).toEqual([
      [1, -1],
      [1, 1],
    ]);
    expect(signs("abs(x)").map(([first]) => first)).toEqual([-1, 1]);
    expect(signs("x^4").map(([, second]) => second)).toEqual([1, 1]);
  });
  it("certifies the root count for supported rational quadratics", () => {
    for (const scale of ["1", "1e-12", "1e12"]) {
      const f = (term: string) =>
        prepareFunction(`${scale}*((x-0.234)^2${term})`);
      expect(polynomialCertificate(f("+1e-8"))?.count).toBe(0);
      expect(
        polynomialCertificate(f("-1e-8"), prepareFunction("0"))?.count,
      ).toBe(2);
      expect(polynomialCertificate(f(""))?.tangent).toBe(true);
    }
    expect(
      polynomialCertificate(prepareFunction("(x^2-1)/(x^2-1)")),
    ).toBeUndefined();
  });
  it("keeps all quotient components synchronized and extends simple exponential magnitudes", () => {
    const [num, den, ratio] = limitCurves(prepareFunction("(x+1)*e^(1/x)/x"));
    expect(num.at(1).value).toBeCloseTo(2 * Math.E);
    expect(den.at(1).value).toBe(1);
    expect(ratio.at(1).value).toBeCloseTo(2 * Math.E);
    expect(ratio.at(0).value).toBeNaN();
    expect(ratio.at(0).extended).toBeUndefined();
    expect(num.at(0.001).value).toBeNaN();
    expect(num.at(0.001).extended?.logAbs).toBeGreaterThan(1000);
    expect(ratio.at(-0.001).extended).toMatchObject({ sign: -1 });
    expect(limitWindow(0, 2, "right")).toEqual({ min: 0, max: 0.01, gap: 0 });
    expect(limitWindow(-Infinity, 2, "both")).toEqual({
      min: -1000,
      max: -100,
      gap: undefined,
    });
  });
});
