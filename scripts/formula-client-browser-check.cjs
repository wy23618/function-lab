const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const url = process.env.LAB_URL || "http://127.0.0.1:5173/";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z2SgAAAAASUVORK5CYII=",
  "base64",
);

async function workflow(browser, mobile) {
  const page = await browser.newPage(
    mobile
      ? {
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        }
      : { viewport: { width: 1440, height: 1000 } },
  );
  const errors = [];
  page.setDefaultTimeout(6500);
  page.setDefaultNavigationTimeout(30000);
  page.on("pageerror", (error) => errors.push(error.message));
  let recognized = "";
  let requests = 0;
  let release;
  let blocked;
  await page.route("**/api/ocr/formula", async (route) => {
    requests++;
    if (blocked) await blocked;
    await route.fulfill({ json: { latex: recognized } });
  });
  await page.goto(url);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const main = page.getByLabel("输入表达式");
  const dialog = page.getByRole("dialog", { name: "拍照识别" });
  const photos = dialog.getByLabel("选择图片");
  const graph = dialog.getByLabel("核对并编辑表达式");
  const latex = dialog.getByLabel("公式原文（LaTeX）");
  const latest = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("function-lab-v1")).at(-1),
    );
  const saved = (id) =>
    page.evaluate(
      (id) =>
        JSON.parse(localStorage.getItem("function-lab-v1")).find(
          (fn) => fn.id === id,
        ),
      id,
    );
  const viewport = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("function-lab-workspace-v1")).viewport,
    );
  const upload = () =>
    photos.setInputFiles({
      name: "sample.png",
      mimeType: "image/png",
      buffer: png,
    });
  const openPhoto = () => button("拍照识别").click();
  const recognize = async (formula) => {
    recognized = formula;
    await openPhoto();
    await upload();
    await button("识别选区").click();
    await page.waitForFunction(
      (text) =>
        document.querySelector(".photo-formula textarea")?.value === text,
      formula,
    );
  };
  const hand = async (value) => {
    await main.fill(value);
    await main.press("Enter");
    await page.waitForFunction(
      () => document.querySelector("#function-input")?.value === "",
    );
    return latest();
  };
  const observation = page.getByLabel("观察横坐标 x₀");
  const read = async (x, label = "该点函数值") => {
    if (!(await observation.isVisible())) await button("观察函数点").click();
    await observation.fill(String(x));
    return page
      .locator(".point-observation dt")
      .filter({ hasText: label })
      .locator("xpath=following-sibling::dd[1]")
      .innerText();
  };
  const photoAdd = async (formula) => {
    await recognize(formula);
    await dialog
      .getByLabel("即将绘制的函数")
      .waitFor()
      .catch(async (failure) => {
        throw new Error(`${formula}: ${await dialog.innerText()}`, {
          cause: failure,
        });
      });
    await button("添加到图像").click();
    return latest();
  };

  try {
    const pole = await hand("(x^2-1)/(x-1)");
    assert.equal(await read(1), "无定义");
    assert.match(await read(1, "左侧趋近"), /≈ 2/);
    const importedPole = await photoAdd(String.raw`\frac{x^2-1}{x-1}`);
    assert.equal(await read(1), "无定义");
    assert.equal(importedPole.domain.min, pole.domain.min);
    assert.equal(await read(2), "3");
    const priorScale = (await viewport()).scale;
    await button("放大").click();
    await page.waitForFunction((scale) => JSON.parse(localStorage.getItem("function-lab-workspace-v1")).viewport.scale !== scale, priorScale);
    let before = await viewport();
    await button(`编辑 ${importedPole.name}`).click();
    await page
      .locator(".input-form .formula-slots")
      .getByRole("button", { name: "分母 x - 1" })
      .click();
    assert.match(
      await main.evaluate((input) =>
        input.value.slice(input.selectionStart, input.selectionEnd),
      ),
      /x\s*-\s*1/,
    );
    await main.press("Backspace");
    assert.ok(
      await page
        .getByRole("alert")
        .filter({ hasText: "缺少表达式" })
        .isVisible(),
    );
    await main.press("x");
    await button("保存函数").click();
    assert.equal((await saved(importedPole.id)).id, importedPole.id);
    assert.notEqual(await read(1), "无定义");
    assert.deepEqual(await viewport(), before);

    const exponent = String.raw`\left|x\right|^{\frac{1}{(1-x)(x-2)}}`;
    await hand("|x|^[1/((1-x)(x-2))]");
    assert.equal(await read(1), "无定义");
    assert.equal(await read(2), "无定义");
    await recognize(exponent);
    const calls = requests;
    await dialog.getByRole("button", { name: /^分母/ }).click();
    const selected = await graph.evaluate((input) =>
      input.value.slice(input.selectionStart, input.selectionEnd),
    );
    assert.match(selected, /1\s*-\s*x.*x\s*-\s*2/);
    await graph.press("End");
    await graph.fill((await graph.inputValue()).replace(/x\s*-\s*2/, "x - 3"));
    await button("添加到图像").click();
    assert.equal(requests, calls);
    assert.notEqual(await read(2), "无定义");
    assert.equal(await read(3), "无定义");
    if (mobile) {
      const canvas = await page
        .locator(".graph-stage canvas")
        .first()
        .boundingBox();
      assert.ok(canvas.height > 120);
      await button("收起编辑").click();
      await page.getByRole("button", { name: /展开编辑/ }).click();
      assert.deepEqual(errors, []);
      return;
    }

    for (const sample of [
      {
        native: "sin^2(x)",
        image: String.raw`\sin^2 x`,
        x: 2,
        value: Math.sin(2) ** 2,
      },
      {
        native: "sin(x^2)",
        image: String.raw`\sin(x^2)`,
        x: 2,
        value: Math.sin(4),
      },
      { native: "1/(2x)", image: String.raw`\frac{1}{2x}`, x: 2, value: 0.25 },
      { native: "x/2", image: String.raw`\frac{x}{2}`, x: 2, value: 1 },
    ]) {
      await hand(sample.native);
      assert.ok(Math.abs(Number(await read(sample.x)) - sample.value) < 1e-6);
      await photoAdd(sample.image);
      assert.ok(Math.abs(Number(await read(sample.x)) - sample.value) < 1e-6);
    }

    const named = await photoAdd(
      String.raw`z(x)=a\sin(2x+\pi/3),\quad x\in[0,2]`,
    );
    assert.equal(named.domain.min, 0);
    assert.equal(named.domain.max, 2);
    const parameter = page.getByLabel("参数 a 数值");
    await parameter.fill("3");
    await parameter.press("Enter");
    before = await viewport();
    await button("编辑 z(x)").click();
    await recognize(String.raw`z(x)=a\sin(3x+\pi/3)`);
    await button("替换当前函数").click();
    const edited = await saved(named.id);
    assert.equal(edited.parameters.a, 3);
    assert.equal(edited.color, named.color);
    assert.deepEqual(edited.domain, named.domain);
    assert.deepEqual(await viewport(), before);
    await photoAdd(String.raw`j(x)=z(x+1)`);
    assert.ok(Number.isFinite(Number(await read(0))));
    assert.equal(await read(3), "无定义");

    await main.fill("sin(");
    await recognize(String.raw`\frac{1}{2x`);
    assert.ok(await dialog.getByText(/请检查括号、花括号/).isVisible());
    const invalidCalls = requests;
    await latex.fill(String.raw`\frac{1}{2x}`);
    await dialog.getByLabel("即将绘制的函数").waitFor();
    assert.equal(requests, invalidCalls);
    await button("关闭").click();
    assert.equal(await main.inputValue(), "sin(");
    blocked = new Promise((resolve) => {
      release = resolve;
    });
    await openPhoto();
    await upload();
    await button("识别选区").click();
    await latex.fill(String.raw`\sqrt{x}`);
    release();
    await button("识别选区").waitFor();
    assert.equal(await latex.inputValue(), String.raw`\sqrt{x}`);
    blocked = undefined;
    await button("关闭").click();

    await main.fill("");
    await main.evaluate(
      (input, text) => {
        const clipboardData = new window.DataTransfer();
        clipboardData.setData("text/plain", text);
        input.dispatchEvent(
          new window.ClipboardEvent("paste", {
            clipboardData,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      String.raw`\frac{x}{2}`,
    );
    await page.waitForFunction(() =>
      /x.*\/.*2/.test(document.querySelector("#function-input")?.value || ""),
    );
    assert.match(await main.inputValue(), /x.*\/.*2/);
    await main.press("Enter");
    assert.equal(await read(2), "1");

    await button("分段").click();
    await page.getByLabel("第 1 段表达式").fill("x^2*sin(1/x)");
    await page.getByLabel("第 1 段成立条件").fill("x!=0");
    await page.getByLabel("第 2 段表达式").fill("0");
    await page.getByLabel("第 2 段成立条件").fill("x>=0");
    await button("使用这个分段函数").click();
    assert.ok(
      await page
        .getByRole("alert")
        .filter({ hasText: "第 1 行与第 2 行" })
        .isVisible(),
    );
    await page.getByLabel("第 2 段成立条件").fill("x=0");
    await button("使用这个分段函数").click();
    await button("添加函数").click();
    assert.equal(await read(0), "0");
    assert.ok(
      Math.abs(Number((await read(0, "双侧差商")).replace("≈", ""))) < 1e-5,
    );
    await photoAdd(
      String.raw`\begin{cases}x^2\sin(1/x)&x\ne0\\0&x=0\end{cases}`,
    );
    assert.equal(await read(0), "0");
    await hand("abs(x)");
    assert.equal(await read(0, "双侧差商"), "未确认可导");
    await recognize(String.raw`\int_0^1 \sin(x)\,dx`);
    await button("打开积分研究").click();
    assert.equal(await page.getByLabel("积分下限 a").inputValue(), "0");
    assert.equal(await page.getByLabel("积分上限 b").inputValue(), "1");
  } finally {
    await page.close();
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  try {
    await workflow(browser, false);
    await workflow(browser, true);
    console.log(
      "formula client checks passed: desktop and 390×844 touch emulation",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
