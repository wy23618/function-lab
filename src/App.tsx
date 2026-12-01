import PlaneCurveStudy from "./components/PlaneCurveStudy";
import LimitStudy from "./components/LimitStudy";
import { polynomialCertificate } from "./services/polynomialCertificate";
import { analyzeOverlap } from "./services/functionOverlap";
import { domainContains } from "./services/expressionParser";
import NamedExperiments from "./components/NamedExperiments";
import { inverseBranches } from "./services/inverseBranches";
import { parseFiniteConstant } from "./services/expressionParser";
import { useState, useEffect, useRef, useMemo, lazy, Suspense } from "react";
import {
  Settings,
  Undo2,
  Redo2,
  Plus,
  Minus,
  Home,
  Maximize2,
  Minimize2,
  X,
  Scan,
  Smartphone,
  Search,
  Check,
  Keyboard,
  ChevronDown,
} from "lucide-react";
import MathFormula from "./components/MathFormula";
import type { CSSProperties } from "react";
import type {
  Domain,
  FunctionDefinition,
  GraphPoint,
  Viewport,
} from "./types/function";
import { ALL_DOMAIN } from "./types/function";
import {
  makeFunction,
  transform,
  reflect,
  derived,
} from "./services/transformEngine";
import { evaluateFunction } from "./services/functionSampler";
import {
  rootSearch,
  intersectionSearch,
  parity,
  slope,
  derivativeExpression,
  coincidentFunctions,
} from "./services/analysisEngine";
import { createInverse } from "./services/inverseEngine";
import {
  encodeProject as encode,
  decodeProject as decode,
  validateFunctions,
} from "./services/projectStore";
import { chooseFunctionColor } from "./utils/functionColors";
import { formatDomain } from "./utils/formatMath";
import { nextPointLabel } from "./utils/pointLabels";
import GraphCanvas from "./components/GraphCanvas";
import { fitGraphViewport } from "./utils/fitViewport";
import MathKeyboard from "./components/MathKeyboard";
import FunctionList from "./components/FunctionList";
import CommandPalette from "./components/CommandPalette";

import {
  functionAlias,
  prepareFunction,
  refreshFunctionBindings,
  withFunctionNames,
} from "./services/functionContext";
import FunctionActions from "./components/FunctionActions";
import CalculusLab from "./components/CalculusLab";
import WorkspaceTabs from "./components/WorkspaceTabs";
import type { WorkspaceMode } from "./components/WorkspaceTabs";
import ComposerAssist from "./components/ComposerAssist";
import FunctionParameters from "./components/FunctionParameters";
import { useUiHistory } from "./utils/useUiHistory";
import type { AxisLabelMode } from "./utils/piTicks";
import { editMathInput } from "./utils/mathInput";
import type { IntegralImport, LimitImport } from "./utils/formulaImport";
import FormulaSlots from "./components/FormulaSlots";
import { LogLinearStudy } from "./components/LogLinearStudy";
import FunctionProperties from "./components/FunctionProperties";
import MarkerEditor from "./components/MarkerEditor";
import ValueTable from "./components/ValueTable";
import PointObservation, { observationX } from "./components/PointObservation";
import { constantValue } from "./services/calculusEngine";
import type { MathInputAction } from "./utils/mathInput";
import {
  completeUserExpression,
  looksLikeLatex,
  normalizeMathCharacters,
} from "./utils/userExpression";
import {
  defaultView,
  loadWorkspace,
  workspaceKey,
  decodeWorkspace,
} from "./services/workspaceStore";

import { calculusWorkspaceKey, calculusRevisionKey, loadCalculusWorkspace } from "./services/calculusWorkspace";

const storageKey = "function-lab-v1";
const PhotoFormula = lazy(() => import("./components/PhotoFormula"));

const initial = () => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw)
      return refreshFunctionBindings(
        withFunctionNames(validateFunctions(decode(raw))),
      );
  } catch {}
  return [
    { ...makeFunction("x^2"), color: "#32966f" },
    { ...makeFunction("sin(x)", 1), color: "#2879f6" },
    { ...makeFunction("2*x+1", 2), color: "#e35450" },
  ];
};
function checkStoredWorkspace() {
  const fields = [
    { key: storageKey, check: (raw: string) => validateFunctions(decode(raw)) },
    { key: workspaceKey, check: decodeWorkspace },
    { key: calculusWorkspaceKey, check: (raw: string) => {
      const value = JSON.parse(raw);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("研究设置无效。");
    } },
  ];
  const damaged: Record<string, string> = {};
  try {
    for (const { key, check } of fields) {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        try { check(raw); } catch { damaged[key] = raw; }
      }
    }
    return { damaged, unreadable: false };
  } catch {
    return { damaged, unreadable: true };
  }
}

export default function App() {
  const [projectRevision, setProjectRevision] = useState(0);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("graph");
  const [studyInputActive, setStudyInputActive] = useState(false);
  const changeWorkspace = (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    if (mode !== "integral") setIntegralImport(undefined);
    setKeyboard(false);
    inputRef.current?.blur();
    restoreOperation();
    setPanel(false);
  };
  const [storedChecks] = useState(checkStoredWorkspace);
  const damagedStorage = Object.keys(storedChecks.damaged).length > 0;
  const storageConflict = useRef(damagedStorage || storedChecks.unreadable);
  const [workspaceSaveWarning, setWorkspaceSaveWarning] = useState(damagedStorage
    ? "本机缓存损坏，已暂停保存。可在设置里下载备份。"
    : storedChecks.unreadable ? "无法读取浏览器存储。可导出项目备份。" : "");
  const [savedWorkspace] = useState(loadWorkspace);
  const [functions, setFunctions] = useState<FunctionDefinition[]>(initial);
  const lastSavedFunctions = useRef(functions);
  const [selected, setSelected] = useState(() => functions[0]?.id || "");
  useEffect(() => {
    const changedElsewhere = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || ![storageKey, workspaceKey, calculusWorkspaceKey].includes(event.key ?? "")) return;
      storageConflict.current = true;
      setWorkspaceSaveWarning("另一标签页更新了工作区。本页已暂停保存，可先导出再刷新。");
    };
    window.addEventListener("storage", changedElsewhere);
    return () => window.removeEventListener("storage", changedElsewhere);
  }, []);
  const [viewport, setViewport] = useState<Viewport>(savedWorkspace.viewport);
  const [boxZoom, setBoxZoom] = useState(false);
  const [previousView, setPreviousView] = useState<Viewport>();
  const [expression, setExpression] = useState("");
  const [composing, setComposing] = useState(false);
  const [deletedName, setDeletedName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const composerRevision = useRef(0);
  const latexReader = useRef<typeof import("./utils/formulaImport").importFormula>(undefined);
  const [caretPosition, setCaretPosition] = useState(0);
  const [slotSelection, setSlotSelection] = useState<[number, number]>();
  const [editorCollapsed, setEditorCollapsed] = useState(false);
  const [planeStudy, setPlaneStudy] = useState(false);
  const [studyingLogEquation, setStudyingLogEquation] = useState(false);
  const [logParameter, setLogParameter] = useState("1/e");
  const logCoefficient = useMemo(() => {
    try { return parseFiniteConstant(logParameter); } catch { return NaN; }
  }, [logParameter]);
  const equationCurves = useMemo(() => {
    if (!studyingLogEquation || !Number.isFinite(logCoefficient)) return [];
    return [
      { ...makeFunction("log(x)"), id: "equation-log", name: "ln(x)", color: "#226fb3" },
      { ...makeFunction(`${logCoefficient}*x`), id: "equation-line", name: "a·x", color: "#ad5428", lineStyle: "dashed" as const },
    ];
  }, [studyingLogEquation, logCoefficient]);
  const [observing, setObserving] = useState(false);
  const [tracing, setTracing] = useState(false);
  const [observation, setObservation] = useState("0");
  const [limitOpenId, setLimitOpenId] = useState("");
  const [unconfirmedLimit, setUnconfirmedLimit] = useState<FunctionDefinition>();
  const [limitStudy, setLimitStudy] = useState<LimitImport & { id: string }>();
  const [pastedLimit, setPastedLimit] = useState<{ source: string; setup: LimitImport }>();
  const [pastedIntegral, setPastedIntegral] = useState<{ source: string; setup: IntegralImport }>();
  const [integralImport, setIntegralImport] = useState<(IntegralImport & { id: string }) | undefined>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [inputError, setInputError] = useState("");
  const [preview, setPreview] = useState<FunctionDefinition | null>(null);
  const [panel, setPanel] = useState(false);
  const [toolOverlays, setToolOverlays] = useState<FunctionDefinition[]>([]);
  const [comparison, setComparison] = useState("");
  const [toolMode, setToolMode] = useState("more");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const graphPanelRef = useRef<HTMLElement>(null);
  const [graphFullscreen, setGraphFullscreen] = useState(false);
  useEffect(() => {
    const update = () =>
      setGraphFullscreen(document.fullscreenElement === graphPanelRef.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  const [orientationHint, setOrientationHint] = useState("");
  const [manualLandscape, setManualLandscape] = useState(false);
  useEffect(() => {
    if (!manualLandscape) return;
    const exitWhenRotated = () => {
      if (window.matchMedia("(orientation: landscape)").matches) {
        setManualLandscape(false);
        setOrientationHint("");
      }
    };
    window.addEventListener("orientationchange", exitWhenRotated);
    window.addEventListener("resize", exitWhenRotated);
    return () => {
      window.removeEventListener("orientationchange", exitWhenRotated);
      window.removeEventListener("resize", exitWhenRotated);
    };
  }, [manualLandscape]);
  useEffect(() => {
    if (!settingsOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [settingsOpen]);
  const [editingFunctionId, setEditingFunctionId] = useState("");
  const [graphRatio, setGraphRatio] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("function-lab-graph-ratio"));
      if (saved >= 0.25 && saved <= 0.85) return saved;
    } catch {}
    return 0.48;
  });
  const [graphResizing, setGraphResizing] = useState(false);
  const graphResize = useRef<{
    id: number;
    y: number;
    height: number;
    viewport: number;
  } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem("function-lab-graph-ratio", String(graphRatio));
      } catch {}
    }, 200);
    return () => clearTimeout(timer);
  }, [graphRatio]);
  const [keyboard, setKeyboard] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [touchLayout, setTouchLayout] = useState(
    () =>
      window.matchMedia(
        "(any-pointer: coarse), (max-width: 800px), (max-height: 600px) and (orientation: landscape)",
      ).matches,
  );
  const inputAreaRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  useEffect(() => {
    const media = window.matchMedia(
      "(any-pointer: coarse), (max-width: 800px), (max-height: 600px) and (orientation: landscape)",
    );
    const update = () => setTouchLayout(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!inputAreaRef.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setDockHeight(entry.target.getBoundingClientRect().height),
    );
    observer.observe(inputAreaRef.current);
    return () => observer.disconnect();
  }, []);
  const [showLegend, setShowLegend] = useState(false);
  const [grid, setGrid] = useState(savedWorkspace.grid);
  const [axes, setAxes] = useState(savedWorkspace.axes);
  const [ticks, setTicks] = useState(savedWorkspace.ticks);
  const [verticalFactor, setVerticalFactor] = useState(1);
  const [axisLabels, setAxisLabels] = useState<AxisLabelMode>(() => {
    try {
      const value = localStorage.getItem("function-lab-axis-labels");
      if (value === "pi" || value === "pi-x" || value === "numeric") return value;
    } catch {}
    return "auto";
  });
  const [correspondencePoints, setCorrespondencePoints] = useState<GraphPoint[]>([]);
  const [points, setPoints] = useState<GraphPoint[]>(savedWorkspace.points);
  const [refs, setRefs] = useState<{ a: number; b: number; c: number }[]>(
    savedWorkspace.refs,
  );
  useEffect(() => {
    const save = () => {
      if (storageConflict.current) return;
      try {
        localStorage.setItem(
          workspaceKey,
          JSON.stringify({
            version: 1,
            viewport,
            points,
            refs,
            grid,
            axes,
            ticks,
          }),
        );
      } catch {
        setNotice("工作台保存失败，可通过设置导出项目备份。");
      }
    };
    const timer = setTimeout(save, 250);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [viewport, points, refs, grid, axes, ticks]);
  type EditSnapshot = {
    functions: FunctionDefinition[];
    selected: string;
    points: GraphPoint[];
    refs: typeof refs;
    view?: {
      viewport: Viewport; grid: boolean; axes: boolean; ticks: boolean; verticalFactor: number;
      calculus: ReturnType<typeof loadCalculusWorkspace>;
      mode: WorkspaceMode;
    };
  };
  const [undoStack, setUndo] = useState<EditSnapshot[]>([]);
  const [redoStack, setRedo] = useState<EditSnapshot[]>([]);
  function snapshot(includeView = false): EditSnapshot {
    if (includeView) window.dispatchEvent(new Event("function-lab-flush-calculus"));
    const view = includeView ? { viewport, grid, axes, ticks, verticalFactor, calculus: loadCalculusWorkspace(), mode: workspaceMode } : undefined;
    return { functions, selected, points, refs, view };
  }
  function recordEdit(state = snapshot()) {
    setUndo(stack => [...stack.slice(-49), state]);
    setRedo([]);
  }
  function installCalculus(calculus: unknown) {
    try {
      localStorage.setItem(calculusWorkspaceKey, JSON.stringify(calculus));
      localStorage.setItem(calculusRevisionKey, crypto.randomUUID());
    } catch { throw new Error("无法保存研究设置，请检查浏览器存储空间。"); }
    setProjectRevision(n => n + 1);
    setIntegralImport(undefined);
  }
  function restoreEdit(state: EditSnapshot) {
    if (state.view) {
      installCalculus(state.view.calculus);
      setWorkspaceMode(state.view.mode);
    }
    setFunctions(state.functions);
    setSelected(state.selected);
    setPoints(state.points);
    setRefs(state.refs);
    if (state.view) {
      setViewport(state.view.viewport);
      setGrid(state.view.grid);
      setAxes(state.view.axes);
      setTicks(state.view.ticks);
      setVerticalFactor(state.view.verticalFactor);
    }
    operationBefore.current = null;
  }
  function editPoints(next: GraphPoint[]) {
    if (next.length > 5000) {
      setNotice("标记已达 5000 个，请先删除部分标记。");
      return;
    }
    recordEdit();
    setPoints(next);
    if (operationBefore.current) operationBefore.current = { ...operationBefore.current, points: next };
  }
  const [palette, setPalette] = useState(false);
  const operationBefore = useRef<{
    points: GraphPoint[];
    refs: { a: number; b: number; c: number }[];
  } | null>(null);
  function restoreOperation() {
    setCorrespondencePoints([]);
    if (operationBefore.current) {
      setPoints(operationBefore.current.points);
      setRefs(operationBefore.current.refs);
    }
    setPreview(null);
    setToolOverlays((overlays) => (overlays.length ? [] : overlays));
    setComparison("");
    setError("");
    setNotice("");
  }
  useUiHistory(
    {
      panel,
      mode: toolMode,
      keyboard,
      settings: settingsOpen,
      help: false,
      palette,
      landscape: manualLandscape,
      photo: photoOpen,
      plane: planeStudy,
    },
    (state) => {
      const collapsing = panel && !state.panel;
      if (!collapsing && state.mode !== toolMode) restoreOperation();
      setPanel(state.panel);
      setToolMode(collapsing ? toolMode : state.mode);
      setKeyboard(state.keyboard);
      setSettingsOpen(state.settings);
      setPalette(state.palette);
      setPhotoOpen(!!state.photo);
      setPlaneStudy(!!state.plane);
      setManualLandscape(state.landscape);
      if (!state.landscape) setOrientationHint("");
      if (!state.keyboard) inputRef.current?.blur();
    },
  );
  const [x0, setX0] = useState(1);
  const [second, setSecond] = useState("");
  const current = functions.find((f) => f.id === selected) || functions[0];
  const [parameterDragging, setParameterDragging] = useState(false);
  const parameterGesture = useRef(false);
  const parameterRecorded = useRef(false);
  function commit(next: FunctionDefinition[], record = true, includeView = false) {
    const resolved = refreshFunctionBindings(withFunctionNames(next));
    validateFunctions(resolved);
    setDeletedName("");
    if (record) recordEdit(snapshot(includeView));
    setFunctions(resolved);
    setPreview(null);
    setToolOverlays((overlays) => (overlays.length ? [] : overlays));
    setComparison("");
    setError("");
  }
  function clearFunctions() {
    if (!functions.length) return;
    commit([]);
    setSelected("");
    setEditingFunctionId("");
    setExpression("");
    setInputError("");
    setKeyboard(false);
    setPanel(false);
    setSettingsOpen(false);
    setNotice("已清空全部函数，可点撤销恢复。");
  }
  function deleteFunction(id: string) {
    guarded(() => {
      const index = functions.findIndex((fn) => fn.id === id);
      const target = functions[index];
      if (!target) return;
      if (target.locked) throw new Error("请先解锁函数。");
      const next = functions.filter((fn) => fn.id !== id);
      commit(next);
      if (current?.id === id)
        setSelected(next[Math.min(index, next.length - 1)]?.id || "");
      if (editingFunctionId === id) {
        setEditingFunctionId("");
        setExpression("");
        setKeyboard(false);
      }
      setDeletedName(target.alias || target.name);
      setNotice("");
    });
  }
  function add(fn: FunctionDefinition) {
    const result = withFunctionNames([
      ...functions,
      { ...fn, color: chooseFunctionColor(functions) },
    ]).at(-1)!;
    commit([...functions, result]);
    setSelected(result.id);
    setNotice(fn.transformHistory.at(-1)?.explanation || "函数已加入图像。");
  }
  function guarded(action: () => void) {
    try {
      action();
      setError("");
      return true;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "操作暂时无法完成，请检查输入。",
      );
      return false;
    }
  }
  function undo() {
    if (!undoStack.length) return;
    setDeletedName("");
    const state = undoStack.at(-1)!;
    const previous = snapshot(!!state.view);
    if (!guarded(() => restoreEdit(state))) return;
    setRedo((r) => [...r, previous]);
    setUndo((u) => u.slice(0, -1));
    setPreview(null);
    setToolOverlays([]);
    setComparison("");
    setError("");
    setNotice("已撤销上一步函数操作。");
  }
  async function enterLandscape() {
    setSettingsOpen(false);
    setKeyboard(false);
    inputRef.current?.blur();
    setOrientationHint("");
    if (manualLandscape) {
      setManualLandscape(false);
      try {
        (
          screen.orientation as ScreenOrientation & { unlock?: () => void }
        ).unlock?.();
      } catch {}
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (!orientation.lock) throw new Error("使用页面横屏");
      await orientation.lock("landscape");
      setManualLandscape(false);
    } catch {
      (
        screen.orientation as ScreenOrientation & { unlock?: () => void }
      ).unlock?.();
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
      setManualLandscape(true);
      setOrientationHint("横屏布局已开启；将手机横过来即可铺满横屏。");
    }
  }
  function redo() {
    if (!redoStack.length) return;
    const state = redoStack.at(-1)!;
    const previous = snapshot(!!state.view);
    if (!guarded(() => restoreEdit(state))) return;
    setUndo((u) => [...u, previous]);
    setRedo((r) => r.slice(0, -1));
    setPreview(null);
    setToolOverlays([]);
    setComparison("");
    setError("");
    setNotice("已重做函数操作。");
  }
  useEffect(() => {
    try {
      if (storageConflict.current) return;
      if (lastSavedFunctions.current === functions && localStorage.getItem(storageKey) !== null) return;
      localStorage.setItem(storageKey, encode(functions));
      lastSavedFunctions.current = functions;
    } catch {
      setNotice("浏览器存储空间不足，建议导出实验。");
    }
  }, [functions]);
  function prepareComposerInput(value: string, strict = false, sourceLatex?: string) {
    const previous = functions.find((fn) => fn.id === editingFunctionId);
    const latex = looksLikeLatex(value);
    if (latex && !latexReader.current) throw new Error("正在读取 LaTeX，请稍候。");
    const converted = latex ? latexReader.current?.(value) : undefined;
    if (converted && !converted.graph) throw new Error(converted.reason || "此式请在拍照校对窗口中保存或打开研究工具。");
    const raw = converted?.graph ?? value;
    const text = strict || raw.includes(";") ? raw : completeUserExpression(raw).text;
    if (raw.length > 4000) throw new Error("表达式过长，请拆分公式。");
    const candidate = prepareFunction(
      text,
      previous ? functions.indexOf(previous) : functions.length,
      functions.filter((fn) => fn.id !== previous?.id),
      previous,
    );
    candidate.sourceLatex = sourceLatex || (converted ? value.trim() : previous?.sourceLatex);
    if (!previous) candidate.color = chooseFunctionColor(functions);
    const resolved = refreshFunctionBindings(
      previous
        ? functions.map((fn) => (fn.id === previous.id ? candidate : fn))
        : [...functions, candidate],
    );
    return resolved.find((fn) => fn.id === candidate.id)!;
  }
  function prepareInputDraft() {
    return prepareComposerInput(expression);
  }
  function commitComposerInput(candidate: FunctionDefinition) {
    const previous = functions.find((fn) => fn.id === editingFunctionId);
    if (previous?.locked) throw new Error("请先解锁函数。");
    commit(previous
      ? functions.map((fn) => fn.id === previous.id ? candidate : fn)
      : [...functions, candidate]);
    setSelected(candidate.id);
    setNotice(previous ? `已保存 ${candidate.alias || candidate.name}。` : "函数已加入图像。");
    setExpression("");
    setEditingFunctionId("");
    setSlotSelection(undefined);
    setKeyboard(false);
    setStudyInputActive(false);
    inputRef.current?.blur();
    setInputError("");
  }
  function cancelFormulaEdit() {
    composerRevision.current++;
    setEditingFunctionId("");
    setExpression("");
    setInputError("");
    setSlotSelection(undefined);
    setStudyInputActive(false);
  }
  function nameStudySource(text: string, kind: "limit" | "integral", replacing = false) {
    const prefix = kind === "limit" ? "limitstudy" : "integrand";
    const currentName = replacing
      ? functions.find((fn) => fn.id === editingFunctionId)
      : undefined;
    const aliases = new Set(functions.map(functionAlias));
    const nextName = Array.from({ length: functions.length + 1 }, (_, i) => `${prefix}${i + 1}`)
      .find((name) => !aliases.has(name))!;
    return text.replace(/^source\(/, `${(currentName && functionAlias(currentName)) || nextName}(`);
  }
  function photoCandidate(text: string, latex: string, study?: "limit" | "integral") {
    if (functions.find(fn => fn.id === editingFunctionId)?.locked)
      throw new Error("请先解锁函数。");
    return prepareComposerInput(study ? nameStudySource(text, study, true) : text, true, latex.trim());
  }
  function openLimitStudy(setup: LimitImport, latex: string) {
    const target = constantValue(setup.target, true);
    const fn = prepareFunction(nameStudySource(setup.expression, "limit"), functions.length, functions);
    const candidate = { ...fn, sourceLatex: latex };
    if (setup.confirmWholeQuotient) setUnconfirmedLimit(candidate);
    else add(candidate);
    setObservation(Number.isFinite(target) ? setup.target : "0");
    setExpression("");
    setEditingFunctionId("");
    setLimitStudy({ ...setup, id: fn.id });
    setLimitOpenId(fn.id);
    setObserving(true);
    changeWorkspace("graph");
    setPhotoOpen(false);
  }
  function openPhotoIntegral(setup: IntegralImport, latex: string) {
    if (!/^source\([A-Za-z]\)=/.test(setup.expression)) throw new Error("请确认积分变量。");
    constantValue(setup.lower, true);
    if (setup.definite) constantValue(setup.upper, true);
    else if (!/^[xt]$/.test(setup.upper)) throw new Error("请确认变上限是单个自变量 x 或 t。");
    const candidate = prepareFunction(nameStudySource(setup.expression, "integral"), functions.length, functions);
    candidate.sourceLatex = latex.trim();
    add(candidate);
    setIntegralImport({ ...setup, id: candidate.id });
    cancelFormulaEdit();
    changeWorkspace("integral");
    setPhotoOpen(false);
  }
  const candidateDraft = useMemo(() => {
    if (
      !expression.trim() ||
      composing ||
      functions.find((fn) => fn.id === editingFunctionId)?.currentExpression ===
        expression
    )
      return null;
    try {
      return {
        ...prepareInputDraft(),
        id: "draft",
        name: "输入预览",
        color:
          functions.find((fn) => fn.id === editingFunctionId)?.color ||
          "#54899a",
        lineStyle: "dashed" as const,
      };
    } catch {
      return null;
    }
  }, [expression, functions, editingFunctionId, composing]);
  const [lastDraft, setLastDraft] = useState<{ target: string; fn: FunctionDefinition }>();
  useEffect(() => {
    if (!expression.trim()) setLastDraft(undefined);
    else if (candidateDraft) setLastDraft({ target: editingFunctionId, fn: candidateDraft });
  }, [candidateDraft, expression, editingFunctionId]);
  const draft = candidateDraft || (expression.trim() && lastDraft?.target === editingFunctionId ? lastDraft.fn : null);
  const draftPending = !!draft && !candidateDraft;
  useEffect(() => {
    const inputText = normalizeMathCharacters(expression);
    const openGroups = [...inputText].reduce(
      (n, c) => n + (c === "(" ? 1 : c === ")" ? -1 : 0),
      0,
    );
    const unfinished =
      /\(\s*\)|[+*/^,=−-]\s*$/.test(inputText) || openGroups > 0;
    if (!expression.trim() || composing) {
      setInputError("");
      return;
    }
    if (unfinished && !looksLikeLatex(expression) && !completeUserExpression(expression).completion) {
      setInputError(/\(\s*\)/.test(inputText)
        ? "括号内还缺少表达式，原曲线保持不变。"
        : "请补齐运算符后的表达式或右括号，原曲线保持不变。");
      return;
    }
    const timer = setTimeout(() => {
      try {
        prepareInputDraft();
        setInputError("");
      } catch (e) {
        setInputError(e instanceof Error ? e.message : "请检查表达式。");
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [expression, functions, editingFunctionId, composing]);
  const isLogEquation = /^(?:ln|log)\s*\(\s*x\s*\)\s*=\s*a\s*\*?\s*x$/i.test(normalizeMathCharacters(expression.trim()));
  function addInput() {
    if (composing) return;
    if (isLogEquation && !editingFunctionId) {
      setStudyingLogEquation(true);
      setExpression("");
      changeWorkspace("graph");
      return;
    }
    try {
      const preparedInput = looksLikeLatex(expression) || expression.includes(";")
        ? { completion: "" } : completeUserExpression(expression);
      const previous = editingFunctionId;
      commitComposerInput(prepareInputDraft());
      if (preparedInput.completion)
        setNotice(
          `已补齐末尾的 ${preparedInput.completion}，${previous ? "函数已保存" : "函数已添加"}。`,
        );
    } catch (failure) {
      setInputError(
        failure instanceof Error ? failure.message : "请检查输入的公式。",
      );
    }
  }

  function resizeGraph(ratio: number) {
    setKeyboard(false);
    inputRef.current?.blur();
    setGraphRatio(Math.max(0.25, Math.min(0.85, ratio)));
  }
  function selectFormulaRange(start: number, end: number) {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.setSelectionRange(start, end);
    setCaretPosition(start);
    setSlotSelection([start, end]);
  }
  function editInput(action: MathInputAction, touchInput: boolean) {
    composerRevision.current++;
    setStudyInputActive(true);
    const el = inputRef.current;
    const start = el?.selectionStart ?? expression.length;
    const end = el?.selectionEnd ?? start;
    if (touchInput && !touchLayout) el?.blur();
    const next = editMathInput(expression, start, end, action);
    setExpression(next.text);
    setInputError("");
    setCaretPosition(next.start);
    setSlotSelection(next.start === next.end ? undefined : [next.start, next.end]);
    requestAnimationFrame(() => {
      if (!touchInput) el?.focus({ preventScroll: true });
      el?.setSelectionRange(next.start, next.end);
    });
  }
  function fit() {
    const plot = document.querySelector<HTMLElement>(".graph-canvas-wrap");
    const fitted = fitGraphViewport(functions, {
      width: plot?.clientWidth || 800,
      height: plot?.clientHeight || 600,
    });
    if (!fitted) {
      setNotice("没有可用于调整视图的有效曲线。");
      return;
    }
    setPreviousView(viewport);
    setViewport(fitted);
    setNotice("");
  }
  async function toggleGraphFullscreen() {
    setKeyboard(false);
    inputRef.current?.blur();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (typeof graphPanelRef.current?.requestFullscreen === "function")
        await graphPanelRef.current.requestFullscreen();
      else throw new Error("unsupported");
    } catch {
      setNotice("此浏览器暂不支持全屏，可横过手机扩大画布。");
    }
  }
  const [branchSourceId, setBranchSourceId] = useState("");
  const branchSource = functions.find(fn => fn.id === branchSourceId);
  const branchOptions = useMemo(() => branchSource ? inverseBranches(branchSource) : [], [branchSource]);
  function applyInverseBranch(origin: FunctionDefinition, domain: Domain) {
    const branch = derived(origin, origin.currentExpression, "限制后的分支", "限制定义域",
      `从 ${origin.name} 取 ${formatDomain(domain)}。`, domain);
    branch.lineStyle = "dashed";
    const inverse = createInverse(branch);
    if (!inverse.valid || !inverse.expression) throw new Error(inverse.reason);
    const result = derived(branch, inverse.expression, "反函数", "交换定义域与值域",
      inverse.reason, inverse.domain ?? ALL_DOMAIN);
    result.parameters = {};
    result.bindings = {};
    result.liveBindings = {};
    commit([...functions, branch, { ...result, color: chooseFunctionColor([...functions, branch]) }]);
    setSelected(result.id);
    setRefs([{ a: 1, b: -1, c: 0 }]);
    setBranchSourceId("");
    setNotice(`已加入 ${origin.name} 的限制分支和反函数，对称轴为 y=x。`);
  }
  function action(key: string, asPreview = false) {
    const retain = (fn: FunctionDefinition) =>
      asPreview ? previewResult(fn) : add(fn);
    guarded(() => {
      if (key === "fit") {
        fit();
        return;
      }
      if (!current) throw new Error("请先输入并选择一个函数。");
      if (key === "domain") {
        setToolMode("domain");
        setPanel(true);
        return;
      }
      if (["diag", "anti"].includes(key)) {
        setRefs([{ a: 1, b: key === "diag" ? -1 : 1, c: 0 }]);
        retain(reflect(current, 1, key === "diag" ? -1 : 1, 0));
        return;
      }
      if (key === "inverse") {
        const inv = createInverse(current);
        setRefs([{ a: 1, b: -1, c: 0 }]);
        if (!inv.valid) {
          setBranchSourceId(inverseBranches(current).length ? current.id : "");
          setNotice(
            inv.reason +
              "。可以用「关于 y=x 对称」查看镜像关系，或限制定义域后重试。",
          );
          return;
        }
        if (inv.expression) {
          const inverseFunction = derived(
            current,
            inv.expression,
            "反函数",
            "定义域与值域交换",
            `${inv.reason} 原函数 D=${formatDomain(current.domain)} → 反函数值域；原函数 R=${formatDomain(inv.domain || ALL_DOMAIN)} → 反函数定义域。`,
            inv.domain || ALL_DOMAIN,
          );
          inverseFunction.parameters = {};
          inverseFunction.bindings = {};
          inverseFunction.liveBindings = {};
          retain(inverseFunction);
        } else {
          const relation = reflect(current, 1, -1, 0);
          relation.name = "反函数（数值镜像）";
          relation.transformHistory.at(-1)!.explanation = inv.reason;
          retain(relation);
        }
        return;
      }
      if (
        current.kind === "relation" &&
        [
          "parity",
          "roots",
          "intersections",
          "derivative",
          "tangent",
          "normal",
        ].includes(key)
      )
        throw new Error("该分析需要显函数，请选择左侧的原函数。");
      const halfWidth =
        (document.querySelector<HTMLElement>(".graph-canvas-wrap")
          ?.clientWidth || 880) /
        (2 * viewport.scale);
      const min = viewport.cx - halfWidth,
        max = viewport.cx + halfWidth;
      if (key === "parity") {
        const result = parity(current);
        setPreview(null);
        setToolOverlays((overlays) => (overlays.length ? [] : overlays));
        setComparison("");
        setToolMode("parity");
        setPanel(true);
        setNotice(`${result.kind}：${result.explanation}`);
        return;
      }
      if (key === "roots") {
        setPreview(null);
        setToolMode("roots");
        setPanel(true);
        if (coincidentFunctions(current, makeFunction("0"))) {
          setNotice(
            "有效定义域内处处为零。",
          );
          return;
        }
        const { points: result, nearby } = rootSearch(current, min, max);
        const proof = polynomialCertificate(current);
        const proofNote = proof ? `完整定义域解析结果为 ${proof.count} 个零点${proof.tangent ? "（重根）" : ""}。` : "";
        setPoints((existing) => [...existing.filter(point => point.origin !== "root"), ...result.map((point, index) => ({ ...point, origin: "root" as const, label: `零点 ${index + 1}` }))]);
        setNotice(
          `视窗 [${min.toFixed(2)}, ${max.toFixed(2)}]：${result.length} 个零点候选${result.length ? "：" + result.map((p) => p.x.toFixed(4)).join("，") : ""}。${nearby.length ? `另有 ${nearby.length} 个近零点。` : ""}${proofNote || "有限采样可能遗漏根。"}`,
        );
        return;
      }
      if (key === "intersections") {
        const other =
          functions.find((f) => f.id === second) ||
          functions.find((f) => f.id !== current.id && f.kind === "function");
        if (!other) throw new Error("请先添加另一个函数。");
        if (other.id === current.id) throw new Error("请选择两个不同函数。");
        if (coincidentFunctions(current, other)) {
          const explicit = analyzeOverlap(current, other);
          if (explicit) {
            const common = explicit.common.map(formatDomain).join(" ∪ ");
            setNotice(common ? `公共定义域及重合范围为 ${common}。` : "两条函数的公共定义域为空。");
            return;
          }
          const minDomain = Math.max(current.domain.min, other.domain.min);
          const maxDomain = Math.min(current.domain.max, other.domain.max);
          const minInclusive = (minDomain !== current.domain.min || current.domain.minInclusive) && (minDomain !== other.domain.min || other.domain.minInclusive);
          const maxInclusive = (maxDomain !== current.domain.max || current.domain.maxInclusive) && (maxDomain !== other.domain.max || other.domain.maxInclusive);
          const nonempty = minDomain < maxDomain || (minDomain === maxDomain && minInclusive && maxInclusive);
          setNotice(nonempty
            ? `两式相同。公共显式区间 ${formatDomain({ min: minDomain, max: maxDomain, minInclusive, maxInclusive })}，仍须排除原式无定义的点。`
            : "两条曲线的显式定义域没有交集，因此没有交点。");
          return;
        }
        const overlap = analyzeOverlap(current, other);
        const { points: candidates, nearby } = intersectionSearch(current, other, min, max);
        const intervals = overlap?.overlap.filter(span => span.min < span.max) ?? [];
        const result = candidates.filter(point => !intervals.some(span => domainContains(span, point.x)));
        setPoints(existing => [...existing.filter(point => point.origin !== "intersection"), ...result.map((point, index) => ({ ...point, origin: "intersection" as const, label: `交点 ${index + 1}` }))]);
        const domainNote = overlap ? ` 公共定义域 ${overlap.common.map(formatDomain).join(" ∪ ") || "∅"}。` : "";
        const proof = polynomialCertificate(current, other);
        const proofNote = proof ? ` 完整定义域解析结果为 ${proof.count} 个交点${proof.tangent ? "（相切）" : ""}。` : "";
        const overlapNote = intervals.length ? ` 重合区间 ${intervals.map(formatDomain).join(" ∪ ")}。` : "";
        setNotice(`与 ${other.name} 比较。视窗 [${min.toFixed(2)}, ${max.toFixed(2)}]：${result.length} 个交点候选。${nearby.length ? `另有 ${nearby.length} 处接近。` : ""}${domainNote}${overlapNote}${proofNote}`);
        return;
      }
      if (["derivative", "tangent", "normal"].includes(key)) {
        const m = slope(current, x0),
          y = evaluateFunction(current, x0);
        if (key === "derivative") {
          const d = derived(
            current,
            derivativeExpression(current),
            "导函数",
            `d/d${current.variable || "x"}`,
            "由原函数求导，保留原函数定义域；不可导点不绘制。",
          );
          d.lineStyle = "dashed";
          d.differentiabilityChecks = [
            ...(current.differentiabilityChecks || []),
            {
              expression: current.currentExpression,
              argument: current.variable || "x",
              source: current,
            },
          ];
          if (Number.isFinite(m) && Number.isFinite(y))
            setPoints((p) => [...p, { x: x0, y }]);
          retain(d);
          setNotice(
            Number.isFinite(m) && Number.isFinite(y)
              ? `${current.variable || "x"}₀=${x0}，f(${current.variable || "x"}₀)≈${y.toFixed(6)}，f′(${current.variable || "x"}₀)≈${m.toFixed(6)}（数值估计）。`
              : "已生成导函数；当前切点处无有限导数，该点不绘制。",
          );
          return;
        }
        if (!Number.isFinite(m) || !Number.isFinite(y))
          throw new Error("该点没有可用的有限导数，可能超出定义域或不可导。");
        setPoints((p) => [...p, { x: x0, y }]);
        if (key === "normal" && Math.abs(m) < 1e-10) {
          setRefs([{ a: 1, b: 0, c: -x0 }]);
          setNotice(`法线为 x=${x0}。`);
          return;
        }
        const k = key === "normal" ? -1 / m : m;
        const line = derived(
          current,
          `${k}*(${current.variable || "x"}-(${x0}))+(${y})`,
          key === "normal" ? "法线" : "切线",
          `${current.variable || "x"}₀=${x0}`,
          `f′(${x0})≈${m.toFixed(6)}；经过 (${x0},${y.toFixed(4)})。`,
          ALL_DOMAIN,
        );
        line.parameters = {};
        line.bindings = {};
        line.domainConstraints = undefined;
        line.differentiabilityChecks = undefined;
        retain(line);
        return;
      }
      retain(transform(current, key));
    });
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const editing = (e.target as HTMLElement)?.matches("input,textarea");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if (e.key === "Escape") {
        if (photoOpen) return;
        if (palette) setPalette(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (planeStudy) setPlaneStudy(false);
        else if (limitOpenId) { setLimitOpenId(""); setUnconfirmedLimit(undefined); }
        else if (keyboard) {
          setKeyboard(false);
          inputRef.current?.blur();
        } else if (panel || preview) {
          restoreOperation();
          setPanel(false);
        } else if (editingFunctionId) {
          cancelFormulaEdit();
        }
      }
      if (!editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (!editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  function previewResult(fn: FunctionDefinition) {
    const named = withFunctionNames([...functions, fn]).at(-1)!;
    setPreview({
      ...named,
      color: chooseFunctionColor(functions),
      lineStyle: "dashed",
    });
    setError("");
    setNotice("");
  }
  function selectFunction(id: string) {
    setKeyboard(false);
    inputRef.current?.blur();
    setStudyInputActive(false);
    if (id === current?.id) return;
    setToolOverlays((overlays) => (overlays.length ? [] : overlays));
    setComparison("");
    setSelected(id);
    setPreview(null);
    setError("");
    setNotice("");
  }
  function captureProject() {
    window.dispatchEvent(new Event("function-lab-flush-calculus"));
    return encode({
      version: 2, functions: refreshFunctionBindings(withFunctionNames(functions)),
      points, viewport, refs, grid, axes, ticks, verticalFactor, selected, calculus: loadCalculusWorkspace(),
    });
  }
  function downloadDamagedStorage() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(storedChecks.damaged, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "函数实验室-损坏缓存备份.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resumeWorkspaceSave() {
    try {
      localStorage.setItem(storageKey, encode(functions));
      localStorage.setItem(workspaceKey, JSON.stringify({ version: 1, viewport, points, refs, grid, axes, ticks }));
      if (storedChecks.damaged[calculusWorkspaceKey] !== undefined)
        localStorage.setItem(calculusWorkspaceKey, JSON.stringify(loadCalculusWorkspace()));
      storageConflict.current = false;
      setWorkspaceSaveWarning("");
    } catch {
      setWorkspaceSaveWarning("恢复保存失败，可通过导出项目备份。");
    }
  }

  function exportProject() {
    const blob = new Blob([captureProject()], { type: "application/json" });
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = "函数实验室.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function restoreProject(text: string) {
    return guarded(() => {
      const data = decode(text) as any;
      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        ![1, 2].includes(data.version) ||
        !Array.isArray(data.functions) ||
        data.functions.length > 150
      )
        throw new Error("这不是有效的函数实验室文件（最多 150 个函数）。");
      const imported = validateFunctions(data.functions);
      if (
        data.points !== undefined &&
        (!Array.isArray(data.points) ||
          data.points.length > 5000 ||
          data.points.some(
            (p: GraphPoint) =>
              !p ||
              !Number.isFinite(p.x) ||
              !Number.isFinite(p.y) ||
              (p.label !== undefined &&
                (typeof p.label !== "string" || p.label.length > 100)),
          ))
      )
        throw new Error("观察点数据无效。");
      if (
        data.viewport &&
        ![data.viewport.cx, data.viewport.cy, data.viewport.scale].every(
          Number.isFinite,
        )
      )
        throw new Error("视口数据无效。");
      if (
        data.viewport &&
        (data.viewport.scale < 1e-12 || data.viewport.scale > 100000)
      )
        throw new Error("视口比例超出范围。");
      const workspace = data.version === 2 ? decodeWorkspace(JSON.stringify({
        version: 1, viewport: data.viewport, points: data.points, refs: data.refs,
        grid: data.grid, axes: data.axes, ticks: data.ticks,
      })) : undefined;
      if (data.version === 2 && (!data.calculus || typeof data.calculus !== "object" || Array.isArray(data.calculus)))
        throw new Error("微积分研究设置无效。");
      const previous = snapshot(true);
      const resolved = refreshFunctionBindings(withFunctionNames(imported));
      validateFunctions(resolved);
      if (workspace) installCalculus(data.calculus);
      commit(resolved, false);
      recordEdit(previous);
      setSelected(imported.some((fn) => fn.id === data.selected) ? data.selected : imported[0]?.id || "");
      setPoints(data.points || []);
      if (data.viewport) setViewport(data.viewport);
      setRefs(workspace?.refs ?? []);
      setVerticalFactor([0.1, 0.25, 0.5, 1, 2, 4, 10].includes(data.verticalFactor) ? data.verticalFactor : 1);
      if (workspace) { setGrid(workspace.grid); setAxes(workspace.axes); setTicks(workspace.ticks); }
      cancelFormulaEdit();
      setBranchSourceId("");
      setStudyingLogEquation(false);
      setNotice("实验已导入。");
    });
  }
  function importProject(file: File) {
    void file.text().then(restoreProject).catch(() => setError("文件读取失败。"));
  }
  const powerStart = expression.lastIndexOf("^(", caretPosition);
  const exponentEditing =
    powerStart >= 0 &&
    [...expression.slice(powerStart + 1, caretPosition)].reduce(
      (n, c) => n + (c === "(" ? 1 : c === ")" ? -1 : 0),
      0,
    ) > 0;
  const displayed = useMemo(
    () => [
      ...functions,
      ...toolOverlays,
      ...equationCurves,
      ...(preview ? [preview] : []),
      ...(draft ? [draft] : []),
    ],
    [functions, toolOverlays, equationCurves, preview, draft],
  );
  const observed = draft || current;
  const limitFunction = functions.find(fn => fn.id === limitOpenId && fn.kind === "function")
    ?? (unconfirmedLimit?.id === limitOpenId ? unconfirmedLimit : undefined);
  const observedX = observationX(observation);
  const observedY = observing && observed && Number.isFinite(observedX)
    ? evaluateFunction(observed, observedX) : NaN;

  return (
    <div
      className={`app-shell ${keyboard && touchLayout ? "math-keyboard-open" : ""} ${manualLandscape ? "manual-landscape" : ""}`}
      style={{ "--math-dock-height": `${dockHeight}px` } as CSSProperties}
    >
      <header className="app-header" ref={headerRef}>
        <div className="brand">
          <strong>函数实验室</strong>
        </div>
        <WorkspaceTabs
          mode={workspaceMode}
          onChange={changeWorkspace}
          compact
        />
        <div className="header-actions">
          <button
            className="search-tools"
            aria-label="搜索工具"
            title="搜索工具 Ctrl+K"
            onClick={() => setPalette(true)}
          >
            <Search size={18} />
          </button>
          <button
            aria-label="撤销"
            title="撤销 Ctrl+Z"
            onClick={undo}
            disabled={!undoStack.length}
          >
            <Undo2 size={20} />
          </button>
          <button
            aria-label="重做"
            title="重做 Ctrl+Y"
            onClick={redo}
            disabled={!redoStack.length}
          >
            <Redo2 size={20} />
          </button>
          <button
            className="landscape-entry"
            aria-label={manualLandscape ? "退出横屏模式" : "横屏看图"}
            onClick={enterLandscape}
          >
            <Smartphone size={20} style={{ transform: "rotate(90deg)" }} />
          </button>
          <button
            aria-label="设置"
            aria-expanded={settingsOpen}
            onClick={() => {
              setSettingsOpen(!settingsOpen);
                  }}
          >
            <Settings size={23} />
          </button>
        </div>
        {orientationHint && (
          <div className="orientation-hint" role="status">
            {orientationHint}
            <button
              aria-label="关闭横屏提示"
              onClick={() => setOrientationHint("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {workspaceSaveWarning && <small className="workspace-save-warning" role="status">{workspaceSaveWarning}</small>}
        {settingsOpen && (
          <div className="header-popover settings-popover">
            <strong>画布与项目</strong>
            <label>
              <input
                type="checkbox"
                checked={showLegend}
                onChange={(e) => setShowLegend(e.target.checked)}
              />
              画布公式目录
            </label>
            <label>
              <input
                type="checkbox"
                checked={grid}
                onChange={(e) => setGrid(e.target.checked)}
              />
              网格
            </label>
            <label>
              <input
                type="checkbox"
                checked={axes}
                onChange={(e) => setAxes(e.target.checked)}
              />
              坐标轴
            </label>
            <label>
              <input
                type="checkbox"
                checked={ticks}
                onChange={(e) => setTicks(e.target.checked)}
              />
              刻度
            </label>
            <label>
              坐标标注
              <select
                aria-label="坐标标注"
                value={axisLabels}
                onChange={(event) => {
                  const mode = event.target.value as AxisLabelMode;
                  setAxisLabels(mode);
                  try {
                    localStorage.setItem("function-lab-axis-labels", mode);
                  } catch {}
                }}
              >
                <option value="auto">自动</option>
                <option value="numeric">数值</option>
                <option value="pi">整数＋π（两轴）</option>
                <option value="pi-x">π 刻度（仅横轴）</option>
              </select>
            </label>
            <button
              onClick={() => {
                setPoints([]);
                setRefs([]);
                setSettingsOpen(false);
              }}
            >
              清除观察标记
            </button>
            <button disabled={!functions.length} onClick={clearFunctions}>
              清空全部函数
            </button>
            <details>
              <summary>高级设置与实验</summary>
              <label>坐标轴比例 <select aria-label="坐标轴比例" value={verticalFactor} onChange={e => setVerticalFactor(Number(e.target.value))}>
                <option value={1}>等比例</option>
                {[0.1, 0.25, 0.5, 2, 4, 10].map(factor => <option key={factor} value={factor}>纵轴 ×{factor}</option>)}
              </select></label>
              <button type="button" onClick={() => { setPlaneStudy(true); setSettingsOpen(false); changeWorkspace("graph"); }}>参数方程与极坐标</button>
            </details>
            <NamedExperiments capture={captureProject} restore={restoreProject} />
            {workspaceSaveWarning && <>
              {damagedStorage && <button type="button" onClick={downloadDamagedStorage}>下载损坏缓存备份</button>}
              <button type="button" onClick={resumeWorkspaceSave}>将本页设为自动保存版本</button>
            </>}
            <button onClick={exportProject}>导出项目</button>
            <label className="button-label">
              导入项目
              <input
                type="file"
                accept=".json"
                hidden
                onChange={(e) => {
                  if (e.target.files?.[0]) importProject(e.target.files[0]);
                  e.target.value = "";
                  setSettingsOpen(false);
                }}
              />
            </label>
            <button onClick={() => setSettingsOpen(false)}>关闭</button>
          </div>
        )}
      </header>
      <main
        className={`workspace ${panel ? "" : "panel-hidden"}`}
        style={
          { "--portrait-graph-size": `${graphRatio * 100}svh` } as CSSProperties
        }
      >
        <aside className={`left-panel${editorCollapsed ? " editor-collapsed" : ""}`}>
          <button className="portrait-editor-toggle" type="button" aria-expanded={!editorCollapsed}
            onClick={() => {
              if (!editorCollapsed) {
                setKeyboard(false);
                inputRef.current?.blur();
              }
              setEditorCollapsed(!editorCollapsed);
            }}>
            {editorCollapsed ? "展开编辑" : "收起编辑"}
            {editorCollapsed && current ? ` · ${current.name}` : ""}
          </button>
          <div
            ref={inputAreaRef}
            className={`math-input-area ${keyboard ? "open" : ""}`}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addInput();
              }}
              className="input-form"
            >
              {editingFunctionId && (
                <div className="composer-context">
                  <span>
                    编辑{" "}
                    {functions.find((fn) => fn.id === editingFunctionId)
                      ?.alias || "函数"}
                  </span>
                  <button
                    type="button"
                    className="cancel-edit"
                    onClick={cancelFormulaEdit}
                  >
                    取消编辑
                  </button>
                </div>
              )}
              <label htmlFor="function-input">
                {editingFunctionId ? "编辑公式" : "输入公式"}
              </label>
              <div className="input-row">
                <span className="input-prefix">ƒ</span>
                <input
                  id="function-input"
                  aria-label="输入表达式"
                  ref={inputRef}
                  inputMode={touchLayout ? "none" : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sin(x)、x=2、x=ky+b"
                  value={expression}
                  onChange={(e) => {
                    composerRevision.current++;
                    setStudyInputActive(true);
                    setExpression(e.target.value);
                    setInputError("");
                    setCaretPosition(e.target.selectionStart ?? 0);
                    setSlotSelection(undefined);
                  }}
                  onSelect={(e) => {
                    const start = e.currentTarget.selectionStart ?? 0;
                    const end = e.currentTarget.selectionEnd ?? start;
                    setCaretPosition(start);
                    setSlotSelection(start === end ? undefined : [start, end]);
                  }}
                  onPaste={(event) => {
                    const pasted = event.clipboardData.getData("text");
                    if (!looksLikeLatex(pasted)) return;
                    event.preventDefault();
                    const revision = ++composerRevision.current;
                    const start = event.currentTarget.selectionStart ?? expression.length;
                    const end = event.currentTarget.selectionEnd ?? start;
                    const prefix = expression.slice(0, start);
                    const suffix = expression.slice(end);
                    const value = prefix + pasted + suffix;
                    setExpression(value);
                    setStudyInputActive(true);
                    setInputError("");
                    setCaretPosition(start + pasted.length);
                    setSlotSelection(undefined);
                    void import("./utils/formulaImport").then(({ importFormula }) => {
                      latexReader.current = importFormula;
                      if (composerRevision.current !== revision || inputRef.current?.value !== value.replace(/[\r\n]/g, "")) return;
                      const imported = importFormula(pasted);
                      setInputError(imported.reason);
                      setPastedLimit(imported.limit && !prefix && !suffix ? { source: value, setup: imported.limit } : undefined);
                      if (imported.limit && !prefix && !suffix) return;
                      if (imported.integral && !imported.reason && !prefix && !suffix) {
                        setPastedIntegral({ source: value, setup: imported.integral });
                        return;
                      }
                      setPastedIntegral(undefined);
                      if (!imported.graph) return;
                      const next = prefix + imported.graph + suffix;
                      const caret = start + imported.graph.length;
                      setExpression(next);
                      setCaretPosition(caret);
                      requestAnimationFrame(() => inputRef.current?.setSelectionRange(caret, caret));
                    }).catch(() => { if (composerRevision.current === revision) setInputError("无法加载 LaTeX 转换，请稍后重试。"); });
                  }}
                  onCompositionStart={() => setComposing(true)}
                  onCompositionEnd={() => setComposing(false)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || composing) return;
                    if (
                      !e.ctrlKey &&
                      !e.metaKey &&
                      !e.altKey &&
                      ["(", ")", "^", "Backspace"].includes(e.key)
                    ) {
                      e.preventDefault();
                      editInput(
                        e.key === "Backspace"
                          ? { type: "backspace" }
                          : { type: "insert", value: e.key },
                        false,
                      );
                    }
                  }}
                  onFocus={() => {
                    setStudyInputActive(true);
                    if (
                      !keyboard &&
                      (panel || preview || toolOverlays.length)
                    ) {
                      restoreOperation();
                      setPanel(false);
                    }
                    if (touchLayout) setKeyboard(true);
                  }}
                  onClick={() => {
                    setStudyInputActive(true);
                    if (touchLayout) setKeyboard(true);
                  }}
                />
                {pastedLimit && expression === pastedLimit.source && (
                  <button type="button" onClick={() => guarded(() => openLimitStudy(pastedLimit.setup, pastedLimit.source))}>打开极限研究</button>
                )}
                {pastedIntegral && expression === pastedIntegral.source && (
                  <button type="button" onClick={() => guarded(() => openPhotoIntegral(pastedIntegral.setup, pastedIntegral.source))}>打开积分研究</button>
                )}
                {expression && (
                  <button
                    type="button"
                    className="input-clear"
                    aria-label="清空输入"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => editInput({ type: "clear" }, touchLayout)}
                  >
                    <X size={17} />
                  </button>
                )}
              </div>
              {expression && (
                <div
                  className={`formula-preview ${exponentEditing ? "is-power-editing" : ""}`}
                  aria-label="公式排版预览"
                >
                  <MathFormula
                    expression={draft?.currentExpression || expression}
                    editable={draftPending ? undefined : { source: expression, select: selectFormulaRange }}
                    knownFunctionNames={functions.flatMap((fn) =>
                      fn.alias ? [fn.alias] : [],
                    )}
                  />
                  <span className="editing-hint">
                    {draftPending ? "草稿待完成 · 保留上一条有效预览" : draft && !studyInputActive && workspaceMode !== "graph"
                      ? "草稿保留 · 点输入框预览"
                      : completeUserExpression(expression).completion && draft
                        ? "已补齐右括号"
                        : exponentEditing
                          ? "指数 · 点跳出返回底数"
                          : draft && draft.currentExpression !== expression
                            ? "已识别"
                            : "实时公式"}
                  </span>
                </div>
              )}
              {expression && <FormulaSlots expression={expression} selection={slotSelection} caret={caretPosition}
                onSelect={selectFormulaRange} />}
              {inputError && expression && (
                <p className="input-error" role="alert">
                  {inputError}
                </p>
              )}
            </form>
            <ComposerAssist
              edit={editInput}
              expression={expression}
              variable={draft?.variable || functions.find(fn => fn.id === editingFunctionId)?.variable}
              onExpression={(text) => {
                setStudyInputActive(true);
                setExpression(text);
                setInputError("");
                setCaretPosition(text.length);
                setKeyboard(false);
                inputRef.current?.blur();
                requestAnimationFrame(() =>
                  inputRef.current?.setSelectionRange(text.length, text.length),
                );
              }}
            />
            <div className="composer-controls">
              <button
                className="photo-toggle"
                onClick={() => {
                  setKeyboard(false);
                  setPhotoOpen(true);
                }}
              >
                拍照识别
              </button>
              {photoOpen && (
                <Suspense fallback={<span>正在打开…</span>}>
                  <PhotoFormula
                    onClose={() => setPhotoOpen(false)}
                    viewport={viewport}
                    replacing={!!editingFunctionId}
                    sourceLatex={functions.find(fn => fn.id === editingFunctionId)?.sourceLatex}
                    prepareGraph={photoCandidate}
                    onIntegral={openPhotoIntegral}
                    onLimit={openLimitStudy}
                    onUse={(candidate) => {
                      commitComposerInput(candidate);
                      setPhotoOpen(false);
                    }}
                  />
                </Suspense>
              )}
              <button
                className="keyboard-toggle"
                aria-label={keyboard ? "收起数学键盘" : "打开数学键盘"}
                aria-expanded={keyboard}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => {
                  setKeyboard(!keyboard);
                  if (keyboard) inputRef.current?.blur();
                }}
              >
                {keyboard ? <ChevronDown size={15} /> : <Keyboard size={15} />}
                {keyboard ? "收起键盘" : "数学键盘"}
              </button>
              <button
                className="composer-submit"
                disabled={!expression.trim() || composing}
                onPointerDown={(event) => event.preventDefault()}
                onClick={addInput}
                aria-label={editingFunctionId ? "保存函数" : "添加函数"}
              >
                {editingFunctionId ? <Check size={15} /> : <Plus size={15} />}
                {editingFunctionId ? "保存" : "添加"}
              </button>
            </div>
            {keyboard && <MathKeyboard edit={editInput} />}
            {!expression && (
              <FunctionParameters
                fn={current}
                onGesture={(active) => { setParameterDragging(active); parameterGesture.current = active; if (active) parameterRecorded.current = false; }}
                onChange={(fn) =>
                  guarded(() => {
                    const record = !parameterGesture.current || !parameterRecorded.current;
                    commit(functions.map((f) => (f.id === fn.id ? fn : f)), record);
                    if (parameterGesture.current) parameterRecorded.current = true;
                  })
                }
              />
            )}
          </div>
              {current?.kind === "function" && <FunctionProperties key={current.id} fn={current}
                min={viewport.cx - (graphPanelRef.current?.clientWidth || 800) / (2 * viewport.scale)}
                max={viewport.cx + (graphPanelRef.current?.clientWidth || 800) / (2 * viewport.scale)} />}
          <div className="function-list-heading">
            <span className="list-heading-title">
              函数 <span className="function-count">{functions.length}</span>
            </span>
            <div className="function-list-heading-actions">
              {functions.some((fn) => !fn.visible) && (
                <button
                  className="show-all-functions"
                  onClick={() =>
                    commit(functions.map((fn) => ({ ...fn, visible: true })))
                  }
                >
                  显示全部
                </button>
              )}
            </div>
          </div>
          {deletedName && (
            <div className="function-delete-feedback" role="status">
              <span>已删除 {deletedName}</span>
              <button onClick={undo}>撤销</button>
              <button
                aria-label="关闭删除提示"
                onClick={() => setDeletedName("")}
              >
                <X size={12} />
              </button>
            </div>
          )}
          <div className="function-list-section">
            {!functions.length && (
              <div className="function-empty">
                输入公式，开始画图。
                {undoStack.length > 0 && (
                  <button onClick={undo}>撤销清空</button>
                )}
              </div>
            )}
            <FunctionList
              functions={functions}
              selected={current?.id || ""}
              onSelect={selectFunction}
              onEdit={(fn) => {
                const showKeyboard = touchLayout || keyboard;
                selectFunction(fn.id);
                setPreview(null);
                setToolOverlays((overlays) =>
                  overlays.length ? [] : overlays,
                );
                setComparison("");
                setEditingFunctionId(fn.id);
                setExpression(fn.currentExpression);
                setInputError("");
                setKeyboard(showKeyboard);
                requestAnimationFrame(() => {
                  inputRef.current?.focus({ preventScroll: true });
                  inputRef.current?.setSelectionRange(
                    fn.currentExpression.length,
                    fn.currentExpression.length,
                  );
                });
              }}
              onTools={(fn) => {
                setWorkspaceMode("graph");
                if (!panel) operationBefore.current = { points, refs };
                if (fn.id !== current?.id) setPreview(null);
                setSelected(fn.id);
                setToolMode("more");
                setPanel(true);
                setKeyboard(false);
                setNotice("");
              }}
              onChange={(fn) => {
                guarded(() =>
                  commit(functions.map((f) => (f.id === fn.id ? fn : f))),
                );
              }}
              onDelete={deleteFunction}
              onCopy={(fn) =>
                guarded(() =>
                  add({
                    ...fn,
                    id: crypto.randomUUID(),
                    name: fn.name + " 副本",
                    locked: false,
                  }),
                )
              }
              onSolo={(id) =>
                commit(functions.map((f) => ({ ...f, visible: f.id === id })))
              }
            />
          </div>
        </aside>
        <section
          ref={graphPanelRef}
          className={`graph-panel ${workspaceMode !== "graph" ? "calculus-workspace" : panel && !keyboard ? "tools-open" : ""}`}
          aria-label="函数绘图工作台"
        >
          <WorkspaceTabs mode={workspaceMode} onChange={changeWorkspace} />
          {workspaceMode === "graph" && limitFunction ? <LimitStudy
            key={limitFunction.id} fn={limitFunction}
            imported={limitStudy?.id === limitFunction.id ? limitStudy : undefined}
            initialTarget={observation}
            onParameter={(name, value) => guarded(() => commit(functions.map(fn => fn.id === limitFunction.id
              ? { ...fn, parameters: { ...fn.parameters, [name]: value } } : fn)))}
            onConfirm={() => !unconfirmedLimit || guarded(() => {
              add(unconfirmedLimit);
              setUnconfirmedLimit(undefined);
              setLimitStudy(setup => setup ? { ...setup, confirmWholeQuotient: false } : undefined);
            })}
            onClose={() => { setLimitOpenId(""); setUnconfirmedLimit(undefined); }}
          /> : planeStudy ? <PlaneCurveStudy onClose={() => setPlaneStudy(false)} /> : workspaceMode !== "graph" ? (
            <CalculusLab
              key={`${integralImport?.id || "calculus"}-${projectRevision}`}
              importedBounds={integralImport}
              current={studyInputActive && draft ? draft : current}
              mode={workspaceMode}
              viewport={viewport}
              onViewport={setViewport}
              onFullscreen={toggleGraphFullscreen}
              operationError={error}
              canSave={() => !storageConflict.current}
              onSave={(fn) =>
                guarded(() => {
                  if (fn.calculusLink?.sourceId === "draft") {
                    const origin = prepareInputDraft();
                    const next = editingFunctionId
                      ? functions.map((f) =>
                          f.id === editingFunctionId ? origin : f,
                        )
                      : [...functions, origin];
                    commit([
                      ...next,
                      {
                        ...fn,
                        calculusLink: {
                          ...fn.calculusLink,
                          sourceId: origin.id,
                        },
                      },
                    ]);
                    setSelected(origin.id);
                    setExpression("");
                    setEditingFunctionId("");
                  } else {
                    add(fn);
                    setSelected(current?.id || "");
                  }
                })
              }
            />
          ) : (
            <>
              <div className="graph-stage">
                <GraphCanvas
                  functions={displayed}
                  legendFunctions={functions}
                  sampleCount={parameterDragging ? 420 : undefined}
                  showLegend={showLegend}
                  selected={current?.id}
                  onTrace={tracing && observed?.kind === "function" ? x => setObservation(String(x)) : undefined}
                  onSelect={selectFunction}
                  overlayKey={`${showLegend}|${panel}|${toolMode}|${keyboard}|${current?.id}|${error}|${notice}|${preview?.id}`}
                  viewport={viewport}
                  onViewportChange={setViewport}
                  onBoxZoom={boxZoom ? view => { setPreviousView(viewport); setViewport(view); setBoxZoom(false); } : undefined}
                  grid={grid}
                  axes={axes}
                  ticks={ticks}
                  axisLabels={axisLabels}
                  verticalFactor={refs.length || current?.kind === "relation" ? 1 : verticalFactor}
                  points={[...points, ...correspondencePoints, ...(Number.isFinite(observedY) ? [{ x: observedX, y: observedY, label: "x₀" }] : [])]}
                  onPoint={(p) =>
                    guarded(() => {
                      if (points.length >= 5000)
                        throw new Error(
                          "观察点已达 5000 个，请先清除部分标记。",
                        );
                      editPoints([...points, { ...p, origin: "manual", label: nextPointLabel(points) }]);
                    })
                  }
                  referenceLines={refs}
                />
                <div className="view-tools">
                  {observed?.kind === "function" && <button aria-label="观察函数点"
                    title="观察函数点" aria-expanded={observing} onClick={() => { setObserving(!observing); if (observing) setTracing(false); }}>x₀</button>}
                  <button
                    aria-label="放大"
                    onClick={() =>
                      setViewport((v) => ({
                        ...v,
                        scale: Math.min(100000, v.scale * 1.3),
                      }))
                    }
                  >
                    <Plus size={21} />
                  </button>
                  <button
                    aria-label="缩小"
                    onClick={() =>
                      setViewport((v) => ({
                        ...v,
                        scale: Math.max(1e-12, v.scale / 1.3),
                      }))
                    }
                  >
                    <Minus size={21} />
                  </button>
                  <button
                    aria-label="复位"
                    title="复位"
                    onClick={() => setViewport(defaultView)}
                  >
                    <Home size={20} />
                  </button>
                  <button
                    aria-label="适应视图"
                    title="适应视图：调整到曲线的主要区域"
                    onClick={() => fit()}
                  >
                    <Scan size={20} />
                  </button>
                  <button type="button" aria-pressed={boxZoom} title="启用后在图上拖出一个矩形" onClick={() => setBoxZoom(active => !active)}>框选</button>
                  <button type="button" aria-label="返回上一视图" disabled={!previousView} onClick={() => { if (previousView) { setViewport(previousView); setPreviousView(viewport); } }}>返回</button>
                  <button
                    aria-label={graphFullscreen ? "退出全屏" : "全屏"}
                    title={graphFullscreen ? "退出全屏" : "全屏看图"}
                    aria-pressed={graphFullscreen}
                    onClick={toggleGraphFullscreen}
                  >
                    {graphFullscreen ? (
                      <Minimize2 size={19} />
                    ) : (
                      <Maximize2 size={19} />
                    )}
                  </button>
                </div>
                {observing && observed?.kind === "function" &&
                  <PointObservation key={observed.id} fn={observed} value={observation} onChange={setObservation}
                    imported={limitStudy?.id === observed.id ? limitStudy : undefined}
                    onOpenLimit={current?.kind === "function" ? () => setLimitOpenId(current.id) : undefined}
                    tracing={tracing} onTraceToggle={() => setTracing(active => !active)}
                    onPin={Number.isFinite(observedY) ? () => editPoints([...points, { x: observedX, y: observedY, origin: "manual", label: nextPointLabel(points) }]) : undefined} />}
              </div>
              {current && (
                <FunctionActions
                  hidden={keyboard}
                  onLimit={() => setLimitOpenId(current.id)}
                  current={current}
                  functions={functions}
                  mode={toolMode}
                  open={panel}
                  preview={preview}
                  comparison={comparison}
                  onCompare={(key) =>
                    guarded(() => {
                      if (comparison === key) {
                        setToolOverlays((overlays) =>
                          overlays.length ? [] : overlays,
                        );
                        setComparison("");
                        return;
                      }
                      const mirror = transform(current, key);
                      setToolOverlays([
                        {
                          ...mirror,
                          color: chooseFunctionColor(functions),
                          lineStyle: "dashed",
                        },
                      ]);
                      setComparison(key);
                    })
                  }
                  feedback={notice}
                  error={error}
                  onSelect={selectFunction}
                  onOpen={(mode) => {
                    const pending =
                      !!preview ||
                      toolOverlays.length > 0 ||
                      (["parity", "roots", "intersections"].includes(
                        toolMode,
                      ) &&
                        !!notice);
                    if (!panel && !pending)
                      operationBefore.current = { points, refs };
                    if (mode !== toolMode) restoreOperation();
                    setToolMode(mode);
                    setPanel(true);
                    if (mode !== toolMode || !preview) setPreview(null);
                    setError("");
                    if (mode !== toolMode) setNotice("");
                    setKeyboard(false);
                  }}
                  onClose={() => {
                    setPanel(false);
                    setError("");
                  }}
                  onCancel={restoreOperation}
                  onPreview={previewResult}
                  onSave={() =>
                    guarded(() => {
                      if (preview) {
                        const target = current.id;
                        const name = preview.alias;
                        add({ ...preview, lineStyle: "solid" });
                        setSelected(target);
                        setNotice(`已添加 ${name}，继续调节或选择其他工具。`);
                        operationBefore.current = { points, refs };
                      }
                    })
                  }
                  onAction={action}
                  onUpdate={(fn) =>
                    guarded(() =>
                      commit(functions.map((f) => (f.id === fn.id ? fn : f))),
                    )
                  }
                  onError={setError}
                  x0={x0}
                  onX0={setX0}
                  second={second}
                  onSecond={setSecond}
                  points={points}
                  onPoints={editPoints}
                  onRefs={setRefs}
                  onCorrespondence={setCorrespondencePoints}
                />
              )}
              {branchSource && branchOptions.length > 0 && <section className="value-table" aria-label="反函数分支">
                <span>为 {branchSource.name} 选择单调分支 </span>
                {branchOptions.map(domain => <button type="button" key={domain.min} onClick={() => guarded(() => applyInverseBranch(branchSource, domain))}>{formatDomain(domain)}</button>)}
                <button type="button" onClick={() => setBranchSourceId("")}>取消</button>
              </section>}
              {studyingLogEquation && <section className="value-table" aria-label="对数方程参数研究">
                <button type="button" onClick={() => setStudyingLogEquation(false)}>关闭方程研究</button>
                <LogLinearStudy input={logParameter} a={logCoefficient} onChange={setLogParameter} onLocate={({ x, y }) => { setPreviousView(viewport); setViewport({ ...viewport, cx: x, cy: y }); }} />
              </section>}
              {current?.kind === "function" && <ValueTable current={current} functions={functions}
                onDifference={other => guarded(() => {
                  const difference = prepareFunction(`${current.alias}(x)-${other.alias}(x)`, functions.length, functions);
                  add({ ...difference, name: `${current.name} − ${other.name}`, lineStyle: "dashed" });
                })} onLocate={(x, y) => { setPreviousView(viewport); setViewport({ ...viewport, cx: x, cy: y }); setObservation(String(x)); setObserving(true); }} />}
              {points.length > 0 && (
                <div className="point-strip">
                  {points.map((p, i) => (
                    <MarkerEditor key={i} point={p}
                      onUpdate={(next) => editPoints(points.map((item, j) => j === i ? next : item))}
                      onDelete={() => editPoints(points.filter((_, j) => i !== j))}
                      onLocate={() => { setPreviousView(viewport); setViewport({ ...viewport, cx: p.x, cy: p.y }); }} />
                  ))}
                </div>
              )}
              {notice && !panel && !expression && (
                <div className="graph-notice" role="status">
                  <span>{notice}</span>
                  <button
                    aria-label="关闭操作提示"
                    onClick={() => setNotice("")}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              {error && !panel && !expression && (
                <div className="graph-feedback" role="alert">
                  {error}
                </div>
              )}
              <div
                className={`graph-resize-handle ${graphResizing ? "is-resizing" : ""}`}
                role="separator"
                tabIndex={0}
                aria-label="调整图像区域高度"
                aria-orientation="horizontal"
                aria-valuemin={25}
                aria-valuemax={85}
                aria-valuenow={Math.round(graphRatio * 100)}
                aria-valuetext={`图像高度 ${Math.round(graphRatio * 100)}%`}
                onPointerDown={(e) => {
                  if (e.button !== 0 || graphResize.current) return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setGraphResizing(true);
                  graphResize.current = {
                    id: e.pointerId,
                    y: e.clientY,
                    height:
                      e.currentTarget.parentElement!.getBoundingClientRect()
                        .height,
                    viewport: document.documentElement.clientHeight,
                  };
                }}
                onPointerMove={(e) => {
                  const start = graphResize.current;
                  if (
                    !start ||
                    start.id !== e.pointerId ||
                    Math.abs(e.clientY - start.y) < 4
                  )
                    return;
                  resizeGraph(
                    (start.height + e.clientY - start.y) / start.viewport,
                  );
                }}
                onPointerUp={(e) => {
                  if (graphResize.current?.id !== e.pointerId) return;
                  graphResize.current = null;
                  setGraphResizing(false);
                  if (e.currentTarget.hasPointerCapture(e.pointerId))
                    e.currentTarget.releasePointerCapture(e.pointerId);
                }}
                onPointerCancel={(e) => {
                  if (graphResize.current?.id !== e.pointerId) return;
                  graphResize.current = null;
                  setGraphResizing(false);
                }}
                onLostPointerCapture={(e) => {
                  if (graphResize.current?.id !== e.pointerId) return;
                  graphResize.current = null;
                  setGraphResizing(false);
                }}
                onDoubleClick={() => resizeGraph(0.6)}
                onKeyDown={(e) => {
                  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key))
                    return;
                  e.preventDefault();
                  resizeGraph(
                    e.key === "Home"
                      ? 0.25
                      : e.key === "End"
                        ? 0.85
                        : graphRatio + (e.key === "ArrowDown" ? 0.05 : -0.05),
                  );
                }}
              >
                <span className="resize-grip" />
                <span>按住这里 · 上下拖拽</span>
              </div>
            </>
          )}
        </section>
      </main>
      <footer>
        函数实验室 <span>从公式到图像，从变换到理解。</span>
        <span>{functions.filter((f) => f.visible).length} 条可见曲线</span>
      </footer>
      {palette && (
        <CommandPalette
          onAction={(key) => {
            setWorkspaceMode("graph");
            action(key);
          }}
          onClose={() => setPalette(false)}
        />
      )}
    </div>
  );
}
