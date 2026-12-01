export type NamedExperiment = { id: string; name: string; project: string };
const storageKey = "function-lab-named-experiments-v1";

export function readExperiments(): NamedExperiment[] {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return [];
  const items: unknown = JSON.parse(raw);
  if (
    !Array.isArray(items) ||
    !items.every(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.project === "string",
    )
  )
    throw new Error("本机实验列表无法读取。");
  return items;
}

export function saveExperiment(name: string, project: string) {
  const title = name.trim();
  if (!title || title.length > 80)
    throw new Error("实验名称须为 1–80 个字符。");
  const entry = { id: crypto.randomUUID(), name: title, project };
  const next = [...readExperiments(), entry];
  localStorage.setItem(storageKey, JSON.stringify(next));
  return entry;
}
