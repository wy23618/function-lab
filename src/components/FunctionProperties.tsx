import { intervalShape } from "../services/intervalShape";
import { formatNumber } from "../utils/formatMath";
import { useMemo, useState } from "react";
import { canonicalExpression } from "../services/functionContext";
import { expressionBreaks } from "../services/expressionBreaks";
import { parity, roots } from "../services/analysisEngine";
import { parseFiniteConstant } from "../services/expressionParser";
import { formatDomain } from "../utils/formatMath";
import type { FunctionDefinition } from "../types/function";

const families: Record<
  string,
  {
    domain: string;
    range: string;
    period?: string;
    asymptotes?: string;
    extrema?: string;
  }
> = {
  "x^2": { domain: "ℝ", range: "[0, +∞)", extrema: "x=0 处取全局最小值 0" },
  "x^3": { domain: "ℝ", range: "ℝ", extrema: "无极值" },
  "x^4": { domain: "ℝ", range: "[0, +∞)", extrema: "x=0 处取全局最小值 0" },
  "abs(x)": {
    domain: "ℝ",
    range: "[0, +∞)",
    extrema: "x=0 处取全局最小值 0，且不可导",
  },
  "sin(x)": {
    domain: "ℝ",
    range: "[-1, 1]",
    period: "最小正周期 2π",
    extrema: "最大值 1，最小值 −1",
  },
  "cos(x)": {
    domain: "ℝ",
    range: "[-1, 1]",
    period: "最小正周期 2π",
    extrema: "最大值 1，最小值 −1",
  },
  "tan(x)": {
    domain: "ℝ ∖ {π/2 + kπ，k∈ℤ}",
    range: "ℝ",
    period: "最小正周期 π",
    asymptotes: "x=π/2+kπ",
  },
  "log(x)": {
    domain: "(0, +∞)",
    range: "ℝ",
    asymptotes: "x=0",
    extrema: "无极值",
  },
  "exp(x)": {
    domain: "ℝ",
    range: "(0, +∞)",
    asymptotes: "y=0",
    extrema: "无极值",
  },
  "1/x": {
    domain: "ℝ ∖ {0}",
    range: "ℝ ∖ {0}",
    asymptotes: "x=0、y=0",
    extrema: "无极值",
  },
};

export default function FunctionProperties({
  fn,
  min,
  max,
}: {
  fn: FunctionDefinition;
  min: number;
  max: number;
}) {
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<[string, string]>(["", ""]);
  const [answer, setAnswer] = useState("");
  const [shape, setShape] = useState<ReturnType<typeof intervalShape>>([]);
  const report = useMemo(() => {
    if (!open) return;
    let family: (typeof families)[string] | undefined;
    if (
      !fn.domainConstraints?.length &&
      !fn.differentiabilityChecks?.length &&
      !Object.keys(fn.bindings ?? {}).length &&
      fn.domain.min === -Infinity &&
      fn.domain.max === Infinity
    ) {
      try {
        family = families[canonicalExpression(fn).replace(/\s/g, "")];
      } catch {
        /* no exact family */
      }
    }
    return { family, parity: parity(fn), boundaries: expressionBreaks(fn) };
  }, [fn, open]);

  function search(view: boolean) {
    try {
      const [left, right] = view ? [min, max] : range.map(parseFiniteConstant);
      if (!(left < right)) throw new Error("右端点须大于左端点。");
      const points = roots(fn, left, right);
      setAnswer(
        `${view ? "当前视窗" : "手选区间"} [${left}, ${right}] ${points.length ? "零点候选 " + points.map((p) => Number(p.x.toPrecision(10))).join("、") : "暂未发现孤立零点"}`,
      );
    } catch (error) {
      setAnswer(
        error instanceof Error ? error.message : "请输入有限区间端点。",
      );
    }
  }

  function studyShape(view: boolean) {
    setShape([]);
    try {
      const [left, right] = view ? [min, max] : range.map(parseFiniteConstant);
      setShape(intervalShape(fn, left, right));
      setAnswer(
        `${view ? "当前视窗" : "手选区间"} [${formatNumber(left)}, ${formatNumber(right)}] 内的导数符号样本。`,
      );
    } catch (error) {
      setAnswer(
        error instanceof Error ? error.message : "暂无法求出导数符号。",
      );
    }
  }
  const showSign = (sign: number | undefined) =>
    sign === 1 ? "+" : sign === -1 ? "−" : sign === 0 ? "0" : "未确认";

  return (
    <details
      className="value-table"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>函数性质</summary>
      {report && (
        <>
          <dl>
            <dt>显式定义域限制</dt>
            <dd>{formatDomain(fn.domain)}</dd>
            <dt>实际定义域</dt>
            <dd>
              {report.family?.domain ?? "只列已识别边界和实数采样结果"}
              {report.boundaries.length > 0 &&
                ` · 边界候选 ${report.boundaries.slice(0, 20).join("、")}`}
            </dd>
            <dt>值域</dt>
            <dd>{report.family?.range ?? "暂未获得全定义域结论"}</dd>
            <dt>奇偶性</dt>
            <dd>
              {report.parity.kind}。{report.parity.explanation}
            </dd>
            <dt>周期</dt>
            <dd>{report.family?.period ?? "暂未自动判断"}</dd>
            <dt>极值</dt>
            <dd>{report.family?.extrema ?? "可在点观察检查附近样本"}</dd>
            <dt>渐近线</dt>
            <dd>{report.family?.asymptotes ?? "暂未自动判断"}</dd>
          </dl>
          <label>
            搜索左端点{" "}
            <input
              value={range[0]}
              onChange={(e) => setRange([e.target.value, range[1]])}
            />
          </label>
          <label>
            搜索右端点{" "}
            <input
              value={range[1]}
              onChange={(e) => setRange([range[0], e.target.value])}
            />
          </label>
          <button type="button" onClick={() => search(false)}>
            在手选区间找零点
          </button>
          <button type="button" onClick={() => search(true)}>
            在当前视窗找零点
          </button>
          <button type="button" onClick={() => studyShape(false)}>
            手选区间导数符号
          </button>
          <button type="button" onClick={() => studyShape(true)}>
            视窗内导数符号
          </button>
          {shape.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>采样区间</th>
                  <th>f′</th>
                  <th>f″</th>
                </tr>
              </thead>
              <tbody>
                {shape.map((row) => (
                  <tr key={row.left}>
                    <th>
                      ({formatNumber(row.left)}, {formatNumber(row.right)})
                    </th>
                    <td>{showSign(row.derivative)}</td>
                    <td>{showSign(row.curvature)}</td>
                  </tr>
                ))}
              </tbody>
              <caption>
                每个子区间内取三个点。符号不一致或出现未定义时标为未确认。
              </caption>
            </table>
          )}
          {answer && <p role="status">{answer}</p>}
        </>
      )}
    </details>
  );
}
