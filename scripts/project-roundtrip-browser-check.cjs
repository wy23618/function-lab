const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const url = process.env.LAB_URL || "http://127.0.0.1:5173/";
(async () => {
  const b = await chromium.launch(
    process.env.LAB_CHROMIUM ? {} : { channel: "chrome" },
  );
  try {
    const p = await b.newPage({
      viewport: { width: 1366, height: 768 },
      acceptDownloads: true,
    });
    await p.addInitScript(() => {
      const w = JSON.parse(
        localStorage.getItem("function-lab-workspace-v1") ||
          '{"version":1,"viewport":{"cx":0,"cy":0,"scale":55},"points":[],"refs":[],"grid":true,"axes":true,"ticks":true}',
      );
      w.refs = [{ a: 1, b: -1, c: 2 }];
      w.points = [{ x: 1, y: 2, label: "测试点" }];
      w.viewport = { cx: 3, cy: 4, scale: 35 };
      localStorage.setItem("function-lab-workspace-v1", JSON.stringify(w));
      localStorage.setItem(
        "function-lab-calculus-v2",
        JSON.stringify({
          mode: "taylor",
          aText: "3",
          bText: "+∞",
          centerText: "pi/2",
          degree: 5,
          order: 1,
          breakText: "0",
          constantText: "0",
          x: 1,
          definite: true,
          queries: "0,1",
          tolerance: "0.001",
        }),
      );
    });
    await p.goto(url);
    await p.getByRole("button", { name: "设置", exact: true }).click();
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("button", { name: "导出项目", exact: true }).click(),
    ]);
    const file = path.resolve(".runtime/project-roundtrip-test.json");
    await download.saveAs(file);
    const first = JSON.parse(await fs.readFile(file, "utf8"));
    assert.equal(first.version, 2);
    assert.equal(first.refs.length, 1);
    assert.equal(first.calculus.centerText, "pi/2");
    assert.equal(first.calculus.degree, 5);
    const q = await b.newPage({
      viewport: { width: 390, height: 844 },
      acceptDownloads: true,
    });
    await q.goto(url);
    await q.getByRole("button", { name: "设置", exact: true }).click();
    await q.locator('input[type=file][accept=".json"]').setInputFiles(file);
    await q.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("function-lab-workspace-v1") || "{}")
          .refs?.length === 1,
    );
    await q.getByRole("button", { name: "设置", exact: true }).click();
    const [secondDownload] = await Promise.all([
      q.waitForEvent("download"),
      q.getByRole("button", { name: "导出项目", exact: true }).click(),
    ]);
    const file2 = path.resolve(".runtime/project-roundtrip-test-2.json");
    await secondDownload.saveAs(file2);
    const second = JSON.parse(await fs.readFile(file2, "utf8"));
    for (const key of [
      "functions",
      "points",
      "viewport",
      "refs",
      "grid",
      "axes",
      "ticks",
      "selected",
      "calculus",
    ])
      assert.deepEqual(second[key], first[key], key);
    await q.getByRole("button", { name: "关闭", exact: true }).click();
    await q
      .locator(".point-strip summary")
      .filter({ hasText: "测试点" })
      .click();
    await q.getByLabel("标记横坐标").fill("π/2");
    await q.getByLabel("标记名称").fill("新名称");
    await q.getByRole("button", { name: "保存标记", exact: true }).click();
    assert.match(await q.locator(".point-strip summary").innerText(), /新名称/);
    await q.getByRole("button", { name: "撤销", exact: true }).click();
    assert.match(await q.locator(".point-strip summary").innerText(), /测试点/);
    await q.getByRole("button", { name: "重做", exact: true }).click();
    assert.match(await q.locator(".point-strip summary").innerText(), /新名称/);
    await q.getByText("数值表与函数比较").click();
    await q.getByLabel("数值表横坐标").fill("0, π/2");
    assert.equal(await q.locator(".value-table tbody tr").count(), 2);
    await q.locator(".value-table tbody button").last().click();
    assert.ok(await q.getByLabel("观察横坐标 x₀").isVisible());
    await q.getByRole("button", { name: "设置", exact: true }).click();
    await q.getByText("本机实验", { exact: true }).click();
    await q.getByLabel("实验名称", { exact: true }).fill("恢复用例");
    await q.getByRole("button", { name: "另存当前实验", exact: true }).click();
    await q.getByRole("button", { name: "恢复到工作区", exact: true }).click();
    await q.getByText("已恢复 恢复用例。", { exact: true }).waitFor();
    const shared = await b.newContext();
    const firstTab = await shared.newPage();
    const secondTab = await shared.newPage();
    await firstTab.goto(url);
    await firstTab.waitForFunction(
      () => !!localStorage.getItem("function-lab-workspace-v1"),
    );
    await secondTab.goto(url);
    const firstInput = firstTab.getByLabel("输入表达式");
    await firstInput.fill("x+7");
    await firstInput.press("Enter");
    await secondTab.getByText(/另一标签页更新了工作区/).waitFor();
    const secondInput = secondTab.getByLabel("输入表达式");
    await secondInput.fill("x+8");
    await secondInput.press("Enter");
    const saved = await firstTab.evaluate(
      () =>
        JSON.parse(localStorage.getItem("function-lab-v1")).at(-1)
          .currentExpression,
    );
    assert.match(saved, /7/);
    await shared.close();

    const damaged = await b.newPage();
    await damaged.addInitScript(() =>
      localStorage.setItem("function-lab-v1", "{broken"),
    );
    await damaged.goto(url);
    await damaged.getByText(/本机缓存有损坏/).waitFor();
    assert.equal(
      await damaged.evaluate(() => localStorage.getItem("function-lab-v1")),
      "{broken",
    );
    await damaged.close();
    console.log("project export/import/export and touch value table passed");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
