const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.LAB_URL || "http://127.0.0.1:5173/";

(async () => {
  const browser = await chromium.launch(
    process.env.LAB_CHROMIUM ? {} : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    });
    await page.goto(url);
    await page.locator(".graph-canvas").waitFor();
    const plot = page.locator(".graph-canvas");
    const rectangle = await plot.boundingBox();
    await page.getByRole("button", { name: "框选", exact: true }).click();
    await page.mouse.move(
      rectangle.x + rectangle.width * 0.25,
      rectangle.y + rectangle.height * 0.25,
    );
    await page.mouse.down();
    await page.mouse.move(
      rectangle.x + rectangle.width * 0.75,
      rectangle.y + rectangle.height * 0.75,
      { steps: 8 },
    );
    await page.mouse.up();
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("function-lab-workspace-v1") || "{}")
          .viewport?.scale > 100,
    );
    await page
      .getByRole("button", { name: "返回上一视图", exact: true })
      .click();
    await page.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("function-lab-workspace-v1") || "{}")
          .viewport?.scale === 55,
    );
    await page.getByText("函数性质", { exact: true }).click();
    await page.getByText("x=0 处取全局最小值 0", { exact: true }).waitFor();
    await page.getByText("函数性质", { exact: true }).click();
    await page.getByRole("button", { name: "设置", exact: true }).click();
    const ratio = page.getByLabel("坐标轴比例", { exact: true });
    assert.equal(await ratio.isVisible(), false);
    await page.getByText("高级设置与实验", { exact: true }).click();
    await ratio.selectOption("2");
    assert.equal(await plot.getAttribute("data-vertical-factor"), "2");
    await ratio.selectOption("1");
    await page
      .getByRole("button", { name: "参数方程与极坐标", exact: true })
      .click();
    const plane = page.getByRole("region", { name: "参数方程与极坐标" });
    await plane.getByText(/坐标 \(0.57079633, 1\)/).waitFor();
    await plane.getByLabel("曲线类型").selectOption("polar");
    await plane.getByText(/r=1，θ=1.5707963/).waitFor();
    await plane.getByRole("button", { name: "关闭曲线研究" }).click();
    const quickSymbol = page.getByRole("button", {
      name: "插入 a/b",
      exact: true,
    });
    assert.equal(await quickSymbol.isVisible(), false);
    await page.getByText("常用符号", { exact: true }).click();
    assert.equal(await quickSymbol.isVisible(), true);
    await page.getByText("常用符号", { exact: true }).click();
    const bar = page.locator(".function-action-bar");
    assert.deepEqual(await bar.getByRole("button").allTextContents(), [
      "平移",
      "分析",
      "更多",
      "极限",
    ]);
    await bar.getByRole("button", { name: "极限", exact: true }).click();
    const quickLimit = page.getByRole("region", {
      name: "极限研究",
      exact: true,
    });
    assert.equal(await quickLimit.locator("canvas").count(), 3);
    await quickLimit.getByRole("button", { name: "返回函数图" }).click();
    const input = page.getByLabel("输入表达式");
    await input.fill("ln(x)=a*x");
    await input.press("Enter");
    const study = page.getByRole("region", { name: "对数方程参数研究" });
    for (const [a, count] of [
      ["-1", 1],
      ["0", 1],
      ["0.1", 2],
      ["1/e", 1],
      ["1", 0],
    ]) {
      await study.getByLabel("方程参数 a").fill(a);
      await study
        .getByText(new RegExp("完整定义域内有 " + count + " 个解"))
        .waitFor();
    }
    await study.getByRole("button", { name: "关闭方程研究" }).click();
    await input.evaluate(
      (el, latex) => {
        const data = new window.DataTransfer();
        data.setData("text", latex);
        el.dispatchEvent(
          new window.ClipboardEvent("paste", {
            clipboardData: data,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      String.raw`\lim_{x\to0^-}\frac{\sin x}{x}`,
    );
    await page
      .getByRole("button", { name: "打开极限研究", exact: true })
      .click();
    await page.getByText("原题要求左极限。").waitFor();
    assert.match(
      await page
        .getByText("左侧趋近", { exact: true })
        .locator("xpath=following-sibling::dd[1]")
        .innerText(),
      /≈ 1/,
    );
    await input.fill("x");
    await input.press("Enter");
    await page.getByRole("tab", { name: "积分", exact: true }).first().click();
    await page.getByLabel("积分下限 a").fill("-1");
    const upper = page.getByLabel("积分上限 b");
    if (!(await upper.isVisible()))
      await page.getByRole("button", { name: "变上限", exact: true }).click();
    await upper.fill("1");
    await page.getByRole("button", { name: "分析", exact: true }).click();
    const results = page.locator(".integral-results dd");
    assert.deepEqual((await results.allTextContents()).slice(0, 2), ["0", "1"]);
    await page.getByRole("tab", { name: "导数", exact: true }).first().click();
    await page.getByRole("button", { name: "收起研究分析" }).click();
    await page.getByLabel("更多视图工具").click();
    await page.getByRole("button", { name: "上下对齐函数与导数图" }).click();
    assert.equal(await page.locator(".study-plot canvas").count(), 2);
    console.log(
      "log equation cases and signed integral / geometric area passed",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
