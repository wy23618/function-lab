import type { IntegralImport } from "../utils/formulaImport";

const key = "function-lab-formula-library-v1";
export const formulaLengthLimit = 4000;
const capacity = 100;

export type SavedFormula = {
  latex: string;
  name?: string;
  graph?: string;
  domain?: string;
  integral?: IntegralImport;
};

function validText(value: unknown, max = formulaLengthLimit): value is string {
  return typeof value === "string" && value.length <= max;
}

function validate(value: unknown): SavedFormula | undefined {
  if (validText(value) && value.trim()) return { latex: value };
  if (!value || typeof value !== "object") return;
  const saved = value as Record<string, unknown>;
  if (!validText(saved.latex) || !saved.latex.trim()) return;
  const formula: SavedFormula = { latex: saved.latex };
  if (validText(saved.name, 100)) formula.name = saved.name;
  if (validText(saved.graph)) formula.graph = saved.graph;
  if (validText(saved.domain, 1000)) formula.domain = saved.domain;
  const integral = saved.integral as Record<string, unknown> | undefined;
  if (
    integral &&
    validText(integral.expression) &&
    validText(integral.lower) &&
    validText(integral.upper) &&
    typeof integral.definite === "boolean"
  ) {
    formula.integral = {
      expression: integral.expression,
      lower: integral.lower,
      upper: integral.upper,
      definite: integral.definite,
    };
  }
  return formula;
}

export function loadFormulas(): SavedFormula[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 2_500_000) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .flatMap((value) => {
            const formula = validate(value);
            return formula ? [formula] : [];
          })
          .slice(0, capacity)
      : [];
  } catch {
    return [];
  }
}

export function saveFormulas(formulas: SavedFormula[]) {
  if (formulas.length > capacity)
    throw new Error("已保存 100 条公式，请先删除一条。");
  localStorage.setItem(key, JSON.stringify(formulas));
}
