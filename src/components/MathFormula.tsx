import { parse } from "mathjs";
import type { MathNode } from "mathjs";
import type { HTMLAttributes, ReactNode } from "react";
import { normalizeExpression } from "../services/expressionParser";
import { formulaSlots } from "../utils/mathInput";
import { unwrapParentheses } from "../services/piecewise";

type Selection = {
  source: string;
  select: (start: number, end: number) => void;
};
type TargetProps = (
  node: MathNode,
  label: string,
) => HTMLAttributes<HTMLElement> & { "data-formula-part"?: string };

function editableParts(
  node: MathNode,
  edit: Selection,
  known: string[],
): TargetProps {
  const slots = formulaSlots(edit.source);
  const nodes: { node: MathNode; label: string; child: MathNode }[] = [];
  function collect(root: MathNode) {
    if (root.type === "OperatorNode") {
      const operator = root as import("mathjs").OperatorNode;
      const [left, right] = operator.args;
      collect(left);
      if (right && operator.op === "/") {
        nodes.push(
          { node: root, label: "分子", child: left },
          { node: root, label: "分母", child: right },
        );
      } else if (right && operator.op === "^") {
        nodes.push({ node: root, label: "指数", child: right });
      }
      if (right) collect(right);
      return;
    }
    if (root.type === "FunctionNode") {
      const call = root as import("mathjs").FunctionNode;
      if (call.fn.name === "sqrt" && call.args[0])
        nodes.push({ node: root, label: "根号内", child: call.args[0] });
      call.args.forEach(collect);
      return;
    }
    root.forEach(collect);
  }
  collect(node);
  const byNode = new WeakMap<MathNode, Map<string, (typeof slots)[number]>>();
  for (const label of new Set(nodes.map((entry) => entry.label))) {
    const rendered = nodes.filter((entry) => entry.label === label);
    const source = slots.filter((slot) => slot.label === label);
    if (rendered.length !== source.length) continue;
    rendered.forEach(({ node: target, child }, index) => {
      const slot = source[index];
      try {
        const parsed = parse(
          normalizeExpression(edit.source.slice(slot.start, slot.end), known),
        );
        if (
          unwrapParentheses(parsed).toString() !==
          unwrapParentheses(child).toString()
        )
          return;
        let destinations = byNode.get(target);
        if (!destinations) {
          destinations = new Map();
          byNode.set(target, destinations);
        }
        destinations.set(label, slot);
      } catch {
        /* The text editor remains available for ambiguous offsets. */
      }
    });
  }
  return (target, label) => {
    const position = byNode.get(target)?.get(label);
    if (!position) return {};
    return {
      role: "button",
      tabIndex: 0,
      "aria-label": `选择排版中的${label}`,
      "data-formula-part": label,
      onPointerDown: (event) => event.preventDefault(),
      onClick: (event) => {
        event.stopPropagation();
        edit.select(position.start, position.end);
      },
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          edit.select(position.start, position.end);
        }
      },
    };
  };
}
function render(node: MathNode, depth = 0, target?: TargetProps): ReactNode {
  if (depth > 30) return "…";
  const n = node as MathNode & {
    name?: string;
    value?: number;
    op?: string;
    args?: MathNode[];
    content?: MathNode;
    fn?: MathNode;
    implicit?: boolean;
  };
  const draw = (a: MathNode) => render(a, depth + 1, target);
  if (n.type === "ConstantNode") return String(n.value);
  if (n.type === "SymbolNode")
    return <i>{n.name === "pi" ? "π" : n.name === "_" ? "□" : n.name}</i>;
  if (n.type === "ParenthesisNode" && n.content)
    return (
      <>
        <span>(</span>
        {draw(n.content)}
        <span>)</span>
      </>
    );
  if (n.type === "OperatorNode" && n.args) {
    if (n.op === "^" && n.args.length === 2)
      return (
        <span className="math-power">
          {draw(n.args[0])}
          <sup {...target?.(node, "指数")}>
            {draw(
              n.args[1].type === "ParenthesisNode"
                ? (n.args[1] as MathNode & { content: MathNode }).content
                : n.args[1],
            )}
          </sup>
        </span>
      );
    if (n.op === "/" && n.args.length === 2)
      return (
        <span className="math-fraction">
          <span {...target?.(node, "分子")}>{draw(n.args[0])}</span>
          <span {...target?.(node, "分母")}>{draw(n.args[1])}</span>
        </span>
      );
    if (n.args.length === 1)
      return (
        <>
          {n.op === "-" ? "−" : n.op}
          {draw(n.args[0])}
        </>
      );
    return (
      <>
        {n.args.map((a, i) => (
          <span key={i}>
            {i > 0 && (
              <span className="math-op">
                {n.op === "*"
                  ? n.implicit
                    ? " "
                    : "·"
                  : n.op === "-"
                    ? "−"
                    : n.op}
              </span>
            )}
            {draw(a)}
          </span>
        ))}
      </>
    );
  }
  if (n.type === "FunctionNode" && n.fn) {
    const name = (n.fn as MathNode & { name: string }).name;
    const args = n.args ?? [];
    if (name === "sqrt")
      return (
        <span className="math-root">
          √
          <span {...target?.(node, "根号内")}>
            {args.length ? draw(args[0]) : "□"}
          </span>
        </span>
      );
    if (name === "abs") return <>|{args.length ? draw(args[0]) : "□"}|</>;
    return (
      <>
        <span>{name === "log" && args.length === 1 ? "ln" : name}</span>
        {name === "log" && args.length === 2 && <sub>{draw(args[1])}</sub>}(
        {args.length
          ? name === "log" && args.length === 2
            ? draw(args[0])
            : args.map((a, i) => (
                <span key={i}>
                  {i > 0 && ", "}
                  {draw(a)}
                </span>
              ))
          : "□"}
        )
      </>
    );
  }
  return node.toString();
}
export default function MathFormula({
  expression,
  knownFunctionNames = [],
  editable,
}: {
  expression: string;
  knownFunctionNames?: string[];
  editable?: Selection;
}) {
  let result: ReactNode = expression;
  try {
    const reversed = expression.match(/^x\s*=(?!=)\s*(.+)$/);
    let text = normalizeExpression(
      (reversed ? reversed[1] : expression).slice(0, 1000),
      knownFunctionNames,
    ).replace(/\(\)/g, "(_)");
    text = text.replace(/([+*/^−-])$/, "$1_");
    if (text.endsWith("(")) text += "_";
    const balance = [...text].reduce(
      (n, c) => n + (c === "(" ? 1 : c === ")" ? -1 : 0),
      0,
    );
    if (balance > 0 && balance < 30) text += ")".repeat(balance);
    if (text) {
      const tree = parse(text);
      result = (
        <>
          {reversed && (
            <>
              <i>x</i>
              <span className="math-op"> = </span>
            </>
          )}
          {render(
            tree,
            0,
            editable
              ? editableParts(tree, editable, knownFunctionNames)
              : undefined,
          )}
        </>
      );
    }
  } catch {}
  return <span className="math-formula">{result}</span>;
}
