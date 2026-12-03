import { expect, test } from "@playwright/test";
import { adminPage, FIX, loadState, SHOTS, settled, signIn } from "./helpers";

// Алдыңғы тесттегі оқушы: видеоны 0:30-да тоқтатқан, тестті тапсырған.
const STUDENT = "oqushydesktop@gmail.com";

test("материалды ауыстырғанда оқушының прогресі сақталады", async ({ page, browser }) => {
  const st = loadState();
  const admin = (await adminPage(browser)).page;
  await signIn(page, STUDENT);
  const resume = page.getByRole("link", { name: /Сабақты жалғастыру · 0:\d\d/ });
  const before = await resume.innerText();

  // Блок: жаңа файл қолданылғанша оқушы ескісін көреді
  await admin.goto(`/admin/material/${st.blockId}`);
  await admin.getByTestId("file-block").setInputFiles(`${FIX}/block2.docx`);
  await expect(admin.getByRole("heading", { name: "Жаңа блок дайын" })).toBeVisible({ timeout: 30_000 });
  await page.goto(`/blok/${st.blockId}?bet=1`);
  await expect(page.locator(".doc h1, .doc h2").first()).toHaveText("Ежелгі Египет өркениеті");
  await admin.getByRole("button", { name: "Жаңа нұсқаны қолдану" }).click();
  await expect(admin.getByText("Жаңа нұсқа қолданылды")).toBeVisible();
  await page.reload();
  await expect(page.locator(".doc h1, .doc h2").first()).toHaveText("Ежелгі Египет (жаңартылған)");

  // Видео: ауыстырғаннан кейін де тоқтаған уақыты орнында
  await admin.goto(`/admin/material/${st.videoId}`);
  await admin.getByTestId("file-video").setInputFiles(`${FIX}/lesson.mp4`);
  await expect(admin.getByRole("heading", { name: "Жаңа видео дайын" })).toBeVisible({ timeout: 60_000 });
  await settled(admin);
  await admin.screenshot({ path: `${SHOTS}/admin-replace.png`, fullPage: true });
  await admin.getByRole("button", { name: "Жаңа нұсқаны қолдану" }).click();
  await expect(admin.getByText("Жаңа нұсқа қолданылды")).toBeVisible();
  // Камераның орны да бұрынғысынан көшеді
  await expect(admin.getByRole("button", { name: "Оң жақ үсті" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  await expect(resume).toHaveText(before);
  await page.goto(`/taqyryp/${st.topicId}`);
  await expect(page.locator("li", { hasText: "блок" }).first()).toBeVisible();
  await expect(page.getByLabel("Аяқталған")).not.toHaveCount(0);

  // Кілтті түзету: тапсырылған жұмыс қайта бағаланады
  await page.goto(`/test/${st.testMaterialId}`);
  await expect(page.locator(".score b")).toHaveText("5 / 9");
  await admin.goto(`/admin/test/${st.testId}`);
  await admin.getByTestId("question").nth(5).locator(".opt").nth(0).click();
  await expect(admin.getByTestId("save-state")).toHaveText("Сақталды", { timeout: 20_000 });
  await page.reload();
  await expect(page.locator(".score b")).toHaveText("6 / 9");
  await admin.getByTestId("question").nth(5).locator(".opt").nth(1).click();
  await expect(admin.getByTestId("save-state")).toHaveText("Сақталды", { timeout: 20_000 });
  await page.reload();
  await expect(page.locator(".score b")).toHaveText("5 / 9");
});

test("мұғалім беттері телефонда да сыяды", async ({ browser }) => {
  const st = loadState();
  const ctx = await browser.newContext({ baseURL: "http://localhost:3100", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await signIn(page, "samandarashirbekov@gmail.com");
  const list: [string, string][] = [
    ["/admin", "takyryptar"],
    [`/admin/taqyryp/${st.topicId}`, "takyryp"],
    [`/admin/material/${st.videoId}`, "video"],
    [`/admin/test/${st.testId}`, "test"],
    ["/admin/nusqalar", "nusqalar"],
    ["/admin/oqushylar", "oqushylar"],
  ];
  for (const [path, name] of list) {
    await page.goto(path);
    await settled(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/telefon-admin-${name}.png` });
  }
  await ctx.close();
});
