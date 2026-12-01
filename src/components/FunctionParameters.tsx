import { parseFiniteConstant } from "../services/expressionParser";
import type { FunctionDefinition } from "../types/function";
import { useMemo, useRef, useState } from "react";
function ParameterRow({
  name,
  value,
  locked,
  onChange,
  onGesture,
}: {
  name: string;
  value: number;
  locked: boolean;
  onChange: (v: number) => void;
  onGesture: (active: boolean) => void;
}) {
  const initial = useRef(value);
  const [editing, setEditing] = useState(false),
    [text, setText] = useState(String(value)),
    [inputError, setInputError] = useState(false),
    [minText, setMinText] = useState("-5"),
    [maxText, setMaxText] = useState("5"),
    [stepText, setStepText] = useState("0.01");
  const range = useMemo(() => {
    try {
      const min = parseFiniteConstant(minText),
        max = parseFiniteConstant(maxText),
        step = parseFiniteConstant(stepText);
      return max > min && step > 0 ? { min, max, step } : undefined;
    } catch {
      return undefined;
    }
  }, [minText, maxText, stepText]);
  return (
    <div className="parameter-row">
      <span>{name}（当前函数独立参数）</span>
      <input
        aria-label={`调节参数 ${name}`}
        type="range"
        min={range ? Math.min(range.min, value) : Math.min(-5, value)}
        max={range ? Math.max(range.max, value) : Math.max(5, value)}
        step={range?.step ?? 0.01}
        value={value}
        disabled={locked}
        onPointerDown={() => onGesture(true)}
        onPointerUp={() => onGesture(false)}
        onPointerCancel={() => onGesture(false)}
        onLostPointerCapture={() => onGesture(false)}
        onChange={(e) => {
          setEditing(false);
          setInputError(false);
          onChange(Number(e.target.value));
        }}
      />
      <input
        aria-label={`参数 ${name} 数值`}
        aria-invalid={inputError || undefined}
        type="text"
        value={editing ? text : value}
        disabled={locked}
        onFocus={() => {
          setText(String(value));
          setEditing(true);
        }}
        onBlur={() => { if (!inputError) setEditing(false); }}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(parseFiniteConstant(e.target.value));
            setInputError(false);
          } catch {
            setInputError(true);
          }
        }}
      />
      {inputError && <small role="alert">参数请输入有限常量。</small>}
      <details>
        <summary>参数范围</summary>
        <label>
          最小值{" "}
          <input
            aria-label={`参数 ${name} 最小值`}
            value={minText}
            onChange={(e) => setMinText(e.target.value)}
          />
        </label>
        <label>
          最大值{" "}
          <input
            aria-label={`参数 ${name} 最大值`}
            value={maxText}
            onChange={(e) => setMaxText(e.target.value)}
          />
        </label>
        <label>
          步长{" "}
          <input
            aria-label={`参数 ${name} 步长`}
            value={stepText}
            onChange={(e) => setStepText(e.target.value)}
          />
        </label>
        {!range && (
          <small role="alert">
            请输入有限范围，最大值须大于最小值，步长须大于零。
          </small>
        )}
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            setEditing(false);
            onChange(initial.current);
          }}
        >
          恢复初值
        </button>
      </details>
    </div>
  );
}
export default function FunctionParameters({
  fn,
  onChange,
  onGesture,
}: {
  fn?: FunctionDefinition;
  onChange: (fn: FunctionDefinition) => void;
  onGesture: (active: boolean) => void;
}) {
  if (!fn || !Object.keys(fn.parameters ?? {}).length || fn.calculusLink)
    return null;
  return (
    <div className="composer-parameters" aria-label="当前函数参数">
      {Object.entries(fn.parameters ?? {}).map(([name, value]) => {
        const update = (next: number) => {
          if (Number.isFinite(next))
            onChange({ ...fn, parameters: { ...fn.parameters, [name]: next } });
        };
        return (
          <ParameterRow
            key={`${fn.id}:${name}`}
            name={name}
            value={value}
            locked={fn.locked}
            onChange={update}
            onGesture={onGesture}
          />
        );
      })}
    </div>
  );
}
