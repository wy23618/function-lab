const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const url = process.env.LAB_URL || "http://127.0.0.1:5173/";
const screenshotFormula = String.raw`y=\frac{\lim_{x\to 0}\left[(ax+b)\cdot e^{\frac{1}{x}}\right]}{x}`;
const explicitFormula = String.raw`y=\lim_{t\to+\infty}\frac{2t+1}{t}`;
function paste(input, source) {
  return input.evaluate((element, text) => {
    const data = new window.DataTransfer();
    data.setData("text", text);
    element.dispatchEvent(
      new window.ClipboardEvent("paste", {
        clipboardData: data,
        cancelable: true,
        bubbles: true,
      }),
    );
  }, source);
}

(async () => {
  const browser = await chromium.launch(
    process.env.LAB_CHROMIUM ? {} : { channel: "chrome" },
  );
  try {
    const desktop = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    });
    await desktop.goto(url);
    const input = desktop.getByLabel("输入表达式");
    await paste(input, explicitFormula);
    await desktop
      .getByRole("button", { name: "打开极限研究", exact: true })
      .click();
    const study = desktop.getByRole("region", {
      name: "极限研究",
      exact: true,
    });
    assert.equal(await study.locator("canvas").count(), 3);
    assert.equal(await study.getByLabel("极限目标值").inputValue(), "+∞");
    await study.getByRole("button", { name: "再看远十倍" }).click();
    assert.match(
      await study.getByText(/取样范围 \[/).innerText(),
      /\[10, 100\]/,
    );
    assert.ok(Number(await study.getByLabel("比值当前值").innerText()) > 2);
    await study.getByRole("button", { name: "−∞", exact: true }).click();
    assert.match(
      await study.getByText(/取样范围 \[/).innerText(),
      /\[-10, -1\]/,
    );
    const slider = study.getByLabel("同步观察三幅图");
    await slider.fill("50");
    assert.ok(Number(await study.getByLabel("分母当前值").innerText()) < 0);

    const numerator = study.getByRole("region", { name: "分子图像" });
    const denominator = study.getByRole("region", { name: "分母图像" });
    const ratio = study.getByRole("region", { name: "比值图像" });
    const numeratorCanvas = numerator.locator("canvas");
    const beforeZoom = await numeratorCanvas.screenshot();
    const denominatorBeforeZoom = await denominator
      .locator("canvas")
      .screenshot();
    await numerator.getByRole("button", { name: "放大分子图" }).click();
    assert.notDeepEqual(await numeratorCanvas.screenshot(), beforeZoom);
    assert.deepEqual(
      await denominator.locator("canvas").screenshot(),
      denominatorBeforeZoom,
    );
    assert.equal(await slider.inputValue(), "50");
    await numerator.getByRole("button", { name: "缩小分子图" }).click();
    await numerator.getByRole("button", { name: "重置分子图" }).click();
    assert.deepEqual(await numeratorCanvas.screenshot(), beforeZoom);

    const ratioCanvas = ratio.locator("canvas");
    const ratioBeforeZoom = await ratioCanvas.screenshot();
    await ratioCanvas.dispatchEvent("wheel", { deltaY: -300 });
    assert.notDeepEqual(await ratioCanvas.screenshot(), ratioBeforeZoom);
    assert.ok(
      await ratio.getByRole("button", { name: "重置比值图" }).isEnabled(),
    );
    assert.ok(
      await numerator.getByRole("button", { name: "重置分子图" }).isDisabled(),
    );
    await study.getByRole("button", { name: "再看远十倍" }).click();
    assert.ok(
      await ratio.getByRole("button", { name: "重置比值图" }).isDisabled(),
    );
    await desktop.close();

    const tablet = await browser.newPage({
      viewport: { width: 1024, height: 600 },
      isMobile: true,
      hasTouch: true,
    });
    let recognizedFormula = screenshotFormula;
    await tablet.route("**/api/ocr/formula", (route) =>
      route.fulfill({ json: { latex: recognizedFormula } }),
    );
    await tablet.goto(url);
    const tabletInput = tablet.getByLabel("输入表达式");
    for (const expression of ["source(x)=x+1", "limitstudy1(x)=x+2"]) {
      await tabletInput.fill(expression);
      await tabletInput.press("Enter");
    }
    await tablet.getByRole("button", { name: "拍照识别", exact: true }).click();
    const dialog = tablet.getByRole("dialog", { name: "拍照识别" });
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z2SgAAAAASUVORK5CYII=",
      "base64",
    );
    await dialog
      .getByLabel("选择图片")
      .setInputFiles({ name: "limit.png", mimeType: "image/png", buffer: png });
    await dialog.getByRole("button", { name: "识别选区", exact: true }).click();
    await dialog
      .getByRole("button", { name: "打开极限研究", exact: true })
      .click();
    const mobileStudy = tablet.getByRole("region", {
      name: "极限研究",
      exact: true,
    });
    assert.equal(await mobileStudy.locator("canvas").count(), 0);
    await mobileStudy.getByRole("button", { name: "按整个分式求极限" }).click();
    assert.equal(await mobileStudy.locator("canvas").count(), 3);
    assert.equal(await mobileStudy.getByLabel("极限目标值").inputValue(), "0");
    await mobileStudy.getByLabel("极限趋近方向").selectOption("right");
    await mobileStudy.getByRole("button", { name: "再靠近一点" }).click();
    assert.match(
      await mobileStudy.getByText(/取样范围 \[/).innerText(),
      /\[0, 0.1\]/,
    );
    const before = await mobileStudy.getByLabel("分子当前值").innerText();
    await mobileStudy.getByLabel("极限参数 a").fill("2");
    assert.notEqual(
      await mobileStudy.getByLabel("分子当前值").innerText(),
      before,
    );
    assert.ok(
      await tablet.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );

    const mobileDenominator = mobileStudy.getByRole("region", {
      name: "分母图像",
    });
    const touchCanvas = mobileDenominator.locator("canvas");
    const box = await touchCanvas.boundingBox();
    const client = await tablet.context().newCDPSession(tablet);
    const touches = (distance) =>
      [-1, 1].map((direction, id) => ({
        x: box.x + box.width / 2 + direction * distance,
        y: box.y + box.height / 2,
        id,
      }));
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: touches(25),
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: touches(60),
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    const reset = mobileDenominator.getByRole("button", { name: "重置分母图" });
    await tablet.waitForFunction(
      () => !document.querySelector('[aria-label="重置分母图"]').disabled,
    );
    assert.ok(
      await mobileStudy
        .getByRole("button", { name: "重置分子图" })
        .isDisabled(),
    );
    assert.ok(
      await mobileStudy
        .getByRole("button", { name: "重置比值图" })
        .isDisabled(),
    );
    await reset.tap();
    assert.ok(await reset.isDisabled());

    recognizedFormula = String.raw`\lim_{x\to0}\left(1+\frac{1}{x}\right)^x`;
    for (let i = 0; i < 2; i++) {
      await mobileStudy.getByRole("button", { name: "返回函数图" }).click();
      await tablet
        .getByRole("button", { name: "拍照识别", exact: true })
        .click();
      await dialog.getByLabel("选择图片").setInputFiles({
        name: "limit.png",
        mimeType: "image/png",
        buffer: png,
      });
      await dialog
        .getByRole("button", { name: "识别选区", exact: true })
        .click();
      await dialog
        .getByRole("button", { name: "打开极限研究", exact: true })
        .click();
      assert.equal(
        await mobileStudy.getByLabel("极限目标值").inputValue(),
        "0",
      );
      assert.match(
        await mobileStudy
          .getByText("右侧趋近", { exact: true })
          .locator("+ dd")
          .innerText(),
        /≈ 1/,
      );
    }
    await tablet.close();
    console.log(
      "limit workbench passed: correct and misplaced limit scopes, linked graphs, zero, ±infinity, parameters, landscape OCR mock",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
