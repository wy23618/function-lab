export type MathInputAction =
  | { type: "insert"; value: string }
  | { type: "wrap"; prefix: string; suffix: string }
  | { type: "template"; value: string; select?: string }
  | {
      type:
        | "backspace"
        | "delete"
        | "left"
        | "right"
        | "home"
        | "end"
        | "selectAll"
        | "nextSlot"
        | "clear";
    };

export function formulaSlots(source: string) {
  const slots: { start: number; end: number; label: string }[] = [];
  const groups = new Map<number, number>();
  const openings: number[] = [];
  for (let index = 0; index < source.length; index++) {
    if (source[index] === "(" || source[index] === "[") openings.push(index);
    if (source[index] === ")" || source[index] === "]") {
      const opening = openings.pop();
      if (opening !== undefined) groups.set(opening, index);
    }
  }
  const atom = (index: number, direction: 1 | -1) => {
    while (/\s/.test(source[index] ?? "")) index += direction;
    if (direction === 1 && groups.has(index))
      return { start: index + 1, end: groups.get(index)! };
    if (direction === -1) {
      for (const [opening, closing] of groups)
        if (closing === index) return { start: opening + 1, end: closing };
    }
    if (direction === 1) {
      const length =
        source.slice(index).match(/^-?(?:\d+(?:\.\d+)?|[A-Za-zπ]+)/)?.[0]
          .length ?? 0;
      return { start: index, end: index + length };
    }
    const length =
      source.slice(0, index + 1).match(/(?:\d+(?:\.\d+)?|[A-Za-zπ]+)$/)?.[0]
        .length ?? 0;
    return { start: index + 1 - length, end: index + 1 };
  };
  const numerator = (index: number): { start: number; end: number } => {
    while (/\s/.test(source[index] ?? "")) index--;
    const term = atom(index, -1);
    const opening = term.start - 1;
    const callable =
      groups.get(opening) === index
        ? source.slice(0, opening).match(/[A-Za-z][A-Za-z0-9_]*\s*$/)?.[0]
        : undefined;
    if (callable) return { start: opening - callable.length, end: index + 1 };
    const prefix = source.slice(
      0,
      groups.get(opening) === index ? opening : term.start,
    );
    if (/\^\s*$/.test(prefix)) {
      const base = numerator(prefix.lastIndexOf("^") - 1);
      return { start: base.start, end: index + 1 };
    }
    return term;
  };
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === "/") {
      slots.push(
        { ...numerator(index - 1), label: "分子" },
        { ...atom(index + 1, 1), label: "分母" },
      );
    } else if (char === "^")
      slots.push({ ...atom(index + 1, 1), label: "指数" });
    else if (
      source.startsWith("sqrt", index) &&
      !/[A-Za-z]/.test(source[index - 1] ?? "")
    )
      slots.push({ ...atom(index + 4, 1), label: "根号内" });
  }
  return slots.filter(
    (slot) =>
      slot.end > slot.start && source.slice(slot.start, slot.end).trim(),
  );
}
export function editMathInput(
  text: string,
  start: number,
  end: number,
  action: MathInputAction,
) {
  start = Math.max(0, Math.min(text.length, start));
  end = Math.max(start, Math.min(text.length, end));
  let replacement = "",
    caret = start;
  switch (action.type) {
    case "template": {
      const selected = text.slice(start, end);
      const value = action.value.replace("$", selected || "x");
      const target =
        !selected && action.value.includes("$") ? "x" : action.select;
      const offset = target ? value.indexOf(target) : -1;
      return {
        text: text.slice(0, start) + value + text.slice(end),
        start: offset >= 0 ? start + offset : start + value.length,
        end:
          offset >= 0 ? start + offset + target!.length : start + value.length,
      };
    }
    case "left": {
      const pos = start === end ? Math.max(0, start - 1) : start;
      return { text, start: pos, end: pos };
    }
    case "right": {
      const pos = start === end ? Math.min(text.length, end + 1) : end;
      return { text, start: pos, end: pos };
    }
    case "home":
      return { text, start: 0, end: 0 };
    case "end":
      return { text, start: text.length, end: text.length };
    case "selectAll":
      return { text, start: 0, end: text.length };
    case "nextSlot": {
      const next = text.indexOf(")", end);
      const pos = next < 0 ? text.length : next + 1;
      return { text, start: pos, end: pos };
    }
    case "clear":
      return { text: "", start: 0, end: 0 };
    case "backspace":
      if (start === end && text[start - 1] === "(" && text[end] === ")") {
        start--;
        end++;
      } else if (start === end) start = Math.max(0, start - 1);
      caret = start;
      break;
    case "delete":
      if (start === end) end = Math.min(text.length, end + 1);
      break;
    case "insert":
      if (/^\^[23]$/.test(action.value)) {
        replacement =
          start < end
            ? `(${text.slice(start, end)})${action.value}`
            : `${start === 0 || /[+*/=(,?:−-]/.test(text[start - 1]) ? "x" : ""}${action.value}`;
        caret = start + replacement.length;
        break;
      }
      if (action.value === ")" && start === end && text[start] === ")")
        return { text, start: start + 1, end: start + 1 };
      if (action.value === "(" || action.value === "^") {
        const prefix = action.value === "(" ? "(" : "^(";
        replacement = prefix + text.slice(start, end) + ")";
        caret = start + prefix.length + end - start;
      } else {
        replacement = action.value;
        caret = start + replacement.length;
      }
      break;
    case "wrap":
      replacement = action.prefix + text.slice(start, end) + action.suffix;
      caret = start + action.prefix.length + end - start;
      break;
  }
  return {
    text: text.slice(0, start) + replacement + text.slice(end),
    start: caret,
    end: caret,
  };
}
