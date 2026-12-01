const { URL } = require("node:url");
const { chromium } = require("playwright");
const { writeFile } = require("node:fs/promises");
const url = process.env.LAB_URL || "http://127.0.0.1:5173/";

(async () => {
  const browser = await chromium.launch(
    process.env.LAB_CHROMIUM ? {} : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 1024, height: 680 },
      hasTouch: true,
    });
    const measuredUrl = new URL(url);
    measuredUrl.searchParams.set("measureDraw", "1");
    await page.goto(measuredUrl.toString());
    const samples = await page.evaluate(async () => {
      const { prepareFunction } =
        await import("/src/services/functionContext.ts");
      const { sampleFunction } =
        await import("/src/services/functionSampler.ts");
      const { derivativeChain } =
        await import("/src/services/calculusEngine.ts");
      const f = prepareFunction("f(x)=sin(x)+x^2");
      const g = prepareFunction("g(x)=f(f(x))", 1, [f]);
      const h = prepareFunction("h(x)=g(f(g(x)))", 2, [f, g]);
      const cases = {
        "one curve": [f],
        "twenty curves": Array.from({ length: 20 }, (_, i) =>
          prepareFunction(`sin(x)+${i}*x`, i),
        ),
        "nested composition": [h],
        "eighth derivative": [
          derivativeChain(prepareFunction("exp(x)*sin(x)"), 8).at(-1),
        ],
        "rapid oscillation": [prepareFunction("sin(1/x)")],
        "narrow peak": [prepareFunction("exp(-10000*(x-0.234)^2)")],
      };
      return Object.fromEntries(
        Object.entries(cases).map(([name, curves]) => {
          const measurements = Array.from({ length: 6 }, (_, i) => {
            const start = performance.now();
            for (const curve of curves)
              sampleFunction(curve, -8 + i * 0.05, 8, 1600);
            return performance.now() - start;
          }).sort((a, b) => a - b);
          return [
            name,
            {
              medianMs: +measurements[3].toFixed(2),
              maxMs: +measurements[5].toFixed(2),
            },
          ];
        }),
      );
    });
    const field = page.getByLabel("输入表达式");
    const start = Date.now();
    await field.fill("a*sin(x)");
    await page.getByLabel("公式排版预览").waitFor();
    const inputMs = Date.now() - start;
    await field.press("Enter");
    const slider = page.getByLabel("调节参数 a");
    const box = await slider.boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    const dragStart = Date.now();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 20 });
    await page.mouse.up();
    const draw = await page.evaluate(() =>
      performance
        .getEntriesByName("function-lab-canvas-draw")
        .map((entry) => entry.duration)
        .sort((a, b) => a - b),
    );
    const result = {
      samples,
      drawMedianMs: draw.length
        ? +draw[Math.floor(draw.length / 2)].toFixed(2)
        : null,
      drawSamples: draw.length,
      inputWallMs: inputMs,
      dragWallMs: Date.now() - dragStart,
      viewport: "1024x680 desktop Chrome touch emulation",
    };
    await writeFile(
      ".runtime/study-performance.json",
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
