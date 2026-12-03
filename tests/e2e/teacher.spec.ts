import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { E2E_DB } from "../../playwright.config";
import { ADMIN, adminPage, FIX, saveState, settled, SHOTS, signIn } from "./helpers";

const idFrom = (page: Page) => page.url().split("/").pop()!.split("?")[0]!;
const saved = (page: Page) => expect(page.getByTestId("save-state")).toHaveText("Сақталды", { timeout: 20_000 });

test.describe.configure({ mode: "serial" });

let page: Page;
const st = { topicId: "", videoId: "", blockId: "", testMaterialId: "", testId: "", mockId: "", draftVideoId: "", assetId: "" };

test.beforeAll(async ({ browser }) => {
  page = (await adminPage(browser)).page;
});
test.afterAll(() => saveState(st));

test("бөгде аккаунт админге кіре алмайды", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
  const p = await ctx.newPage();
  await signIn(p, "bogde.adam@gmail.com");
  await p.goto("/admin");
  await expect(p).toHaveURL("http://localhost:3100/");
  const res = await p.request.post("/api/admin/uploads", { data: { purpose: "video", targetId: crypto.randomUUID(), fileName: "a.mp4", size: 5 } });
  expect(res.status()).toBe(403);
  await ctx.close();
});

test("email расталмаған аккаунт кіре алмайды", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
  const p = await ctx.newPage();
  await p.goto("/api/auth/google");
  await p.locator("input[name=email]").fill(ADMIN);
  await p.locator("input[name=unverified]").check();
  await p.getByRole("button", { name: "Кіру" }).click();
  await expect(p.getByText("Google бұл мекенжайды растамаған")).toBeVisible();
  await p.goto("/admin");
  await expect(p).toHaveURL(/\/kiru/);
  await ctx.close();
});

test("тақырып және видео сабақ", async () => {
  await page.getByLabel("Жаңа тақырып атауы").fill("Ежелгі Египет өркениеті");
  await page.getByRole("button", { name: "Тақырып қосу" }).click();
  await expect(page.getByRole("heading", { name: "Ежелгі Египет өркениеті" })).toBeVisible();
  st.topicId = idFrom(page);
  await page.getByLabel("Кезеңі").fill("б.з.б. 3100–30 жылдар");
  await page.getByRole("button", { name: "Сақтау" }).click();
  await expect(page.getByText("Сақталды")).toBeVisible();
  await page.getByRole("switch", { name: "Жасырын" }).click();
  await expect(page.getByRole("switch", { name: "Жарияланған" })).toBeVisible();

  // Файл таңдалған сәтте сабақ өзі құрылады; 8 МБ-тан үлкен файл бөлшектеп жүктеледі
  await page.getByTestId("add-video").setInputFiles(`${FIX}/lesson.mp4`);
  await expect(page.locator(".admin-row .row__meta")).toContainText("Видео, 1 мин", { timeout: 60_000 });
  await expect(page.getByTestId("strip")).toContainText("1 материал дайын");
  await page.locator(".admin-row__main a").click();
  await page.waitForURL(/admin\/material/);
  st.videoId = idFrom(page);
  await expect(page.getByText("Қазіргі видео")).toBeVisible();
  await expect(page.getByText("1 мин")).toBeVisible();
  await page.getByLabel("Сабақ атауы").fill("Перғауындар билігі");
  await page.getByRole("button", { name: "Сақтау" }).click();
  await page.getByRole("button", { name: "Оң жақ үсті" }).click();
  await expect(page.getByRole("button", { name: "Оң жақ үсті" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("switch", { name: "Жасырын" }).click();
  await expect(page.getByRole("switch", { name: "Жарияланған" })).toBeVisible();
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/admin-video.png`, fullPage: true });
});

test("Word блогы", async () => {
  await page.goto(`/admin/taqyryp/${st.topicId}`);
  // Бөтен файл материал құрмайды
  await page.getByTestId("add-block").setInputFiles({ name: "eski.doc", mimeType: "application/msword", buffer: Buffer.from("x") });
  await expect(page.getByText(".docx етіп сақтаңыз")).toBeVisible();
  await expect(page.locator(".admin-row")).toHaveCount(1);

  await page.getByTestId("add-block").setInputFiles(`${FIX}/block.docx`);
  const row = page.locator(".admin-row").nth(1);
  await expect(row.locator(".row__meta")).toContainText(/Блок, \d бет/, { timeout: 30_000 });
  await row.getByRole("link").click();
  await page.waitForURL(/admin\/material/);
  st.blockId = idFrom(page);
  await expect(page.getByText("Қазіргі блок")).toBeVisible();
  await expect(page.locator(".doc table").first()).toBeVisible();
  await expect(page.getByText("Әә Ғғ Ққ Ңң Өө Ұұ Үү Һһ Іі")).toBeVisible();
  const src = await page.locator(".doc img").first().getAttribute("src");
  st.assetId = src!.split("/").pop()!;
  await expect.poll(() => page.locator(".doc img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await page.getByRole("switch", { name: "Жасырын" }).click();
  await expect(page.getByRole("switch", { name: "Жарияланған" })).toBeVisible();
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/admin-block.png` });

  // Ауыстырғанда да .doc сияқты файл қабылданбайды
  await page.getByTestId("file-block").setInputFiles({ name: "eski.doc", mimeType: "application/msword", buffer: Buffer.from("x") });
  await expect(page.getByText(".docx етіп сақтаңыз")).toBeVisible();
});

test("тақырып тесті: Word импорты және бір басып белгілеу", async () => {
  await page.goto(`/admin/taqyryp/${st.topicId}`);
  await page.getByRole("button", { name: "Тест қосу" }).click();
  await page.waitForURL(/admin\/test/);
  st.testId = idFrom(page);

  await page.getByTestId("file-import").setInputFiles(`${FIX}/test.docx`);
  const preview = page.getByTestId("import-preview");
  await expect(preview.getByText("Word-тан 6 сұрақ табылды")).toBeVisible({ timeout: 30_000 });
  // Импорт бірден сақталмайды
  await expect(page.locator(".editor-bar")).toContainText("0 сұрақ");
  await expect(preview.locator(".flag")).toHaveText(["6-сұрақ"]);

  // Алдын ала қарауда жауап жолын басып белгілейміз
  const sixth = preview.getByTestId("question").nth(5);
  await sixth.locator(".opt").nth(1).click();
  await expect(sixth.locator(".opt").nth(1)).toHaveAttribute("data-on", "true");
  await expect(preview.locator(".flag")).toHaveCount(0);
  await preview.getByRole("button", { name: "Тестке қосу" }).click();
  await expect(page.locator(".editor-bar")).toContainText("6 сұрақ");
  await saved(page);

  // Қолмен сұрақ қосу: кілті толық болмаса, дәл сол сұрақты көрсетеді
  await page.getByRole("button", { name: "Сұрақ қосу", exact: true }).click();
  const q = page.getByTestId("question").nth(6);
  await q.getByLabel("7-сұрақтың мәтіні").fill("Египет пирамидаларының ең үлкені қайсысы?");
  await q.getByLabel("A мәтіні").fill("Хеопс пирамидасы");
  await q.getByLabel("A мәтіні").press("Enter");
  await q.getByLabel("B мәтіні").fill("Хефрен пирамидасы");
  await q.getByLabel("C мәтіні").fill("Джосер пирамидасы");
  await q.getByRole("button", { name: "Жолды өшіру: D" }).click();
  await expect(page.getByTestId("flags").locator(".flag")).toHaveText(["7-сұрақ"]);
  await saved(page);

  await page.getByRole("switch").click();
  await expect(page.getByText("Мына сұрақтардың кілті толық емес: 7")).toBeVisible();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  // Бір басып белгілеу, бір басып түзету
  await q.locator(".opt").nth(2).click();
  await expect(q.locator(".opt").nth(2)).toHaveAttribute("data-on", "true");
  await q.locator(".opt").nth(0).click();
  await expect(q.locator(".opt").nth(0)).toHaveAttribute("data-on", "true");
  await expect(q.locator(".opt").nth(2)).toHaveAttribute("data-on", "false");
  await expect(page.getByTestId("flags")).toHaveCount(0);

  // Жауаптың мәтінін өзгерту белгісін бұзбайды
  await q.getByRole("button", { name: "Мәтінін өзгерту: Джосер пирамидасы" }).click();
  await q.getByLabel("C мәтіні").fill("Джосердің сатылы пирамидасы");
  await q.getByLabel("C мәтіні").press("Escape");
  await expect(q.locator(".opt").nth(0)).toHaveAttribute("data-on", "true");
  await expect(q.locator(".opt").nth(2)).toHaveAttribute("data-on", "false");

  // Бірінші сұрақты сабақтың 0:20 тұсына байлаймыз
  const first = page.getByTestId("question").nth(0);
  await first.getByText("Түсіндірме және сабақ сілтемесі").click();
  await first.getByLabel("Түсіндірме", { exact: true }).fill("Шампольон Розетта тасындағы үш жазуды салыстырды.");
  await first.getByLabel("Қай сабақта түсіндірілген").selectOption(st.videoId);
  await first.getByLabel("Видеодағы уақыты").fill("0:20");
  await saved(page);
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/admin-test.png` });

  await page.getByRole("switch").click();
  await expect(page.getByRole("switch", { name: "Жарияланған" })).toBeVisible();

  // Бетті қайта ашқанда бәрі орнында
  await page.reload();
  await expect(page.getByTestId("question")).toHaveCount(7);
  await expect(page.getByTestId("question").nth(6).locator(".opt").nth(0)).toHaveAttribute("data-on", "true");
  await expect(page.getByTestId("question").nth(6)).toContainText("Джосердің сатылы пирамидасы");
  await expect(page.getByTestId("question").nth(0).getByLabel("Видеодағы уақыты")).toHaveValue("0:20");

  const sql = postgres(E2E_DB, { max: 1 });
  const [row] = await sql`select material_id from tests where id = ${st.testId}`;
  st.testMaterialId = row!.material_id as string;
  await sql.end();
});

test("ретін өзгерту және жарияланбаған сабақ", async () => {
  await page.goto("/admin");
  await page.getByLabel("Жаңа тақырып атауы").fill("Ежелгі Рим");
  await page.getByRole("button", { name: "Тақырып қосу" }).click();
  await page.waitForURL(/admin\/taqyryp/);
  await page.getByRole("switch", { name: "Жасырын" }).click();
  await page.getByTestId("add-video").setInputFiles(`${FIX}/short.mp4`);
  await expect(page.locator(".admin-row .row__meta")).toContainText("Видео, 1 мин", { timeout: 60_000 });
  await page.locator(".admin-row__main a").click();
  await page.waitForURL(/admin\/material/);
  st.draftVideoId = idFrom(page);

  await page.goto("/admin");
  const rows = page.locator(".admin-row__main a");
  await expect(rows).toHaveText(["Ежелгі Египет өркениеті", "Ежелгі Рим"]);
  const drag = async (name: string, dy: number) => {
    const box = (await page.getByRole("button", { name }).boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 20 + dy / 2, { steps: 6 });
    await page.mouse.move(box.x + 20, box.y + 20 + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag("Орнын ауыстыру: Ежелгі Рим", -110);
  await expect(rows).toHaveText(["Ежелгі Рим", "Ежелгі Египет өркениеті"]);
  await page.waitForTimeout(800);
  await page.reload();
  await expect(rows).toHaveText(["Ежелгі Рим", "Ежелгі Египет өркениеті"]);
  await drag("Орнын ауыстыру: Ежелгі Рим", 110);
  await expect(rows).toHaveText(["Ежелгі Египет өркениеті", "Ежелгі Рим"]);
  await page.waitForTimeout(800);
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/admin-topics.png` });
});

test("үзілген жүктеу тоқтаған жерінен жалғасады", async () => {
  const PART = 8 * 1024 * 1024;
  const size = PART + 1000;
  const start = async (fileName: string, bytes = size) => {
    const r = await page.request.post("/api/admin/uploads", { data: { purpose: "video", targetId: st.draftVideoId, fileName, size: bytes } });
    expect(r.status()).toBe(200);
    return (await r.json()) as { uploadId: string; partCount: number; done: number[] };
  };
  const put = (id: string, n: number, bytes: number) =>
    page.request.put(`/api/admin/uploads/${id}/parts/${n}`, { data: Buffer.alloc(bytes, n), headers: { "content-type": "application/octet-stream" } });

  const first = await start("sabaq.mp4");
  expect(first).toMatchObject({ partCount: 2, done: [] });
  await put(first.uploadId, 1, PART);
  // Жартылай жеткен бөлік саналмайды
  await put(first.uploadId, 2, 400);
  const again = await start("sabaq.mp4");
  expect(again).toMatchObject({ uploadId: first.uploadId, done: [1] });

  // Видео бетінде жарты жолда қалғаны айтылады
  await page.goto(`/admin/material/${st.draftVideoId}`);
  await expect(page.getByText("тоқтаған жерінен жалғасады")).toBeVisible();

  await put(first.uploadId, 2, 1000);
  expect((await start("sabaq.mp4")).done.sort()).toEqual([1, 2]);
  for (let i = 0; i < 2; i++) {
    // Жауап жолда жоғалса, қайта сұрау қате бермейді
    const done = await page.request.post(`/api/admin/uploads/${first.uploadId}/complete`, { data: { durationSeconds: 30, hevc: true } });
    expect(done.status()).toBe(200);
  }
  await page.reload();
  await expect(page.getByRole("heading", { name: "Жаңа видео дайын" })).toBeVisible();
  await expect(page.getByText("HEVC (H.265)")).toBeVisible();

  // Басқа файл таңдалса, ескі жартысы қоймада жатып қалмайды
  const half = await start("basqa.mp4");
  await start("ushinshi.mp4");
  expect((await page.request.get(`/api/admin/uploads/${half.uploadId}/parts/1`)).status()).toBe(404);
});

test("«Бәрін жариялау» дайын материалды ашады, толық емес тестті ашпайды", async () => {
  await page.goto(`/admin/taqyryp/${st.topicId}`);
  await page.getByRole("switch", { name: "Жарияланған" }).nth(1).click();
  await expect(page.getByTestId("strip")).toContainText("1 материал дайын");
  await page.getByRole("button", { name: "Бәрін жариялау" }).click();
  await expect(page.getByTestId("strip")).toContainText("3 материал");
  await expect(page.getByTestId("strip")).toContainText("оқушыларға ашық");
  await expect(page.getByRole("switch", { name: "Жасырын" })).toHaveCount(0);
});

test("ДЖТ нұсқасы сол редактормен жасалады", async () => {
  await page.goto("/admin/nusqalar");
  await page.getByLabel("Жаңа нұсқа атауы").fill("1-нұсқа");
  await page.getByRole("button", { name: "Нұсқа қосу" }).click();
  await page.waitForURL(/admin\/test/);
  st.mockId = idFrom(page);
  await page.getByTestId("file-import").setInputFiles(`${FIX}/test.docx`);
  const preview = page.getByTestId("import-preview");
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await preview.getByTestId("question").nth(5).locator(".opt").nth(0).click();
  await preview.getByRole("button", { name: "Тестке қосу" }).click();
  await saved(page);

  // Сәйкестендіру: жолды, сосын жұбын басып түзету
  const m = page.getByTestId("question").nth(2);
  await m.locator(".pair-grid > div").nth(0).locator(".opt").nth(0).click();
  await m.locator(".pair-grid > div").nth(1).locator(".opt").nth(2).click();
  await expect(m.locator(".pair-grid > div").nth(0).locator(".opt").nth(0)).toContainText("C. Рим");
  await m.locator(".pair-grid > div").nth(0).locator(".opt").nth(0).click();
  await m.locator(".pair-grid > div").nth(1).locator(".opt").nth(1).click();
  await expect(m.locator(".pair-grid > div").nth(0).locator(".opt").nth(0)).toContainText("B. Вавилон");
  await saved(page);
  await m.scrollIntoViewIfNeeded();
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/admin-matching.png` });

  await page.getByRole("switch").click();
  await expect(page.getByRole("switch", { name: "Жарияланған" })).toBeVisible();
});

test("екі терезеде қатар өзгерту бірін-бірі өшірмейді", async ({ browser }) => {
  const other = await adminPage(browser);
  await other.page.goto(`/admin/test/${st.mockId}`);
  await page.goto(`/admin/test/${st.mockId}`);
  await other.page.getByLabel("Нұсқа атауы").fill("1-нұсқа (басқа терезе)");
  await saved(other.page);
  await page.getByLabel("Нұсқа атауы").fill("1-нұсқа (ескі терезе)");
  await expect(page.getByTestId("save-state")).toHaveText("Тест басқа терезеде өзгертілген");
  await other.page.getByLabel("Нұсқа атауы").fill("1-нұсқа");
  await saved(other.page);
  await other.ctx.close();
});

test("оқушы ретінде көру", async () => {
  page.once("dialog", (d) => void d.accept());
  await page.goto("/admin");
  await page.getByRole("button", { name: "Оқушы ретінде көру" }).click();
  await expect(page.getByText("Оқушы ретінде көріп тұрсыз")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ежелгі Египет өркениеті" })).toBeVisible();
  await settled(page);
  await page.screenshot({ path: `${SHOTS}/preview-open.png` });

  await page.getByRole("button", { name: "Рұқсаты жоқ" }).click();
  await expect(page.getByRole("heading", { name: "Курс сізге әлі ашылмаған" })).toBeVisible();
  // Жабық көріністе сервер де шынымен жабады
  expect((await page.request.get(`/api/media/video/${st.videoId}`)).status()).toBe(403);
  await page.goto(`/sabaq/${st.videoId}`);
  await expect(page).toHaveURL(/\/jabyq/);
  await page.getByRole("button", { name: "Админге оралу" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText("Оқушы ретінде көріп тұрсыз")).toHaveCount(0);
});
