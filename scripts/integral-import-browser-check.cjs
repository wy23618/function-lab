const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const url = process.env.LAB_URL || "http://127.0.0.1:5173/";
const formulas = [
  String.raw`\int_3^{+\infty}\frac{dx}{(x-1)^4\sqrt{(x-1)^2-1^2}}`,
  String.raw`\int_3^{+\infty}\frac{1}{(x-1)^4\sqrt{(x-1)^2-1^2}}\,dx`,
];
const nested = String.raw`\int_{-\infty}^{+\infty}\frac{\ln\sin x}{\sin^2 x}\,dx`;
(async () => {
  const browser = await chromium.launch(
    process.env.LAB_CHROMIUM
      ? { headless: true }
      : { channel: "chrome", headless: true },
  );
  try {
    for (const device of [
      { viewport: { width: 1366, height: 768 } },
      { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
      {
        viewport: { width: 1024, height: 600 },
        isMobile: true,
        hasTouch: true,
      },
    ]) {
      const page = await browser.newPage(device);
      await page.goto(url);
      const values = await page.evaluate(async (formulas) => {
        const { importFormula } = await import("/src/utils/formulaImport.ts");
        const { prepareFunction } =
          await import("/src/services/functionContext.ts");
        const { evaluateFunction } =
          await import("/src/services/functionSampler.ts");
        const { integrate } = await import("/src/services/calculusEngine.ts");
        return formulas.map((s) => {
          const v = importFormula(s);
          const f = prepareFunction(v.integral.expression);
          const result = integrate((x) => evaluateFunction(f, x), 3, Infinity);
          return {
            integral: v.integral,
            at3: evaluateFunction(f, 3),
            result: result.value,
            status: result.status,
          };
        });
      }, formulas);
      for (const v of values) {
        assert.equal(v.integral.upper, "+∞");
        assert.ok(Math.abs(v.at3 - 1 / (16 * Math.sqrt(3))) < 1e-12);
        assert.ok(Math.abs(v.result - (2 / 3 - (3 * Math.sqrt(3)) / 8)) < 1e-8);
        assert.equal(v.status, "stable");
      }
      const extra = await page.evaluate(async () => {
        const { importFormula } = await import("/src/utils/formulaImport.ts");
        return [
          String.raw`\int_{-\infty}^{0} e^t\,\mathrm{d}t`,
          String.raw`\int_0^2 \frac{t\,dt}{1+t^2}`,
          String.raw`\int_0^1 x`,
          String.raw`\int_0^1\int_0^1 x\,dx\,dt`,
        ].map((s) => {
          const { integral, reason } = importFormula(s);
          return { integral, reason };
        });
      });
      assert.equal(extra[0].integral.lower, "-∞");
      assert.match(extra[0].integral.expression, /source\(t\)/);
      assert.match(extra[1].integral.expression, /source\(t\)/);
      assert.match(extra[2].reason, /微分/);
      assert.match(extra[3].reason, /多重积分/);
      const nestedCases = await page.evaluate(async (formula) => {
        const { importFormula } = await import("/src/utils/formulaImport.ts");
        const { prepareFunction } = await import("/src/services/functionContext.ts");
        const { evaluateFunction } = await import("/src/services/functionSampler.ts");
        const { integrate } = await import("/src/services/calculusEngine.ts");
        const imported = importFormula(formula);
        const fn = prepareFunction(imported.integral.expression);
        const f = (x) => evaluateFunction(fn, x);
        return {
          bounds: [imported.integral.lower, imported.integral.upper],
          value: f(Math.PI / 6),
          status: integrate(f, -Infinity, Infinity).status,
          powered: importFormula(String.raw`\ln\,\sin^2 x`).graph,
          ambiguous: importFormula(String.raw`\ln\sin 2x`).reason,
          inverse: importFormula(String.raw`\ln\sin^{-1}x`).reason,
        };
      }, nested);
      assert.deepEqual(nestedCases.bounds, ["-∞", "+∞"]);
      assert.ok(Math.abs(nestedCases.value - 4 * Math.log(0.5)) < 1e-12);
      assert.equal(nestedCases.status, "unresolved");
      assert.equal(nestedCases.powered, "ln((sin(x))^(2))");
      assert.match(nestedCases.ambiguous, /加括号/);
      assert.match(nestedCases.inverse, /反函数还是倒数/);
      for (const formula of formulas) {
        const input = page.getByLabel("输入表达式");
        await input.evaluate((el, s) => {
          const d = new window.DataTransfer();
          d.setData("text", s);
          el.dispatchEvent(
            new window.ClipboardEvent("paste", {
              clipboardData: d,
              bubbles: true,
              cancelable: true,
            }),
          );
        }, formula);
        await page
          .getByRole("button", { name: "打开积分研究", exact: true })
          .click();
        assert.equal(await page.getByLabel("积分下限 a").inputValue(), "3");
        assert.equal(await page.getByLabel("积分上限 b").inputValue(), "+∞");
        await page
          .getByRole("tab", { name: "画图", exact: true })
          .first()
          .click();
      }
      await page.close();
      for (const formula of [...formulas, nested]) {
        const photo = await browser.newPage(device);
        await photo.route("**/api/ocr/formula", (route) =>
          route.fulfill({ json: { latex: formula } }),
        );
        await photo.goto(url);
        await photo
          .getByRole("button", { name: "拍照识别", exact: true })
          .click();
        const dialog = photo.getByRole("dialog", { name: "拍照识别" });
        await dialog
          .getByLabel("选择图片")
          .setInputFiles({
            name: "sample.png",
            mimeType: "image/png",
            buffer: Buffer.from(
              "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z2SgAAAAASUVORK5CYII=",
              "base64",
            ),
          });
        await photo
          .getByRole("button", { name: "识别选区", exact: true })
          .click();
        await dialog.getByLabel("积分校对结果").waitFor();
        if (formula !== nested)
          await dialog.getByLabel("校对积分下限").fill("2+1");
        await dialog
          .getByRole("button", { name: "打开积分研究", exact: true })
          .click();
        assert.equal(
          await photo.getByLabel("积分下限 a").inputValue(),
          formula === nested ? "-∞" : "2+1",
        );
        assert.equal(await photo.getByLabel("积分上限 b").inputValue(), "+∞");
        await photo.close();
      }
    }
    console.log(
      "integral import: desktop, phone and short tablet paste and fixed OCR; equivalent formulas evaluated",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
