import { formatNumber } from "../utils/formatMath";
import { useMemo, useState } from "react";
import { parseFiniteConstant, splitConstants } from "../services/expressionParser";
import { evaluateFunction } from "../services/functionSampler";
import type { FunctionDefinition } from "../types/function";

const display = (value: number) => formatNumber(value, 10);

export default function ValueTable({
  current,
  functions,
  onLocate,
  onDifference,
}: {
  current: FunctionDefinition;
  functions: FunctionDefinition[];
  onLocate: (x: number, y: number) => void;
  onDifference: (other: FunctionDefinition) => void;
}) {
  const [input, setInput] = useState("-1, 0, 1");
  const [center, setCenter] = useState("0");
  const [otherId, setOtherId] = useState("");
  const [notice, setNotice] = useState("");
  const other = functions.find(
    (f) => f.id === otherId && f.kind === "function",
  );
  const rows = useMemo(
    () =>
      splitConstants(input)
        .filter((s) => s.trim())
        .map((text) => {
          try {
            const x = parseFiniteConstant(text);
            return {
              text,
              x,
              f: evaluateFunction(current, x),
              g: other ? evaluateFunction(other, x) : NaN,
            };
          } catch {
            return { text, x: NaN, f: NaN, g: NaN };
          }
        }),
    [input, current, other],
  );
  const table = [
    ["x", current.name, ...(other ? [other.name, "差值"] : [])],
    ...rows.map((row) => [
      row.text.trim(),
      display(row.f),
      ...(other ? [display(row.g), display(row.f - row.g)] : []),
    ]),
  ]
    .map((row) => row.join("\t"))
    .join("\n");
  return (
    <details className="value-table">
      <summary>数值表与函数比较</summary>
      <label>
        横坐标（逗号或换行分隔）
        <textarea
          aria-label="数值表横坐标"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={2}
        />
      </label>
      <label>
        趋近中心{" "}
        <input
          aria-label="数值表趋近中心"
          value={center}
          onChange={(e) => setCenter(e.target.value)}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          try {
            const c = parseFiniteConstant(center);
            setInput(
              [-3, -2, -1, 0, 1, 2, 3]
                .map((i) =>
                  i === 0
                    ? String(c)
                    : `${c}${i < 0 ? "-" : "+"}${10 ** (-4 + Math.abs(i))}`,
                )
                .join(", "),
            );
            setNotice("");
          } catch {
            setNotice("趋近中心请输入有限常量。");
          }
        }}
      >
        生成左右趋近
      </button>
      <label>
        比较函数{" "}
        <select
          aria-label="数值表比较函数"
          value={otherId}
          onChange={(e) => setOtherId(e.target.value)}
        >
          <option value="">不比较</option>
          {functions
            .filter((f) => f.id !== current.id && f.kind === "function")
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
        </select>
      </label>
      {other && (
        <button type="button" onClick={() => onDifference(other)}>
          绘制差函数
        </button>
      )}
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard
            .writeText(table)
            .then(() => setNotice("已复制表格。"))
            .catch(() => setNotice("无法访问剪贴板，请手动选择表格。"))
        }
      >
        复制表格
      </button>
      {notice && <p role="status">{notice}</p>}
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>x</th>
              <th>{current.name}</th>
              {other && (
                <>
                  <th>{other.name}</th>
                  <th>差值</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <button
                    type="button"
                    disabled={!Number.isFinite(r.x) || !Number.isFinite(r.f)}
                    onClick={() => onLocate(r.x, r.f)}
                  >
                    {r.text.trim()}
                  </button>
                </td>
                <td>{Number.isFinite(r.x) ? display(r.f) : "常量无效"}</td>
                {other && (
                  <>
                    <td>{display(r.g)}</td>
                    <td>{display(r.f - r.g)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small>数值为近似值，极小差值可能有误差。</small>
    </details>
  );
}
