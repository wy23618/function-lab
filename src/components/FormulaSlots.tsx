import { formulaSlots } from "../utils/mathInput";

export default function FormulaSlots({
  expression,
  selection,
  caret,
  onSelect,
}: {
  expression: string;
  selection?: [number, number];
  caret?: number;
  onSelect: (start: number, end: number) => void;
}) {
  const slots = formulaSlots(expression);
  if (!slots.length) return null;
  const active = slots.findIndex(
    (slot) => slot.start === selection?.[0] && slot.end === selection[1],
  );
  const indexed = slots.map((slot, index) => ({ ...slot, index }));
  const distance = (slot: (typeof indexed)[number]) =>
    caret === undefined
      ? slot.index
      : Math.max(slot.start - caret, caret - slot.end, 0);
  const nearest = [...indexed].sort(
    (a, b) => distance(a) - distance(b) || a.end - a.start - (b.end - b.start),
  )[0].index;
  const nearby =
    slots.length <= 8
      ? indexed
      : [...indexed]
          .sort(
            (a, b) =>
              Number(b.index === active) - Number(a.index === active) ||
              distance(a) - distance(b),
          )
          .slice(0, 4)
          .sort((a, b) => a.index - b.index);
  const current = slots[active];
  const path = current
    ? slots
        .filter(
          (slot) => slot.start <= current.start && slot.end >= current.end,
        )
        .sort((a, b) => b.end - b.start - (a.end - a.start))
        .map((slot) => slot.label)
        .join(" → ")
    : "";
  return (
    <div className="formula-slots" aria-label="定位公式局部">
      {path && <small aria-label="当前位置">{path}</small>}
      {nearby.map((slot) => (
        <button
          type="button"
          key={`${slot.label}-${slot.start}-${slot.index}`}
          aria-pressed={slot.index === active}
          title={`第 ${slot.index + 1} 处 · ${slot.label} · 字符 ${slot.start + 1}–${slot.end}`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => onSelect(slot.start, slot.end)}
        >
          {slot.label}
          <span>{expression.slice(slot.start, slot.end)}</span>
        </button>
      ))}
      {slots.length > 8 && (
        <select
          aria-label="公式全部局部"
          value={active < 0 ? "" : active}
          onChange={(event) => {
            if (event.target.value === "") return;
            const part = slots[Number(event.target.value)];
            onSelect(part.start, part.end);
          }}
        >
          <option value="">全部位置</option>
          {indexed.map((slot) => (
            <option key={slot.index} value={slot.index}>
              {slot.index + 1}. {slot.label} ·{" "}
              {expression.slice(slot.start, slot.end).slice(0, 34)}
            </option>
          ))}
        </select>
      )}
      {slots.length > 1 && (
        <button
          type="button"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            const next =
              slots[active === -1 ? nearest : (active + 1) % slots.length];
            onSelect(next.start, next.end);
          }}
        >
          下一格
        </button>
      )}
    </div>
  );
}
