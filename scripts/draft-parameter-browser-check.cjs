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
    const input = page.getByLabel("输入表达式");
    await input.fill("a*x");
    await input.press("Enter");
    const slider = page.getByLabel("调节参数 a");
    await slider.waitFor();
    const box = await slider.boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.6, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.85, y, { steps: 12 });
    await page.mouse.up();
    assert.notEqual(
      Number(await page.getByLabel("参数 a 数值").inputValue()),
      1,
    );
    await page.getByRole("button", { name: "撤销", exact: true }).click();
    assert.equal(Number(await page.getByLabel("参数 a 数值").inputValue()), 1);
    await input.fill("x^2");
    await page.waitForTimeout(350);
    await input.fill("x^2+");
    await page.getByText("草稿待完成 · 保留上一条有效预览").waitFor();
    await input.fill("1/(sqrt((x-1)^2+1))");
    await page
      .getByRole("button", { name: "选择排版中的指数", exact: true })
      .click();
    const selected = await input.evaluate((el) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    );
    assert.equal(selected, "2");
    console.log(
      "draft retention and single-step parameter gesture undo passed",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
