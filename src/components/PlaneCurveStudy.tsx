import { useMemo, useState } from "react";
import {
  compileExpression,
  parseFiniteConstant,
} from "../services/expressionParser";
import { formatNumber } from "../utils/formatMath";
import type { GraphPoint } from "../types/function";
import GraphCanvas from "./GraphCanvas";

const defaults = {
  parametric: { first: "t-sin(t)", second: "1-cos(t)" },
  polar: { first: "1-cos(t)", second: "" },
};
export default function PlaneCurveStudy({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<keyof typeof defaults>("parametric");
  const [fields, setFields] = useState({
    ...defaults.parametric,
    min: "0",
    max: "2π",
    point: "π/2",
  });
  const [viewport, setViewport] = useState({ cx: Math.PI, cy: 1, scale: 45 });
  const model = useMemo(() => {
    try {
      const min = parseFiniteConstant(fields.min),
        max = parseFiniteConstant(fields.max);
      if (!(min < max)) throw new Error("参数终点须大于起点。");
      const a = compileExpression(fields.first, { variable: "t" });
      const b =
        mode === "parametric"
          ? compileExpression(fields.second, { variable: "t" })
          : undefined;
      const evaluate = (t: number) =>
        b
          ? { x: a(t), y: b(t) }
          : { x: a(t) * Math.cos(t), y: a(t) * Math.sin(t) };
      const segments: GraphPoint[][] = [];
      let segment: GraphPoint[] = [];
      for (let i = 0; i <= 1200; i++) {
        const point = evaluate(min + ((max - min) * i) / 1200);
        if (Number.isFinite(point.x) && Number.isFinite(point.y))
          segment.push(point);
        else if (segment.length) {
          segments.push(segment);
          segment = [];
        }
      }
      if (segment.length) segments.push(segment);
      return { min, max, segments, evaluate, radius: a };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "请核对表达式。",
      };
    }
  }, [fields.min, fields.max, fields.first, fields.second, mode]);

  const field = (key: keyof typeof fields, label: string) => (
    <label>
      {label}
      <input
        aria-label={label}
        value={fields[key]}
        onChange={(event) =>
          setFields({ ...fields, [key]: event.target.value })
        }
      />
    </label>
  );
  let t = NaN;
  try {
    t = parseFiniteConstant(fields.point);
  } catch {
    /* no observation */
  }
  const point =
    model.evaluate && t >= model.min && t <= model.max
      ? model.evaluate(t)
      : undefined;
  const next =
    point && model.evaluate
      ? model.evaluate(Math.min(model.max, t + (model.max - model.min) / 60))
      : undefined;
  function choose(kind: keyof typeof defaults) {
    setMode(kind);
    setFields({ ...defaults[kind], min: "0", max: "2π", point: "π/2" });
    setViewport(
      kind === "polar"
        ? { cx: -0.5, cy: 0, scale: 54 }
        : { cx: Math.PI, cy: 1, scale: 45 },
    );
  }
  return (
    <section className="plane-study" aria-label="参数方程与极坐标">
      <div className="plane-study-controls">
        <label>
          曲线{" "}
          <select
            aria-label="曲线类型"
            value={mode}
            onChange={(e) => choose(e.target.value as typeof mode)}
          >
            <option value="parametric">参数方程 · 摆线</option>
            <option value="polar">极坐标 · 心形线</option>
          </select>
        </label>
        <button type="button" onClick={onClose}>
          关闭曲线研究
        </button>
        {field("first", mode === "polar" ? "r(t)" : "x(t)")}
        {mode === "parametric" && field("second", "y(t)")}
        {field("min", "t 起点")}
        {field("max", "t 终点")}
        {field("point", "观察 t")}
        {model.min !== undefined && (
          <input
            type="range"
            aria-label="曲线参数滑块"
            min={model.min}
            max={model.max}
            step={(model.max - model.min) / 500}
            value={point ? t : model.min}
            onChange={(e) => setFields({ ...fields, point: e.target.value })}
          />
        )}
        {model.error && <p role="alert">{model.error}</p>}
        {point && (
          <small>
            坐标 ({formatNumber(point.x, 8)}, {formatNumber(point.y, 8)})
            {mode === "polar" && model.radius
              ? ` · r=${formatNumber(model.radius(t))}，θ=${formatNumber(t, 8)} 弧度`
              : ""}
            。虚线指向下一参数位置。
          </small>
        )}
      </div>
      <div className="plane-study-canvas">
        <GraphCanvas
          functions={[]}
          viewport={viewport}
          onViewportChange={setViewport}
          points={
            point && Number.isFinite(point.x) && Number.isFinite(point.y)
              ? [{ ...point, label: "t" }]
              : []
          }
          onPoint={() => {}}
          grid
          axes
          ticks
          referenceLines={[]}
          calculus={{
            curves: [
              { segments: model.segments ?? [], color: "#22788c" },
              ...(point &&
              next &&
              [point.x, point.y, next.x, next.y].every(Number.isFinite)
                ? [
                    {
                      segments: [[point, next]],
                      color: "#b15332",
                      dashed: true,
                    },
                  ]
                : []),
            ],
          }}
        />
      </div>
    </section>
  );
}
