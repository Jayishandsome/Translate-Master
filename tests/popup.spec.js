// 設定視窗：金鑰儲存鍵、只存在這台電腦、自訂模型、譯文語言、說明頁、英文介面
const { test, expect } = require("@playwright/test");
const { openFixture } = require("./helpers");

const stub = (page, fn) => page.evaluate(fn);

test("金鑰按儲存才寫入；換服務商時捨棄沒存的輸入", async ({ context }) => {
  const { page, errors } = await openFixture(context, null, "ext/popup.html", { keys: "none" });
  await page.locator(".sense:has(input[value=ai])").click();
  await page.fill("#api-key", "AIza-new-key");
  await expect(page.locator("#key-save")).toBeEnabled();
  await expect(page.locator("#api-key-help")).toContainText("還沒儲存");
  expect(await stub(page, () => window.__stub.sync.apiKeys.gemini)).toBeUndefined();
  await page.click("#key-save");
  expect(await stub(page, () => window.__stub.sync.apiKeys.gemini)).toBe("AIza-new-key");
  await expect(page.locator("#key-save")).toHaveText("已儲存");
  await page.fill("#api-key", "typed-but-not-saved");
  await page.selectOption("#provider-select", "openai");
  await page.selectOption("#provider-select", "gemini");
  await expect(page.locator("#api-key")).toHaveValue("AIza-new-key");
  expect(errors).toEqual([]);
});

test("金鑰可以改成只存在這台電腦，也能改回來", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html", { provider: "gemini" });
  await page.locator("label.check-line").click();
  await expect.poll(() => stub(page, () => window.__stub.sync.keyStorage)).toBe("local");
  expect(await stub(page, () => window.__stub.local.apiKeys.gemini)).toBe("AIza-test");
  expect(await stub(page, () => window.__stub.sync.apiKeys)).toBeUndefined();
  await expect(page.locator("#api-key-help")).toContainText("只存在這台電腦");
  await page.locator("label.check-line").click();
  await expect.poll(() => stub(page, () => window.__stub.sync.keyStorage)).toBe("sync");
  expect(await stub(page, () => window.__stub.sync.apiKeys.gemini)).toBe("AIza-test");
  expect(await stub(page, () => window.__stub.local.apiKeys)).toBeUndefined();
});

test("進階：自訂模型名稱，預設模型當提示文字", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html", { provider: "gemini" });
  await page.click("#advanced summary");
  await expect(page.locator("#model-input")).toHaveAttribute("placeholder", "gemini-test-lite");
  await page.fill("#model-input", "gemini-9-flash");
  await page.press("#model-input", "Enter");
  await expect.poll(() => stub(page, () => window.__stub.sync.customModels?.gemini)).toBe("gemini-9-flash");
  await page.fill("#model-input", "");
  await page.press("#model-input", "Enter");
  await expect.poll(() => stub(page, () => window.__stub.sync.customModels?.gemini)).toBeUndefined();
});

test("譯文語言多了日文、葡萄牙文等；使用說明打開說明頁", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html");
  const codes = await page.locator("#lang-select option").evaluateAll((os) => os.map((o) => o.value));
  expect(codes).toEqual(expect.arrayContaining(["zh-TW", "zh-CN", "en", "ja", "ko", "pt", "it", "ru", "vi", "th", "id"]));
  await page.selectOption("#lang-select", "ja");
  expect(await stub(page, () => window.__stub.sync.targetLang)).toBe("ja");
  await page.click("#help-link");
  expect(await stub(page, () => window.__stub.tabsCreated[0].url)).toMatch(/welcome\.html$/);
});

test("英文介面", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html", { ui: "en", provider: "gemini" });
  await expect(page.locator("#toggle-label")).toHaveText("Translate on select");
  await expect(page.locator("#api-key")).toHaveAttribute("placeholder", "Paste your Google API key");
  await expect(page.locator("#key-save")).toHaveText("Save");
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
});

test("免費 AI：開放時才出現；選了之後顯示今天剩下的次數", async ({ context }) => {
  const { page: closed } = await openFixture(context, null, "ext/popup.html");
  await expect(closed.locator("#engine-free")).toBeHidden();
  await closed.close();

  const { page, errors } = await openFixture(context, null, "ext/popup.html", { free: "on" });
  await expect(page.locator("#engine-free")).toBeVisible();
  await expect(page.locator("#engine-free-desc")).toContainText("每天 10 次");
  await page.locator("#engine-free").click();
  await expect.poll(() => stub(page, () => window.__stub.sync.apiProvider)).toBe("free");
  await expect(page.locator("#free-info")).toContainText("今天還剩 10 次");
  await expect(page.locator("#free-info")).toContainText("Cloudflare Workers AI");
  await expect(page.locator("#ai-fields")).toBeHidden();
  await expect(page.locator("#builtin-info")).toBeHidden();
  // 背景程式記下的剩餘次數（今天的才算）
  await stub(page, () => { window.__stub.local.freeAI = { day: new Date().toISOString().slice(0, 10), remaining: 3 }; });
  await page.locator(".sense:has(input[value=builtin])").click();
  await page.locator("#engine-free").click();
  await expect(page.locator("#free-info")).toContainText("今天還剩 3 次");
  expect(errors).toEqual([]);
});

test("免費 AI 停止開放時，設定改回本機翻譯", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html", { provider: "free" });
  await expect.poll(() => stub(page, () => window.__stub.sync.apiProvider)).toBe("builtin");
  await expect(page.locator(".sense:has(input[value=builtin]) input")).toBeChecked();
});

test("資料使用說明：選免費 AI 前先說明會送出什麼，按同意才切換；不同意維持本機翻譯", async ({ context }) => {
  const { page, errors } = await openFixture(context, null, "ext/popup.html", { free: "on", consent: "none" });
  const panel = page.locator("#consent");
  await expect(panel).toBeHidden();
  await page.locator("#engine-free").click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("免費 AI 會把文字送到雲端");
  await expect(panel).toContainText("前後各約 200 字");
  await expect(panel).toContainText("IP 位址的雜湊");
  await expect(page.locator("#consent a")).toHaveAttribute("href", /privacy\.html$/);
  // 還沒同意：設定不變
  expect(await stub(page, () => window.__stub.sync.apiProvider)).toBe("builtin");
  await page.click("#consent-decline");
  await expect(panel).toBeHidden();
  await expect(page.locator(".sense:has(input[value=builtin]) input")).toBeChecked();
  expect(await stub(page, () => window.__stub.sync.apiProvider)).toBe("builtin");

  await page.locator("#engine-free").click();
  await page.click("#consent-accept");
  await expect.poll(() => stub(page, () => window.__stub.sync.apiProvider)).toBe("free");
  const saved = await stub(page, () => window.__stub.sync.dataConsent);
  expect(saved.version).toBe(1);
  expect(saved.free).toBeTruthy();
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});

test("資料使用說明：每家 AI 服務商各自要同意一次", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html", { consent: "none" });
  await page.locator(".sense:has(input[value=ai])").click();
  await expect(page.locator("#consent")).toContainText("Google Gemini");
  await page.click("#consent-accept");
  await expect.poll(() => stub(page, () => window.__stub.sync.apiProvider)).toBe("gemini");
  // 換到沒同意過的服務商：先問，取消就留在原本的服務商
  await page.selectOption("#provider-select", "openai");
  await expect(page.locator("#consent")).toContainText("OpenAI");
  await page.click("#consent-decline");
  await expect(page.locator("#provider-select")).toHaveValue("gemini");
  expect(await stub(page, () => window.__stub.sync.apiProvider)).toBe("gemini");
  // 換回同意過的服務商不必再問
  await page.selectOption("#provider-select", "openai");
  await page.click("#consent-accept");
  await expect.poll(() => stub(page, () => window.__stub.sync.apiProvider)).toBe("openai");
  await page.selectOption("#provider-select", "gemini");
  await expect(page.locator("#consent")).toBeHidden();
});

test("從舊版更新上來、已經在用 AI 但沒同意過：打開設定就看到說明", async ({ context }) => {
  const { page } = await openFixture(context, null, "ext/popup.html", { provider: "gemini", consent: "none" });
  await expect(page.locator("#consent")).toBeVisible();
  await expect(page.locator("#consent")).toContainText("Google Gemini");
  await page.click("#consent-decline");
  await expect.poll(() => stub(page, () => window.__stub.sync.apiProvider)).toBe("builtin");
});
