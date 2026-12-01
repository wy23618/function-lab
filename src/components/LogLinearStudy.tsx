import { logLinearRoots } from "../services/logLinear";
import type { GraphPoint } from "../types/function";

export function LogLinearStudy({
  input,
  a,
  onChange,
  onLocate,
}: {
  input: string;
  a: number;
  onChange: (value: string) => void;
  onLocate: (point: GraphPoint) => void;
}) {
  const roots = Number.isFinite(a) ? logLinearRoots(a) : [];
  return (
    <div>
      <p>ln(x) = a·x，定义域 x &gt; 0。ln(x)/x 在 e 处达到最大值 1/e。</p>
      <label>
        参数 a{" "}
        <input
          aria-label="方程参数 a"
          value={input}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {!Number.isFinite(a) ? (
        <p role="alert">参数请输入有限常量。</p>
      ) : (
        <>
          <p>
            完整定义域内有 {roots.length} 个解。
            {a === 1 / Math.E && "临界相切点为 (e, 1)。"}
          </p>
          {roots.map((x, index) =>
            Number.isFinite(x) && x > 0 ? (
              <button
                key={index}
                type="button"
                onClick={() => onLocate({ x, y: Math.log(x) })}
              >
                定位 x ≈ {Number(x.toPrecision(12))}
              </button>
            ) : (
              <span key={index}>第 {index + 1} 个解超出浮点显示范围。</span>
            ),
          )}
        </>
      )}
    </div>
  );
}
