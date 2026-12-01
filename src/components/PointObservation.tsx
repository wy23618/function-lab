import { formatNumber } from "../utils/formatMath";
import type { LimitImport } from "../utils/formulaImport";
import { useMemo, useState } from "react";
import { localShape } from "../services/localShape";
import { sideTrend } from "../services/sideTrend";
import { parseFiniteConstant } from "../services/expressionParser";
import { expressionBreaks } from "../services/expressionBreaks";
import { evaluateFunction } from "../services/functionSampler";
import { slope } from "../services/analysisEngine";
import type { FunctionDefinition } from "../types/function";

export function observationX(text: string) {
  try {
    return parseFiniteConstant(text);
  } catch {
    return NaN;
  }
}

export default function PointObservation({
  fn,
  value,
  onChange,
  imported,
  tracing,
  onTraceToggle,
  onPin,
  onOpenLimit,
}: {
  fn: FunctionDefinition;
  value: string;
  onChange: (value: string) => void;
  imported?: LimitImport;
  tracing: boolean;
  onTraceToggle: () => void;
  onPin?: () => void;
  onOpenLimit?: () => void;
}) {
  const [limitTarget, setLimitTarget] = useState<"point" | "-inf" | "inf">(
    imported?.target === "-∞"
      ? "-inf"
      : imported?.target.endsWith("∞")
        ? "inf"
        : "point",
  );
  const [showShape, setShowShape] = useState(false);
  const x = observationX(value);
  const shape = useMemo(
    () => (showShape && Number.isFinite(x) ? localShape(fn, x) : undefined),
    [showShape, fn, x],
  );
  const evaluate = (point: number) => evaluateFunction(fn, point);
  const fmt = (value: number, fallback: string, approximate = false) =>
    (Number.isFinite(value) && approximate ? "≈ " : "") +
    formatNumber(value, 7, fallback);
  const describeSide = (direction: -1 | 1) => {
    const target =
      limitTarget === "point"
        ? x
        : limitTarget === "inf"
          ? Infinity
          : -Infinity;
    const trend = sideTrend(evaluate, target, direction);
    if (
      target === 0 &&
      trend.kind !== "no-samples" &&
      fn.currentExpression.replace(/\s/g, "") ===
        `sin(1/${fn.variable || "x"})` &&
      !fn.domainConstraints?.length &&
      !fn.differentiabilityChecks?.length
    )
      return "振荡，极限不存在";
    if (trend.kind === "finite") return fmt(trend.value!, "未确认有限值", true);
    if (trend.kind === "positive-infinity") return "数值趋势向 +∞（需核对）";
    if (trend.kind === "negative-infinity") return "数值趋势向 −∞（需核对）";
    if (trend.kind === "no-samples") return "该侧未采到有效值";
    return "趋势未确认";
  };
  const centerValue = Number.isFinite(x) ? evaluate(x) : NaN;
  const positiveExponential =
    /^exp\s*\(/.test(fn.currentExpression) &&
    /^exp\s*\([^(]*\)\s*$/.test(fn.currentExpression);
  const underflow = centerValue === 0 && positiveExponential;
  const h = Number.isFinite(x) ? Math.max(1, Math.abs(x)) * 1e-5 : NaN;
  const leftValue = evaluate(x - h),
    rightValue = evaluate(x + h);
  const points = [...expressionBreaks(fn)]
    .sort(
      (left, right) => Math.abs(left - (x || 0)) - Math.abs(right - (x || 0)),
    )
    .slice(0, 6);
  return (
    <section className="point-observation" aria-label="函数点观察">
      <label>
        x₀{" "}
        <input
          aria-label="观察横坐标 x₀"
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <button type="button" aria-pressed={tracing} onClick={onTraceToggle}>
        {tracing ? "切回平移" : "沿选中曲线观察"}
      </button>
      <button type="button" onClick={onPin} disabled={!onPin}>
        固定此点
      </button>
      {onOpenLimit && <button type="button" onClick={onOpenLimit}>分子、分母和比值</button>}
      {!Number.isFinite(x) && value.trim() && (
        <small role="alert">请输入有限常量，如 π/2。</small>
      )}
      {points.map((point) => (
        <button
          type="button"
          key={point}
          onClick={() => onChange(String(point))}
        >
          x = {fmt(point, "")}
        </button>
      ))}
      {imported && imported.side !== "both" && (
        <p>原题要求{imported.side === "left" ? "左" : "右"}极限。</p>
      )}
      <label>
        研究极限{" "}
        <select
          aria-label="极限目标"
          value={limitTarget}
          onChange={(e) => setLimitTarget(e.target.value as typeof limitTarget)}
        >
          <option value="point">有限点</option>
          <option value="-inf">−∞</option>
          <option value="inf">+∞</option>
        </select>
      </label>
      {limitTarget !== "point" && (
        <dl>
          <dt>无穷远趋势</dt>
          <dd>{describeSide(1)}</dd>
        </dl>
      )}
      {limitTarget === "point" && Number.isFinite(x) && (
        <dl>
          <dt>该点函数值</dt>
          <dd
            title={
              centerValue === 0
                ? "浮点计算值，可能受下溢或相消影响。"
                : String(centerValue)
            }
          >
            {underflow ? "正值在浮点计算中下溢" : fmt(centerValue, "无定义")}
          </dd>
          <dt>左侧趋近</dt>
          <dd>{describeSide(-1)}</dd>
          <dt>右侧趋近</dt>
          <dd>{describeSide(1)}</dd>
          <dt>左差商（h≈{fmt(h, "")})</dt>
          <dd>{fmt((centerValue - leftValue) / h, "不可用", true)}</dd>
          <dt>右差商（h≈{fmt(h, "")})</dt>
          <dd>{fmt((rightValue - centerValue) / h, "不可用", true)}</dd>
          <dt>双侧差商</dt>
          <dd>{fmt(slope(fn, x), "未确认可导", true)}</dd>
        </dl>
      )}
      <details onToggle={(event) => setShowShape(event.currentTarget.open)}>
        <summary>观察点附近的函数性态</summary>
        {shape && (
          <>
            <table>
              <thead>
                <tr>
                  <th>采样位置</th>
                  <th>f′ 符号</th>
                  <th>f″ 符号</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["左侧", shape.left, shape.leftCurvature],
                  ["右侧", shape.right, shape.rightCurvature],
                ].map(([label, a, b]) => (
                  <tr key={label}>
                    <th>{label}</th>
                    <td>
                      {a === 1
                        ? "+"
                        : a === -1
                          ? "−"
                          : a === 0
                            ? "0"
                            : "未确定"}
                    </td>
                    <td>
                      {b === 1
                        ? "+"
                        : b === -1
                          ? "−"
                          : b === 0
                            ? "0"
                            : "未确定"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small>
              每侧距观察点 {fmt(shape.step / 2, "")} 和 {fmt(shape.step, "")}{" "}
              处采样。
              {shape.extremum === "minimum"
                ? "疑似极小点。"
                : shape.extremum === "maximum"
                  ? "疑似极大点。"
                  : shape.extremum === "neither"
                    ? "附近样本有高有低。"
                    : "极值未确认。"}
            </small>
          </>
        )}
      </details>
    </section>
  );
}
