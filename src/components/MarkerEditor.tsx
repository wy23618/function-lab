import { useEffect, useState } from "react";
import { parseFiniteConstant } from "../services/expressionParser";
import type { GraphPoint } from "../types/function";
export default function MarkerEditor({ point, onUpdate, onDelete, onLocate }: { point: GraphPoint; onUpdate: (p: GraphPoint) => void; onDelete: () => void; onLocate: () => void }) {
  const [name, setName] = useState(point.label || "");
  const [x, setX] = useState(String(point.x));
  const [y, setY] = useState(String(point.y));
  const [error, setError] = useState("");
  useEffect(() => { setName(point.label || ""); setX(String(point.x)); setY(String(point.y)); }, [point]);
  return <details><summary>{point.label || "标记"} ({Number(point.x.toPrecision(5))}, {Number(point.y.toPrecision(5))})</summary>
    {point.origin === "root" || point.origin === "intersection" ? <small>来源 {point.origin === "root" ? "零点分析" : "交点分析"}</small> : null}
    <label>名称 <input aria-label="标记名称" maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
    <label>x <input aria-label="标记横坐标" value={x} onChange={e => setX(e.target.value)} /></label>
    <label>y <input aria-label="标记纵坐标" value={y} onChange={e => setY(e.target.value)} /></label>
    <button type="button" onClick={() => { try { onUpdate({ ...point, x:parseFiniteConstant(x), y:parseFiniteConstant(y), label:name.trim() || undefined }); setError(""); } catch { setError("坐标请输入有限常量。"); } }}>保存标记</button>
    <button type="button" onClick={onLocate}>看附近</button>
    <button type="button" onClick={onDelete}>删除标记</button>
    {error && <small role="alert">{error}</small>}
  </details>;
}
