import katex from "katex";
import {
  buildPiecewise,
  conditionDomains,
  type Piece,
} from "../services/piecewise";

const functions = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "sinh",
  "cosh",
  "tanh",
  "arcsin",
  "arccos",
  "arctan",
  "ln",
  "log",
  "lg",
  "exp",
]);
const aliases: Record<string, string> = {
  arcsin: "asin",
  arccos: "acos",
  arctan: "atan",
};
const reciprocals: Record<string, string> = {
  cot: "tan",
  sec: "cos",
  csc: "sin",
};
const operators: Record<string, string> = {
  "−": "-",
  "⋅": "*",
  "·": "*",
  "×": "*",
  "÷": "/",
  "≤": "<=",
  "≥": ">=",
  "≠": "!=",
  "∣": "|",
  "⌊": "⌊",
  "⌋": "⌋",
  "⌈": "⌈",
  "⌉": "⌉",
};
const text = (node: Element | undefined) => node?.textContent?.trim() ?? "";
const children = (node: Element) => Array.from(node.children);
const isSpacing = (node: Element) =>
  node.localName === "mspace" || (node.localName === "mtext" && !text(node));

function cases(table: Element, variable: string) {
  const rows = children(table);
  if (!rows.length || rows.length > 20) throw new Error();
  const pieces: Piece[] = rows.map((row) => {
    const [value, condition, extra] = children(row);
    if (row.localName !== "mtr" || !value || !condition || extra)
      throw new Error();
    return {
      expression: convert(value, variable),
      condition: readCondition(condition),
    };
  });
  return buildPiecewise(pieces, variable);
}

function readCondition(node: Element): string {
  if (node.localName === "mtext") return text(node);
  if (node.localName === "mo") return operators[text(node)] ?? text(node);
  if (["mrow", "mstyle", "mtd"].includes(node.localName))
    return children(node).map(readCondition).join(" ");
  return convert(node);
}

function functionName(node: Element | undefined) {
  if (!node) return "";
  const name = text(node).replace(/⁡/g, "");
  return functions.has(name) && ["mi", "mrow"].includes(node.localName)
    ? name
    : "";
}

function readFunctionName(node: Element) {
  const scripted = node.localName === "msup" || node.localName === "msub";
  return functionName(scripted ? node.firstElementChild ?? undefined : node);
}

function readFunctionCall(
  nodes: Element[],
  index: number,
  variable: string,
  depth = 0,
): { call: string; end: number } | undefined {
  const node = nodes[index];
  const name = readFunctionName(node);
  if (!name) return;
  if (depth >= 32) throw new Error("公式的函数嵌套过深。");
  const [, modifier] = children(node);
  let end = index + 1;
  if (text(nodes[end]) === "⁡") end++;
  const argument = nodes[end];
  if (!argument) throw new Error("函数缺少参数，请核对公式。");
  let args: string;
  if (["(", "["].includes(text(argument))) {
    const close = text(argument) === "(" ? ")" : "]";
    let nesting = 1;
    const start = end;
    while (++end < nodes.length) {
      if (text(nodes[end]) === text(argument)) nesting++;
      if (text(nodes[end]) === close && --nesting === 0) break;
    }
    if (nesting) throw new Error();
    args = sequence(nodes.slice(start + 1, end), variable);
  } else {
    const nested = readFunctionCall(nodes, end, variable, depth + 1);
    if (nested) {
      args = nested.call;
      end = nested.end;
    } else {
      const following = nodes[end + 1];
      if (
        argument.localName === "mo" ||
        (following &&
          ["mi", "mn", "msup", "msub", "mfrac", "msqrt", "mroot"].includes(
            following.localName,
          ) &&
          !readFunctionName(following))
      ) {
        throw new Error("请给函数的参数加括号，例如 sin(x)，明确函数作用范围。");
      }
      args = convert(argument, variable);
    }
  }
  const mapped = aliases[name] || reciprocals[name] || name;
  let call = mapped + "(" + args + ")";
  if (node.localName === "msub") {
    if (name !== "log" || !modifier) throw new Error();
    call = `log(${args}, ${convert(modifier)})`;
  }
  if (reciprocals[name]) call = `(1/${call})`;
  if (node.localName === "msup") {
    if (!modifier) throw new Error();
    const power = convert(modifier);
    if (
      ["sin", "cos", "tan"].includes(name) &&
      power.replace(/\s/g, "") === "-1"
    ) {
      throw new Error(
        `请确认 ${name} 的 −1 表示反函数还是倒数，并在原式中写明。`,
      );
    } else {
      call = `(${call})^(${power})`;
    }
  }
  return { call, end };
}

function sequence(parts: Element[], variable: string): string {
  const nodes = parts.filter((node) => !isSpacing(node));
  const tokens: string[] = [];
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const [base, modifier] = children(node);
    const parsed = readFunctionCall(nodes, index, variable);
    if (parsed) {
      tokens.push(parsed.call);
      index = parsed.end;
      continue;
    }
    // KaTeX attaches powers to the closing fence in (x-1)^2.
    if (
      node.localName === "msup" &&
      base?.localName === "mo" &&
      text(base) === ")"
    ) {
      tokens.push(`)^(${convert(modifier, variable)})`);
      continue;
    }
    const value = convert(node, variable);
    if (value) tokens.push(value);
  }
  return tokens.join(" ");
}

function convert(node: Element, variable = "x"): string {
  const nodes = children(node);
  const [first, second] = nodes;
  switch (node.localName) {
    case "mrow":
    case "mstyle":
    case "mtd": {
      const left = text(first);
      const right = text(nodes.at(-1));
      if (left === "{" && second?.localName === "mtable" && nodes.length === 2)
        return cases(second, variable);
      const fences: Record<string, [string, string]> = {
        "∣": ["∣", "abs"],
        "|": ["|", "abs"],
        "⌊": ["⌋", "floor"],
        "⌈": ["⌉", "ceil"],
      };
      if (nodes.length >= 3 && fences[left]?.[0] === right)
        return `${fences[left][1]}(${sequence(nodes.slice(1, -1), variable)})`;
      if (left === "[" && right === "]")
        return `(${sequence(nodes.slice(1, -1), variable)})`;
      return sequence(nodes, variable);
    }
    case "mi":
    case "mn":
      return text(node);
    case "mo": {
      const symbol = text(node);
      if (symbol === "⁡" || symbol === "⁢") return symbol === "⁢" ? "*" : "";
      if (["[", "]", "{", "}", "⌊", "⌋", "⌈", "⌉"].includes(symbol))
        throw new Error();
      return operators[symbol] ?? symbol;
    }
    case "mspace":
      return "";
    case "mtext":
      if (!text(node)) return "";
      throw new Error("原式含有文字或附加条件，请确认后单独填写绘图式。");
    case "msup":
      return `(${convert(first, variable)})^(${convert(second, variable)})`;
    case "mfrac":
      return `((${convert(first, variable)})/(${convert(second, variable)}))`;
    case "msqrt":
      return `sqrt(${sequence(nodes, variable)})`;
    case "mroot":
      return `nthRoot(${convert(first, variable)}, ${convert(second, variable)})`;
    default:
      throw new Error();
  }
}

export type IntegralImport = {
  expression: string;
  lower: string;
  upper: string;
  definite: boolean;
};

function extractIntegral(math: Element): IntegralImport | undefined {
  const nodes = children(math).filter((node) => !isSpacing(node));
  const [sign] = nodes;
  if (!sign) return;
  const [operator, firstBound, secondBound] = children(sign);
  const symbol = text(operator ?? sign);
  if (
    /^[∫∬∭]+$/.test(symbol) &&
    (symbol !== "∫" ||
      /[∬∭]/.test(text(math)) ||
      text(math).split("∫").length > 2)
  )
    throw new Error("暂不支持多重积分，请单独输入一元积分。");
  if (symbol !== "∫") return;
  const lower = ["msub", "msubsup", "munder", "munderover"].includes(
    sign.localName,
  )
    ? firstBound
    : undefined;
  const upper = ["msup", "mover"].includes(sign.localName)
    ? firstBound
    : secondBound;
  const body = nodes.slice(1);
  let variable = "",
    expression = "";
  const tail = body.slice(-2);
  const differential = (parts: Element[]) =>
    parts.length >= 2 &&
    text(parts.at(-2)) === "d" &&
    /^[A-Za-z]$/.test(text(parts.at(-1)));
  if (differential(tail)) {
    variable = text(tail[1]);
    expression = sequence(body.slice(0, -2), variable);
  } else if (body.length === 1 && body[0].localName === "mfrac") {
    const [numerator, denominator] = children(body[0]);
    const parts = ["mrow", "mstyle"].includes(numerator.localName)
      ? children(numerator)
      : [numerator];
    if (differential(parts)) {
      variable = text(parts.at(-1));
      const rest = parts.slice(0, -2);
      expression = `((${rest.length ? sequence(rest, variable) : "1"})/(${convert(denominator, variable)}))`;
    }
  }
  if (!expression) expression = sequence(body, variable || "x");
  const bound = upper ? convert(upper).replace(/\s+/g, "") : "";
  return {
    expression: `source(${variable})=${expression}`,
    lower: lower ? convert(lower).replace(/\s+/g, "") : "",
    upper: bound,
    definite: !/^[A-Za-z]$/.test(bound) || ["e"].includes(bound),
  };
}

export type LimitImport = {
  expression: string;
  target: string;
  side: "left" | "right" | "both";
  confirmWholeQuotient?: boolean;
};

function limitNodes(node: Element) {
  let parts = ["math", "mrow", "mstyle"].includes(node.localName)
    ? children(node)
    : [node];
  parts = parts.filter(
    (item) =>
      item.localName !== "mspace" &&
      !(item.localName === "mtext" && !text(item)),
  );
  while (
    parts.length === 1 &&
    parts[0] !== node &&
    ["mrow", "mstyle"].includes(parts[0].localName)
  )
    parts = limitNodes(parts[0]);
  return parts;
}

function readLimit(nodes: Element[]) {
  const [operator, ...body] = nodes;
  if (!operator || !["munder", "msub"].includes(operator.localName)) return;
  const [head, subscript] = children(operator);
  if (text(head).replace(/⁡/g, "") !== "lim") return;
  const [variable, arrow, ...targetNodes] = children(subscript);
  const name = text(variable);
  if (
    !/^[A-Za-z]$/.test(name) ||
    text(arrow) !== "→" ||
    !targetNodes.length ||
    !body.length
  )
    throw new Error("请核对极限的变量、趋近目标和函数。");
  const last = targetNodes.at(-1)!;
  const [base, sign] = children(last);
  const marker = last.localName === "msup" ? text(sign) : "";
  const side = ["−", "-"].includes(marker)
    ? "left"
    : marker === "+"
      ? "right"
      : "both";
  if (side !== "both") targetNodes[targetNodes.length - 1] = base;
  return {
    variable: name,
    body,
    target: sequence(targetNodes, name).replace(/\s/g, ""),
    side,
  } as const;
}

function extractLimit(math: Element): LimitImport | undefined {
  let nodes = limitNodes(math);
  // An output label is allowed, but never rewrite a general equation.
  if (text(nodes[0]) === "y" && text(nodes[1]) === "=") nodes = nodes.slice(2);
  if (nodes.length === 1) nodes = limitNodes(nodes[0]);
  const leading = readLimit(nodes);
  if (leading) {
    const { variable, body, target, side } = leading;
    return {
      expression: `source(${variable})=${sequence(body, variable)}`,
      target,
      side,
    };
  }
  if (nodes.length !== 1 || nodes[0].localName !== "mfrac") return;
  const [numerator, denominator] = children(nodes[0]);
  const embedded = readLimit(limitNodes(numerator));
  if (!embedded) return;
  const { variable, body, target, side } = embedded;
  const top = sequence(body, variable);
  const bottom = convert(denominator, variable);
  if (!top || !bottom) return;
  return {
    expression: `source(${variable})=(${top})/(${bottom})`,
    target,
    side,
    confirmWholeQuotient: true,
  };
}

function convertRoot(math: Element) {
  const variable =
    text(math).match(/^[A-Za-z][A-Za-z0-9_]*\(([A-Za-z])\)=/)?.[1] || "x";
  const nodes = children(math);
  let nesting = 0;
  const separator = nodes.findIndex((node) => {
    if (node.localName !== "mo") return false;
    const symbol = text(node);
    if (symbol === "(" || symbol === "[") nesting++;
    if (symbol === ")" || symbol === "]") nesting--;
    return symbol === "," && nesting === 0;
  });
  if (separator < 0) return convert(math, variable);
  const condition = nodes
    .slice(separator + 1)
    .map(readCondition)
    .join(" ")
    .trim();
  let spans;
  try {
    spans = conditionDomains(condition, variable);
  } catch {
    throw new Error(`请确认逗号后的条件「${condition}」。`);
  }
  const formula = sequence(nodes.slice(0, separator), variable);
  if (spans.length === 1) {
    const membership = condition.match(/^[A-Za-z]\s*∈\s*(.+)$/);
    const [span] = spans;
    if (span.min === span.max) {
      const declaration = formula.match(/^(.*? = )/);
      return (
        (declaration?.[1] ?? "") +
        buildPiecewise(
          [
            {
              expression: formula.slice(declaration?.[1].length ?? 0),
              condition,
            },
          ],
          variable,
        )
      );
    }
    return `${formula}; ${membership?.[1] ?? condition}`;
  }
  const declaration = formula.match(/^(.*? = )/);
  return (
    (declaration?.[1] ?? "") +
    buildPiecewise(
      [{ expression: formula.slice(declaration?.[1].length ?? 0), condition }],
      variable,
    )
  );
}

export function importFormula(latex: string) {
  const source = latex
    .trim()
    .replace(
      /^\$\$([\s\S]*)\$\$$|^\$([\s\S]*)\$$|^\\\[([\s\S]*)\\\]$|^\\\(([\s\S]*)\\\)$/u,
      (_match, display, inline, bracket, parens) =>
        display ?? inline ?? bracket ?? parens,
    );
  if (!source.trim())
    return {
      html: "",
      graph: "",
      invalid: false,
      reason: "",
      integral: undefined,
      limit: undefined,
    };
  try {
    const html = katex.renderToString(source, {
      throwOnError: true,
      trust: false,
      displayMode: true,
      maxExpand: 200,
      maxSize: 10,
    });
    try {
      const math = new DOMParser()
        .parseFromString(html, "text/html")
        .querySelector("semantics")?.firstElementChild;
      const integral = math ? extractIntegral(math) : undefined;
      const limit = math && !integral ? extractLimit(math) : undefined;
      const graph = math && !integral && !limit ? convertRoot(math) : "";
      return {
        html,
        graph: graph.length <= 4000 ? graph : "",
        invalid: false,
        reason:
          graph.length > 4000
            ? "转换后的式子太长。"
            : integral?.expression.startsWith("source()=")
              ? "请确认一元积分的微分变量，例如 dx。"
              : integral && !integral.lower
                ? "请填写积分下限。"
                : integral && !integral.upper
                  ? "请填写积分上限。"
                  : "",
        integral,
        limit,
      };
    } catch (error) {
      const reason = /\\(?:lim|displaystyle\s*\\lim)\b/.test(source)
        ? "此式的极限作用范围暂不能转换。请核对原式，或把作用于整个函数的 lim 写在表达式最前方。"
        : error instanceof Error && error.message
          ? error.message
          : "这个公式暂时无法转成绘图式。你可以校对原式，或手动输入要画的函数。";
      return {
        html,
        graph: "",
        invalid: false,
        reason,
        integral: undefined,
        limit: undefined,
      };
    }
  } catch {
    return {
      html: "",
      graph: "",
      invalid: true,
      reason: "原式未能排版，请检查括号、花括号或分式是否完整。",
      integral: undefined,
      limit: undefined,
    };
  }
}
