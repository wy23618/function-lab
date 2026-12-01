import { constantValue } from "../services/calculusEngine";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactCrop, { type PercentCrop } from "react-image-crop";
import { Camera } from "lucide-react";
import { importFormula, type IntegralImport, type LimitImport } from "../utils/formulaImport";
import type { FunctionDefinition, Viewport } from "../types/function";
import GraphCanvas from "./GraphCanvas";
import MathFormula from "./MathFormula";
import FormulaSlots from "./FormulaSlots";
import { formatDomain } from "../utils/formatMath";
import {
  addOcrUsage,
  formatOcrEstimate,
  loadOcrUsage,
} from "../services/ocrUsage";
import { parseOcrUsage, type OcrUsage } from "../utils/ocrUsage";
import {
  formulaLengthLimit,
  loadFormulas,
  saveFormulas,
  type SavedFormula,
} from "../services/formulaLibrary";
import "katex/dist/katex.min.css";
import "react-image-crop/dist/ReactCrop.css";
import "./photoFormula.css";

const fullCrop: PercentCrop = {
  unit: "%",
  x: 0,
  y: 0,
  width: 100,
  height: 100,
};

export default function PhotoFormula({
  onUse,
  onClose,
  prepareGraph,
  onIntegral,
  onLimit,
  viewport: initialViewport,
  replacing,
  sourceLatex,
}: {
  onUse: (value: FunctionDefinition) => void;
  onClose: () => void;
  prepareGraph: (value: string, source: string, study?: "limit" | "integral") => FunctionDefinition;
  onLimit: (setup: LimitImport, source: string) => void;
  onIntegral: (setup: IntegralImport, source: string) => void;
  viewport: Viewport;
  replacing: boolean;
  sourceLatex?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const graphInput = useRef<HTMLInputElement>(null);
  const formulaDetails = useRef<HTMLDetailsElement>(null);
  const formulaInput = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<[number, number]>();
  const [viewport, setViewport] = useState(initialViewport);
  const [url, setUrl] = useState("");
  const [crop, setCrop] = useState(fullCrop);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [latex, setLatex] = useState("");
  const [original, setOriginal] = useState(sourceLatex ?? "");
  const [override, setOverride] = useState<string | null>(null);
  const [integralEdits, setIntegralEdits] = useState<Partial<IntegralImport>>({});
  const [libraryName, setLibraryName] = useState("");
  const [formulas, setFormulas] = useState(loadFormulas);
  const [notice, setNotice] = useState("");
  const [usage, setUsage] = useState<OcrUsage | null>(null);
  const [totalUsage, setTotalUsage] = useState(loadOcrUsage);
  const [showLibrary, setShowLibrary] = useState(false);
  const preview = useMemo(() => importFormula(latex), [latex]);
  const integral = preview.integral ? { ...preview.integral, ...integralEdits } : undefined;
  const expression = override ?? preview.graph ?? "";
  const studyKind = integral ? "integral" : preview.limit ? "limit" : undefined;
  const studyExpression = integral?.expression ?? preview.limit?.expression;
  let integralFieldError = "";
  if (integral) {
    const variable = integral.expression.match(/^source\(([A-Za-z])\)=/)?.[1];
    if (!variable || variable === "e") integralFieldError = "请填写有效的积分变量。";
    else {
      try { constantValue(integral.lower, true); }
      catch { integralFieldError = "请核对积分下限。"; }
      if (!integralFieldError && integral.definite) {
        try { constantValue(integral.upper, true); }
        catch { integralFieldError = "请核对积分上限。"; }
      }
      if (!integral.definite && !/^[xt]$/.test(integral.upper)) integralFieldError ||= "请核对积分上限。";
    }
  }
  const { candidate, studyCandidate } = useMemo(() => {
    function validate(text: string, study?: "limit" | "integral") {
      if (!text.trim() || (study && /^source\(\)=/.test(text))) return {};
      try {
        return { fn: prepareGraph(text.trim(), original || latex, study) };
      } catch (failure) {
        return {
          problem: failure instanceof Error ? failure.message : "请检查绘图表达式。",
        };
      }
    }
    const studyCandidate = studyExpression ? validate(studyExpression, studyKind) : {};
    return {
      candidate: preview.graph || override !== null ? validate(expression) : studyCandidate,
      studyCandidate,
    };
  }, [expression, override, preview.graph, studyExpression, studyKind, prepareGraph, original, latex]);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    const visual = window.visualViewport;
    const resize = () => {
      if (!element || !visual) return;
      element.style.setProperty("--photo-visual-height", `${visual.height}px`);
    };
    resize();
    visual?.addEventListener("resize", resize);
    return () => {
      visual?.removeEventListener("resize", resize);
      revision.current++;
      request.current?.abort();
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  function editFormula(value: string) {
    revision.current++;
    setLatex(value);
    setOverride(null);
    setIntegralEdits({});
    setNotice("");
    setSelection(undefined);
    setError("");
  }

  function keepFormula(next: SavedFormula[], message: string) {
    try {
      saveFormulas(next);
      setFormulas(next);
      setNotice(message);
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : "无法保存公式。");
    }
  }

  async function copyFormula() {
    try {
      await navigator.clipboard.writeText(latex.trim());
      setNotice("已复制 LaTeX。");
    } catch {
      setNotice("复制失败，可手动复制。");
    }
  }

  function selectFile(file?: File) {
    if (!file) return;
    setUrl(URL.createObjectURL(file));
    setReady(false);
    setCrop(fullCrop);
    setError("");
  }

  async function recognize() {
    const source = photo.current;
    if (!source || !ready || !crop.width || !crop.height) return;
    setBusy(true);
    setError("");
    setUsage(null);
    const controller = new AbortController();
    request.current = controller;
    const started = ++revision.current;
    const timer = window.setTimeout(() => controller.abort(), 120000);
    try {
      const width = (source.naturalWidth * crop.width) / 100;
      const height = (source.naturalHeight * crop.height) / 100;
      const scale = Math.min(1, 1800 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法读取图片。");
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        source,
        (source.naturalWidth * crop.x) / 100,
        (source.naturalHeight * crop.y) / 100,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.95),
      );
      if (!blob) throw new Error("无法读取选区。");
      const response = await fetch(
        `${import.meta.env.BASE_URL}api/ocr/formula`,
        {
          method: "POST",
          body: blob,
          signal: controller.signal,
        },
      );
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw new Error("当前站点未连接公式识别服务。");
      const result = await response.json();
      if (
        request.current !== controller ||
        started !== revision.current ||
        controller.signal.aborted
      )
        return;
      const consumed = parseOcrUsage(result.usage);
      if (consumed) {
        setUsage(consumed);
        const stored = loadOcrUsage();
        setTotalUsage(
          addOcrUsage(
            stored.calls >= totalUsage.calls ? stored : totalUsage,
            consumed,
          ),
        );
      }
      if (!response.ok || typeof result.latex !== "string")
        throw new Error(result.error || "识别失败，请重试。");
      if (result.latex.length > formulaLengthLimit)
        throw new Error("公式过长，请缩小选区。");
      setOriginal(result.latex);
      editFormula(result.latex);
    } catch (failure) {
      if (request.current !== controller || started !== revision.current)
        return;
      setError(
        controller.signal.aborted
          ? "识别超时，请重试。"
          : failure instanceof Error
            ? failure.message
            : "无法连接识别服务。",
      );
    } finally {
      clearTimeout(timer);
      if (request.current === controller) setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="photo-formula"
      aria-labelledby="photo-title"
      onCancel={onClose}
    >
      <h2 id="photo-title">
        <Camera size={20} /> 拍照识别
      </h2>
      <div className="photo-inputs">
        <label>
          选择图片
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(event) => selectFile(event.target.files?.[0])}
          />
        </label>
        <label>
          打开相机
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={busy}
            onChange={(event) => selectFile(event.target.files?.[0])}
          />
        </label>
      </div>
      <div className="photo-compare">
        {url && (
          <>
            <section aria-label="照片选区">
              <small>框住一个公式，只上传选区。</small>
              <ReactCrop
                crop={crop}
                disabled={busy}
                onChange={(_, percent) => setCrop(percent)}
              >
                <img
                  ref={photo}
                  src={url}
                  alt="待识别原图"
                  onLoad={() => setReady(true)}
                  onError={() => setError("图片无法打开，请选用 JPG 或 PNG。")}
                />
              </ReactCrop>
              <button
                disabled={!ready || busy || !crop.width || !crop.height}
                onClick={recognize}
              >
                {busy ? "正在识别…" : "识别选区"}
              </button>
            </section>
          </>
        )}
        <section aria-label="客户端校对与预览">
          {preview.html && (
            <div
              className="photo-result"
              aria-label="照片识别排版"
              dangerouslySetInnerHTML={{ __html: preview.html }}
            />
          )}
          {preview.limit?.confirmWholeQuotient && <p>lim 在分子里，请确认作用范围。</p>}
          {!integral && preview.reason && (
            <div className="photo-correction">
              <p className="input-error" role="status">{preview.reason}</p>
              <button type="button" onClick={() => {
                if (formulaDetails.current) formulaDetails.current.open = true;
                formulaInput.current?.focus();
              }}>
                校对原式
              </button>
            </div>
          )}
          {(preview.graph || override !== null) && (
            <>
              <label>
                核对并编辑表达式
                <input
                  ref={graphInput}
                  value={expression}
                  autoComplete="off"
                  spellCheck={false}
                  onSelect={(event) =>
                    setSelection([
                      event.currentTarget.selectionStart ?? 0,
                      event.currentTarget.selectionEnd ?? 0,
                    ])
                  }
                  onChange={(event) => {
                    revision.current++;
                    setOverride(event.target.value);
                  }}
                />
              </label>
              <FormulaSlots
                expression={expression}
                selection={selection}
                onSelect={(start, end) => {
                  graphInput.current?.focus({ preventScroll: true });
                  graphInput.current?.setSelectionRange(start, end);
                  setSelection([start, end]);
                }}
              />
            </>
          )}
          {candidate.problem && (
            <p className="input-error" role="alert">{candidate.problem}</p>
          )}
          {integral && (
            <div className="photo-integral-fields" aria-label="积分校对结果">
              <label>被积函数 <input aria-label="被积函数" value={integral.expression.replace(/^source\(.*?\)=/, "")} onChange={event => {
                const variable = integral.expression.match(/^source\((.*?)\)=/)?.[1] || "";
                setIntegralEdits(edits => ({ ...edits, expression: `source(${variable})=${event.target.value}` }));
              }} /></label>
              <label>变量 <input aria-label="积分变量" value={integral.expression.match(/^source\((.*?)\)=/)?.[1] || ""} onChange={event => setIntegralEdits(edits => ({ ...edits, expression: integral.expression.replace(/^source\(.*?\)=/, `source(${event.target.value})=`) }))} /></label>
              <label>下限 <input aria-label="校对积分下限" value={integral.lower} onChange={event => setIntegralEdits(edits => ({ ...edits, lower: event.target.value }))} /></label>
              <label>上限 <input aria-label="校对积分上限" value={integral.upper} onChange={event => setIntegralEdits(edits => ({ ...edits, upper: event.target.value, definite: !/^[A-Za-z]$/.test(event.target.value.trim()) || event.target.value.trim() === "e" }))} /></label>
              {integralFieldError && <p role="alert">{integralFieldError}</p>}
            </div>
          )}
          {candidate.fn && (
            <div className="photo-graph" aria-label="即将绘制的函数">
              <MathFormula expression={candidate.fn.currentExpression} />
              <small>定义域 {formatDomain(candidate.fn.domain)}</small>
              <div className="photo-graph-stage">
                <GraphCanvas
                  functions={[{ ...candidate.fn, visible: true }]}
                  viewport={viewport}
                  onViewportChange={setViewport}
                  grid
                  axes
                  ticks
                  points={[]}
                  onPoint={() => {}}
                  referenceLines={[]}
                  sampleCount={500}
                  hideSelection
                  showCurveLabels={false}
                />
              </div>
            </div>
          )}
          {preview.html && !preview.graph && override === null &&
            (!studyKind || studyCandidate.problem || (replacing && preview.limit)) && (
            <div className="photo-library-controls">
              <button type="button" onClick={() => setOverride("")}>
                手动填写绘图式
              </button>
            </div>
          )}
        </section>
      </div>
      <details className="photo-usage">
        <summary>识别用量</summary>
        {usage && (
          <p>
            本次输入 {usage.input}（缓存命中 {usage.cached}），输出{" "}
            {usage.output}。估算 {formatOcrEstimate(usage)}。
          </p>
        )}
        {totalUsage.calls > 0 ? (
          <p>
            本浏览器累计 {totalUsage.calls} 次，
            {(totalUsage.input + totalUsage.output).toLocaleString()}{" "}
            tokens，估算 {formatOcrEstimate(totalUsage)}。
          </p>
        ) : (
          <p>暂无用量记录。</p>
        )}
        <small>
          费用为美元估算。仅统计本浏览器。
        </small>
      </details>
      <details ref={formulaDetails} open={!latex || preview.invalid ? true : undefined}>
        <summary>公式原文与校对</summary>
        <label>
          公式原文（LaTeX）
          <textarea
            ref={formulaInput}
            value={latex}
            maxLength={formulaLengthLimit}
            rows={2}
            spellCheck={false}
            placeholder="识别后可校对，也可以直接粘贴 LaTeX"
            onChange={(event) => editFormula(event.target.value)}
          />
        </label>
        {original && original !== latex && (
          <details>
            <summary>识别原文</summary>
            <pre>{original}</pre>
          </details>
        )}
      </details>
      {error && <p role="alert">{error}</p>}
      <details className="photo-extras">
        <summary>复制与收藏</summary>
      <div className="photo-library-controls">
        <button
          type="button"
          onClick={() => setShowLibrary(!showLibrary)}
          aria-expanded={showLibrary}
        >
          已存公式（{formulas.length}）
        </button>
        <button
          type="button"
          onClick={copyFormula}
          disabled={!latex.trim() || busy}
        >
          复制 LaTeX
        </button>
        <button
          type="button"
          disabled={!latex.trim() || busy}
          onClick={() =>
            keepFormula(
              [
                {
                  latex: latex.trim(),
                  name: libraryName.trim() || undefined,
                  graph: candidate.fn && !integral && expression ? expression : undefined,
                  domain: candidate.fn ? formatDomain(candidate.fn.domain) : undefined,
                  integral: !integralFieldError && studyCandidate.fn ? integral : undefined,
                },
                ...loadFormulas().filter((item) => item.latex !== latex.trim()),
              ],
              "已保存在此浏览器。",
            )
          }
        >
          保存公式
        </button>
      </div>
      {showLibrary && (
        <div>
        <label>收藏名称 <input value={libraryName} maxLength={100} onChange={e => setLibraryName(e.target.value)} /></label>
        <ul className="photo-library-list">
          {formulas.map((item, index) => (
            <li key={item.latex}>
              <button
                type="button"
                disabled={busy}
                title={item.domain ? `${item.latex} · 显式定义域 ${item.domain}` : item.latex}
                onClick={() => {
                  editFormula(item.latex);
                  setOriginal(item.latex);
                  setLibraryName(item.name ?? "");
                  if (item.graph && item.graph !== importFormula(item.latex).limit?.expression)
                    setOverride(item.graph);
                  if (item.integral) setIntegralEdits(item.integral);
                }}
              >
                {item.name || item.latex}
              </button>
              <button
                type="button"
                aria-label={`删除已存公式 ${index + 1}`}
                onClick={() =>
                  keepFormula(
                    loadFormulas().filter((stored) => stored.latex !== item.latex),
                    "已删除。",
                  )
                }
              >
                删除
              </button>
            </li>
          ))}
        </ul>
        </div>
      )}
      {notice && <small role="status">{notice}</small>}
      </details>
      <footer>
        <button onClick={onClose}>关闭</button>
        {preview.limit && !replacing && <button className="photo-primary" type="button" disabled={busy || !studyCandidate.fn} onClick={() => {
          try { onLimit(preview.limit!, original || latex); }
          catch (failure) { setError(failure instanceof Error ? failure.message : "无法打开极限研究。"); }
        }}>打开极限研究</button>}
        {preview.integral && !replacing && (
          <button
            className="photo-primary"
            type="button"
            disabled={busy || !studyCandidate.fn || !!integralFieldError}
            onClick={() => {
              try {
                onIntegral(integral!, original || latex);
              } catch (failure) {
                setError(
                  failure instanceof Error
                    ? failure.message
                    : "无法打开积分研究。",
                );
              }
            }}
          >
            打开积分研究
          </button>
        )}
        {(preview.graph || preview.integral || override !== null) && (
          <button
            className={preview.integral ? undefined : "photo-primary"}
            disabled={!candidate.fn || busy}
            onClick={() => {
              if (!candidate.fn) return;
              try {
                onUse(candidate.fn);
              } catch (failure) {
                setError(
                  failure instanceof Error ? failure.message : "无法添加公式。",
                );
              }
            }}
          >
            {preview.integral ? "只画被积函数" : replacing ? "替换当前函数" : "添加到图像"}
          </button>
        )}
      </footer>
    </dialog>
  );
}
