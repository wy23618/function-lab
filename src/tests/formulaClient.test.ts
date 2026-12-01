import { describe, expect, it } from "vitest";
import { prepareFunction } from "../services/functionContext";
import {
  endpointMarkers,
  evaluateFunction,
  sampleFunction,
} from "../services/functionSampler";
import { slope } from "../services/analysisEngine";
import { derivativeChain } from "../services/calculusEngine";
import { buildPiecewise, readPieces } from "../services/piecewise";
import {
  encodeProject,
  decodeProject,
  validateFunctions,
} from "../services/projectStore";
import { formulaSlots } from "../utils/mathInput";

describe("formula client math", () => {
  it("preserves both singularities of a grouped exponent", () => {
    const fn = prepareFunction("|x|^[1/((1-x)(x-2))]");
    expect(evaluateFunction(fn, 1)).toBeNaN();
    expect(evaluateFunction(fn, 2)).toBeNaN();
    const samples = sampleFunction(fn, -1, 3, 79);
    expect(
      samples.every((segment) =>
        [1, 2].every(
          (point) => !(segment[0].x < point && segment.at(-1)!.x > point),
        ),
      ),
    ).toBe(true);
  });

  it("marks a removable discontinuity without filling it", () => {
    const fn = prepareFunction("(x^2-1)/(x-1)");
    expect(evaluateFunction(fn, 1)).toBeNaN();
    expect(endpointMarkers(fn, -2, 2)).toEqual([
      { x: 1, y: expect.closeTo(2, 5), filled: false },
    ]);
  });

  it("preserves gaps and computes the actual difference quotient at point branches", () => {
    const fn = prepareFunction(
      buildPiecewise([
        { expression: "x^2*sin(1/x)", condition: "x!=0" },
        { expression: "0", condition: "x=0" },
      ]),
    );
    expect(evaluateFunction(fn, 0)).toBe(0);
    expect(slope(fn, 0)).toBeCloseTo(0, 5);
    expect(evaluateFunction(derivativeChain(fn, 1)[0], 0)).toBeCloseTo(0, 5);
    expect(slope(prepareFunction("abs(x)"), 0)).toBeNaN();
    const linear = prepareFunction(
      buildPiecewise([
        { expression: "x", condition: "x!=0" },
        { expression: "0", condition: "x=0" },
      ]),
    );
    expect(evaluateFunction(derivativeChain(linear, 1)[0], 0)).toBeCloseTo(
      1,
      6,
    );
    expect(readPieces(fn.currentExpression)).toHaveLength(2);
    const gap = prepareFunction(
      buildPiecewise([
        { expression: "0", condition: "x<0" },
        { expression: "1", condition: "x∈[1,2]" },
      ]),
    );
    expect(evaluateFunction(gap, 0.5)).toBeNaN();
    expect(
      endpointMarkers(gap, -1, 3).map((marker) => [marker.x, marker.filled]),
    ).toEqual([
      [0, false],
      [1, true],
      [2, true],
    ]);
    expect(() =>
      buildPiecewise([
        { expression: "1", condition: "x>=0" },
        { expression: "2", condition: "x=0" },
      ]),
    ).toThrow("第 1 行与第 2 行");
  });

  it("keeps parameter values, identity and domain when replacing a named function", () => {
    const original = prepareFunction("f(x)=a sin(2x+pi/3); [0,2]");
    original.parameters!.a = 3;
    const linked = prepareFunction("g(x)=f(x+1)", 1, [original]);
    const [old, oldLinked] = validateFunctions(decodeProject(encodeProject([original, linked])));
    expect(old.sourceLatex).toBeUndefined();
    expect(old.parameters).toEqual({ a: 3 });
    expect(evaluateFunction(oldLinked, 0)).toBeCloseTo(evaluateFunction(old, 1));
    expect(evaluateFunction(oldLinked, 3)).toBeNaN();
    const next = prepareFunction("f(x)=a sin(3x+pi/3)", 0, [old], old);
    expect(next).toMatchObject({
      id: original.id,
      color: original.color,
      domain: original.domain,
      parameters: { a: 3 },
    });
    expect(evaluateFunction(next, -1)).toBeNaN();
    const caller = prepareFunction("g(x)=f(x+1)", 1, [next]);
    expect(evaluateFunction(caller, 0)).toBeCloseTo(evaluateFunction(next, 1));
    expect(() => prepareFunction("g(x)=f(x+1)")).toThrow();
  });

  it("locates the full nested exponent and denominator", () => {
    const source = "abs(x)^(1/((1-x)(x-2)))";
    const slots = formulaSlots(source);
    expect(
      slots.map((slot) => [slot.label, source.slice(slot.start, slot.end)]),
    ).toEqual([
      ["指数", "1/((1-x)(x-2))"],
      ["分子", "1"],
      ["分母", "(1-x)(x-2)"],
    ]);
  });
});
