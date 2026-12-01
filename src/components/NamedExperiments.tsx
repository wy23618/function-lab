import { useState } from "react";
import { readExperiments, saveExperiment } from "../services/namedExperiments";

export default function NamedExperiments({
  capture,
  restore,
}: {
  capture: () => string;
  restore: (text: string) => boolean;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState("");
  let items;
  try {
    items = readExperiments();
  } catch {
    return <p role="alert">本机实验列表读取失败，可以用导出项目备份工作区。</p>;
  }
  return (
    <details>
      <summary>本机实验</summary>
      <label>
        实验名称{" "}
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          try {
            const saved = saveExperiment(name, capture());
            setSelected(saved.id);
            setVersion((previous) => previous + 1);
            setMessage("已另存为独立实验。");
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "未能保存实验，可以先导出备份。",
            );
          }
        }}
      >
        另存当前实验
      </button>
      <label>
        已保存实验{" "}
        <select
          key={version}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">选择实验</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!selected}
        onClick={() => {
          const entry = items.find((item) => item.id === selected);
          if (entry && restore(entry.project))
            setMessage(`已恢复 ${entry.name}。`);
        }}
      >
        恢复到工作区
      </button>
      {message && <small role="status">{message}</small>}
    </details>
  );
}
