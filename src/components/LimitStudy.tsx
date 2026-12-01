import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import GraphCanvas from "./GraphCanvas";
import MathFormula from "./MathFormula";
import { limitCurves, limitWindow } from "../services/limitStudy";
import { constantValue } from "../services/calculusEngine";
import { parseFiniteConstant } from "../services/expressionParser";
import { sideTrend } from "../services/sideTrend";
import { formatNumber } from "../utils/formatMath";
import type {
  FunctionDefinition,
  GraphPoint,
  Viewport,
} from "../types/function";
import type { LimitImport } from "../utils/formulaImport";

const HEIGHT = 126;
type Curve = ReturnType<typeof limitCurves>[number];
const fmt = (n: number) => formatNumber(n, 9);

function readValue(sample: ReturnType<Curve["at"]>) {
  const extended = sample.extended;
  if (
    extended?.sign &&
    (!Number.isFinite(sample.value) || sample.value === 0)
  ) {
    const exponent = extended.logAbs / Math.LN10;
    return `${extended.sign < 0 ? "−" : "+"}10^(${fmt(exponent)})（数量级）`;
  }
  return fmt(sample.value);
}

function plotValues(
  curve: Curve,
  min: number,
  max: number,
  gap: number | undefined,
  fixedLogarithmic?: boolean,
) {
  const values =
    max > min && Number.isFinite(max - min)
      ? Array.from({ length: 301 }, (_, i) => {
          const x = min + (max - min) * (i / 300);
          return { x, ...curve.at(x) };
        })
      : [];
  const logarithmic =
    fixedLogarithmic ??
    values.some(
      ({ extended }) =>
        !!extended?.sign && (extended.logAbs > 70 || extended.logAbs < -70),
    );
  const asY = (sample: ReturnType<Curve["at"]>) =>
    logarithmic
      ? sample.extended?.logAbs === undefined
        ? NaN
        : sample.extended.logAbs / Math.LN10
      : Math.abs(sample.value) <= 1e150
        ? sample.value
        : NaN;
  const segments: GraphPoint[][] = [];
  let segment: GraphPoint[] = [];
  let previous = NaN,
    sign: number | undefined;
  for (const sample of values) {
    const y = asY(sample);
    const crossing = gap !== undefined && previous < gap && sample.x > gap;
    const signChanged =
      logarithmic && sign !== undefined && sample.extended?.sign !== sign;
    if (sample.x === gap || crossing || !Number.isFinite(y) || signChanged) {
      if (segment.length) segments.push(segment);
      segment = [];
    }
    if (sample.x !== gap && Number.isFinite(y))
      segment.push({ x: sample.x, y });
    previous = sample.x;
    sign = sample.extended?.sign;
  }
  if (segment.length) segments.push(segment);
  const ys = segments.flat().map((point) => point.y);
  const low = ys.length ? Math.min(...ys) : -1;
  const high = ys.length ? Math.max(...ys) : 1;
  const span = high > low ? high - low : Math.max(1, Math.abs(high) * 0.2);
  return { segments, logarithmic, low, high, span, asY };
}

function LimitChart({
  curve,
  panel,
  bounds: { min, max, gap },
  size: { width, height },
  x,
  onTrace,
}: {
  curve: Curve;
  panel: ReturnType<typeof plotValues>;
  bounds: ReturnType<typeof limitWindow>;
  size: { width: number; height: number };
  x: number;
  onTrace: (point: number) => void;
}) {
  const [view, setView] = useState<Viewport>();
  const baseScale = width / (max - min);
  const base: Viewport = {
    cx: min / 2 + max / 2,
    cy: panel.low / 2 + panel.high / 2,
    scale: baseScale,
  };
  const viewport = view ?? base;
  const scaleLimits = [baseScale / 16, baseScale * 32] as const;
  const visible = useMemo(() => {
    if (!view) return panel;
    const radius = width / view.scale / 2;
    return plotValues(
      curve,
      min === gap ? Math.max(min, view.cx - radius) : view.cx - radius,
      max === gap ? Math.min(max, view.cx + radius) : view.cx + radius,
      gap,
      panel.logarithmic,
    );
  }, [view, width, panel, curve, min, max, gap]);
  const sample = curve.at(x);
  const y = panel.asY(sample);

  function zoom(factor: number) {
    const scale = Math.max(
      scaleLimits[0],
      Math.min(scaleLimits[1], viewport.scale * factor),
    );
    setView({ ...viewport, scale });
  }

  return (
    <section className="limit-panel" aria-label={`${curve.label}图像`}>
      <div className="limit-panel-head">
        <strong>{curve.label}</strong>
        <MathFormula expression={curve.expression} />
        {panel.logarithmic && (
          <small title="纵轴为 log₁₀|值|，正负号见读数">log₁₀|值|</small>
        )}
        <output aria-label={`${curve.label}当前值`}>{readValue(sample)}</output>
        <div className="limit-chart-tools">
          <button
            type="button"
            aria-label={`放大${curve.label}图`}
            title="放大"
            disabled={viewport.scale >= scaleLimits[1]}
            onClick={() => zoom(1.5)}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`缩小${curve.label}图`}
            title="缩小"
            disabled={viewport.scale <= scaleLimits[0]}
            onClick={() => zoom(1 / 1.5)}
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`重置${curve.label}图`}
            title="重置"
            disabled={!view}
            onClick={() => setView(undefined)}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="limit-chart">
        <GraphCanvas
          functions={[]}
          referenceLines={gap === undefined ? [] : [{ a: 1, b: 0, c: -gap }]}
          points={[]}
          onPoint={() => {}}
          grid
          axes
          ticks={false}
          hideSelection
          showCurveLabels={false}
          viewport={viewport}
          verticalFactor={height / (1.25 * panel.span) / baseScale}
          onViewportChange={setView}
          scaleLimits={scaleLimits}
          onTrace={onTrace}
          traceOnHover
          calculus={{
            curves: [{ segments: visible.segments, color: curve.color }],
            probe: {
              x,
              points: Number.isFinite(y) ? [{ y, color: curve.color }] : [],
            },
          }}
        />
      </div>
    </section>
  );
}

export default function LimitStudy({
  fn,
  imported,
  initialTarget,
  onParameter,
  onConfirm,
  onClose,
}: {
  fn: FunctionDefinition;
  imported?: LimitImport;
  initialTarget: string;
  onParameter: (name: string, value: number) => void;
  onClose: () => void;
  onConfirm: () => boolean;
}) {
  const [confirmed, setConfirmed] = useState(!imported?.confirmWholeQuotient);
  const [targetText, setTargetText] = useState(
    imported?.target ?? initialTarget,
  );
  const [side, setSide] = useState<LimitImport["side"]>(
    imported?.side ?? "both",
  );
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(72);
  const [pointer, setPointer] = useState<number>();
  const [chartSize, setChartSize] = useState({ width: 520, height: HEIGHT });
  const chartBox = useRef<HTMLDivElement>(null);
  const [parameterDrafts, setParameterDrafts] = useState<
    Record<string, string>
  >({});
  const model = useMemo(() => {
    try {
      return { curves: limitCurves(fn) };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "无法计算该式。",
      };
    }
  }, [fn]);
  let target = NaN;
  try {
    target = constantValue(targetText, true);
  } catch {
    /* Field shows the error. */
  }
  const bounds = limitWindow(!Number.isNaN(target) ? target : 0, step, side);
  const { min, max, gap } = bounds;
  const valid =
    !Number.isNaN(target) && Number.isFinite(max - min) && max > min;
  const panels = useMemo(
    () =>
      confirmed && valid && min < max && model.curves
        ? model.curves.map((curve) => plotValues(curve, min, max, gap))
        : [],
    [confirmed, valid, model, min, max, gap],
  );
  const hasPanels = panels.length > 0;
  useEffect(() => {
    const element = chartBox.current;
    const chart = element?.querySelector<HTMLElement>(".limit-chart");
    if (!element || !chart) return;
    const observer = new ResizeObserver(() => {
      const width = Math.max(1, chart.clientWidth);
      const height = Math.max(1, chart.clientHeight);
      setChartSize((old) =>
        old.width === width && old.height === height ? old : { width, height },
      );
    });
    observer.observe(chart);
    return () => observer.disconnect();
  }, [hasPanels]);
  const x = pointer ?? min + ((max - min) * progress) / 100;
  const clearPoint = () => setPointer(undefined);
  function trend(direction: -1 | 1) {
    const ratio = model.curves?.[2];
    if (!ratio) return "未确认";
    const result = sideTrend((t) => ratio.at(t).value, target, direction);
    const tail = [8, 9, 10, 11].map(
      (power) =>
        ratio.at(
          Number.isFinite(target)
            ? target + direction * Math.max(1, Math.abs(target)) * 10 ** -power
            : Math.sign(target) * 10 ** power,
        ).extended,
    );
    const last = tail.at(-1);
    if (
      last?.sign &&
      tail.every(
        (sample, i) =>
          sample?.sign === last.sign &&
          (i === 0 || sample.logAbs > tail[i - 1]!.logAbs + Math.LN2),
      ) &&
      last.logAbs > 700
    )
      return last.sign > 0 ? "数量级样本向 +∞ 增长" : "数量级样本向 −∞ 增长";
    if (result.kind === "finite") return `≈ ${fmt(result.value!)}（采样）`;
    if (result.kind === "positive-infinity") return "样本向 +∞ 增长";
    if (result.kind === "negative-infinity") return "样本向 −∞ 增长";
    if (result.kind === "no-samples") return "未采到有限值";
    return "趋势未确认";
  }

  return (
    <section className="limit-study" aria-label="极限研究">
      <header>
        <strong>极限研究</strong>
        <button type="button" onClick={onClose}>
          返回函数图
        </button>
      </header>
      {!confirmed ? (
        <div className="limit-scope">
          <p>识别稿中，lim 只在分子里。请对照原题确认范围。</p>
          <MathFormula expression={fn.currentExpression} />
          {fn.sourceLatex && (
            <details>
              <summary>查看识别原文</summary>
              <code>{fn.sourceLatex}</code>
            </details>
          )}
          <button
            className="limit-next"
            type="button"
            onClick={() => {
              if (onConfirm()) setConfirmed(true);
            }}
          >
            按整个分式求极限
          </button>
        </div>
      ) : (
        <>
          <div className="limit-controls">
            <label>
              {fn.variable || "x"} 趋近于{" "}
              <input
                aria-label="极限目标值"
                value={targetText}
                onChange={(event) => {
                  setTargetText(event.target.value);
                  setStep(0);
                  clearPoint();
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setTargetText("0");
                setStep(0);
                clearPoint();
              }}
            >
              0
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetText("−∞");
                setStep(0);
                clearPoint();
              }}
            >
              −∞
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetText("+∞");
                setStep(0);
                clearPoint();
              }}
            >
              +∞
            </button>
            {Number.isFinite(target) && (
              <label>
                方向{" "}
                <select
                  aria-label="极限趋近方向"
                  value={side}
                  onChange={(event) => {
                    setSide(event.target.value as typeof side);
                    clearPoint();
                  }}
                >
                  <option value="both">两侧</option>
                  <option value="left">只看左边</option>
                  <option value="right">只看右边</option>
                </select>
              </label>
            )}
            <button
              type="button"
              disabled={step === 0}
              onClick={() => {
                setStep(step - 1);
                clearPoint();
              }}
            >
              上一级
            </button>
            <button
              className="limit-next"
              type="button"
              disabled={step === 12 || !valid}
              onClick={() => {
                setStep(step + 1);
                clearPoint();
              }}
            >
              {Number.isFinite(target) ? "再靠近一点" : "再看远十倍"}
            </button>
            {Object.entries(fn.parameters ?? {}).map(([name, value]) => (
              <label key={name}>
                {name}{" "}
                <input
                  aria-label={`极限参数 ${name}`}
                  value={parameterDrafts[name] ?? String(value)}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setParameterDrafts((prev) => ({ ...prev, [name]: raw }));
                    try {
                      onParameter(name, parseFiniteConstant(raw));
                    } catch {
                      /* keep unfinished input */
                    }
                  }}
                />
              </label>
            ))}
          </div>
          {!valid && (
            <p role="alert">目标请输入常量或 ±∞。区间太小时，点「上一级」。</p>
          )}
          {model.error && <p role="alert">{model.error}</p>}
          {valid && model.curves && (
            <>
              <div className="limit-probe">
                <label>
                  同步观察{" "}
                  <input
                    type="range"
                    aria-label="同步观察三幅图"
                    min={0}
                    max={100}
                    step={0.2}
                    value={(100 * (x - min)) / (max - min)}
                    onChange={(event) => {
                      setProgress(Number(event.target.value));
                      clearPoint();
                    }}
                  />
                </label>
                <span>
                  {fn.variable || "x"} = {fmt(x)} · 取样范围 [{fmt(min)},{" "}
                  {fmt(max)}]
                </span>
              </div>
              <div className="limit-panels" ref={chartBox}>
                {model.curves.map((curve, index) => {
                  const panel = panels[index];
                  if (!panel) return null;
                  return (
                    <LimitChart
                      key={`${curve.label}:${min}:${max}:${panel.logarithmic}`}
                      curve={curve}
                      panel={panel}
                      bounds={bounds}
                      size={chartSize}
                      x={x}
                      onTrace={(point) =>
                        setPointer(Math.min(max, Math.max(min, point)))
                      }
                    />
                  );
                })}
              </div>
              <div className="limit-trends">
                {imported && imported.side !== "both" && (
                  <p>原题要求{imported.side === "left" ? "左" : "右"}极限。</p>
                )}
                <dl>
                  {Number.isFinite(target) ? (
                    <>
                      {side !== "right" && (
                        <>
                          <dt>左侧趋近</dt>
                          <dd>{trend(-1)}</dd>
                        </>
                      )}
                      {side !== "left" && (
                        <>
                          <dt>右侧趋近</dt>
                          <dd>{trend(1)}</dd>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <dt>无穷远趋势</dt>
                      <dd>{trend(1)}</dd>
                    </>
                  )}
                </dl>
                <small>数值采样</small>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
