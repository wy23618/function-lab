import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { MathInputAction } from "../utils/mathInput";
import MathFormula from "./MathFormula";
import { buildPiecewise, readPieces, type Piece } from "../services/piecewise";

export const studyExamples = [
  ["三角", "sin(x)"],
  ["多项式", "x^3-3x"],
  ["指数", "e^x"],
  ["对数", "ln(1+x)"],
  ["竖线", "x=2"],
  ["反向直线", "x=2y+1"],
  ["横向抛物线", "x=y^2"],
  ["带参数", "a*sin(b*x)"],
  ["跳跃", "x<0 ? -1 : 2"],
  ["可去间断", "x==0 ? 2 : sin(x)/x"],
  ["无穷间断", "1/x"],
  ["可积奇点", "1/sqrt(abs(x))"],
  ["振荡", "sin(1/x)"],
  ["无穷积分", "exp(-x^2)"],
] as const;
export default function ComposerAssist({
  edit,
  onExpression,
  expression,
  variable = "x",
}: {
  edit: (action: MathInputAction, touch: boolean) => void;
  onExpression: (text: string) => void;
  expression: string;
  variable?: string;
}) {
  const [open, setOpen] = useState<"examples" | "piecewise" | null>(null);
  const assistRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (e: PointerEvent) => {
      if (!assistRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        assistRef.current
          ?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')
          ?.focus();
        setOpen(null);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [pieceError, setPieceError] = useState("");
  const [pieceVariable, setPieceVariable] = useState(variable);
  const [declaration, setDeclaration] = useState("");
  function updatePiece(index: number, change: Partial<Piece>) {
    setPieces(
      pieces.map((piece, row) =>
        row === index ? { ...piece, ...change } : piece,
      ),
    );
    setPieceError("");
  }
  function openPieces() {
    if (open === "piecewise") {
      setOpen(null);
      return;
    }
    const head = expression.match(
      /^\s*(?:[A-Za-z][A-Za-z0-9_]*\s*\(\s*([A-Za-z])\s*\)|y)\s*=\s*/,
    );
    const nextVariable = head?.[1] || variable;
    setPieceVariable(nextVariable);
    const [body] = expression.slice(head?.[0].length ?? 0).split(";");
    const existing = readPieces(body);
    setDeclaration(head?.[0] ?? "");
    setPieces(
      existing.length
        ? existing
        : [
            { expression: body || "-1", condition: `${nextVariable}<0` },
            { expression: "2", condition: `${nextVariable}>=0` },
          ],
    );
    setPieceError("");
    setOpen("piecewise");
  }
  const quick: [string, MathInputAction][] = [
    ["a/b", { type: "template", value: "($)/(1)", select: "1" }],
    ["x²", { type: "insert", value: "^2" }],
    ["√", { type: "wrap", prefix: "sqrt(", suffix: ")" }],
    ["sin", { type: "wrap", prefix: "sin(", suffix: ")" }],
    ["ln", { type: "wrap", prefix: "ln(", suffix: ")" }],
    ["π", { type: "insert", value: "π" }],
  ];
  return (
    <div className="composer-assist" ref={assistRef}>
      <div className="composer-shortcuts" aria-label="快捷数学输入">
        <details className="composer-symbols">
          <summary>常用符号</summary>
          <div className="composer-symbol-menu">
            {quick.map(([title, action]) => (
              <button
                key={title}
                type="button"
                aria-label={`插入 ${title}`}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => edit(action, false)}
              >
                {title}
              </button>
            ))}
          </div>
        </details>
        <button
          type="button"
          className={open === "examples" ? "active" : ""}
          aria-expanded={open === "examples"}
          onClick={() => setOpen(open === "examples" ? null : "examples")}
        >
          例题
          <ChevronDown size={11} />
        </button>
        <button
          type="button"
          className={open === "piecewise" ? "active" : ""}
          aria-expanded={open === "piecewise"}
          onClick={openPieces}
        >
          分段
        </button>
      </div>
      {open && (
        <div className="composer-library">
          <div className="composer-library-heading">
            <strong>
              {open === "examples" ? "点选公式即可编辑" : "分段函数"}
            </strong>
            <button
              type="button"
              aria-label="关闭输入辅助"
              onClick={() => setOpen(null)}
            >
              <X size={14} />
            </button>
          </div>
          {open === "examples" ? (
            <div className="composer-example-list">
              {studyExamples.map(([name, expression], i) => (
                <Fragment key={expression}>
                  {(i === 0 || i === 4 || i === 8) && (
                    <strong className="example-group">
                      {i === 0
                        ? "常见函数"
                        : i === 4
                          ? "方程与参数"
                          : "间断与反常积分"}
                    </strong>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onExpression(expression);
                      setOpen(null);
                    }}
                  >
                    <span>{name}</span>
                    <MathFormula expression={expression} />
                  </button>
                </Fragment>
              ))}
            </div>
          ) : (
            <div className="piecewise-builder">
              {pieces.map((piece, index) => (
                <div className="piecewise-row" key={index}>
                  <label>
                    表达式{" "}
                    <input
                      aria-label={`第 ${index + 1} 段表达式`}
                      value={piece.expression}
                      onChange={(event) =>
                        updatePiece(index, { expression: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    成立条件{" "}
                    <input
                      aria-label={`第 ${index + 1} 段成立条件`}
                      value={piece.condition}
                      placeholder={`${pieceVariable}=0`}
                      onChange={(event) =>
                        updatePiece(index, { condition: event.target.value })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={`删除第 ${index + 1} 段`}
                    disabled={pieces.length === 1}
                    onClick={() => {
                      setPieces(pieces.filter((_, row) => row !== index));
                      setPieceError("");
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                disabled={pieces.length >= 20}
                onClick={() =>
                  setPieces([...pieces, { expression: "", condition: "" }])
                }
              >
                添加一段
              </button>
              {pieceError && <small role="alert">{pieceError}</small>}
              <button
                type="button"
                className="primary"
                onClick={() => {
                  try {
                    const restriction = expression.includes(";")
                      ? expression.slice(expression.indexOf(";"))
                      : "";
                    onExpression(
                      declaration +
                        buildPiecewise(pieces, pieceVariable) +
                        restriction,
                    );
                    setOpen(null);
                  } catch (failure) {
                    setPieceError(
                      failure instanceof Error
                        ? failure.message
                        : "请检查分段条件。",
                    );
                  }
                }}
              >
                使用这个分段函数
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
