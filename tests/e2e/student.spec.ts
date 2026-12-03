import { expect, test, type Browser, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { adminPage, FIX, frameBox, hit, loadState, marks, settled, SHOTS, signIn, videoTime, type Box, type State } from "./helpers";

let st: State;
let media: Server | null = null;
test.beforeAll(({}, info) => {
  st = loadState();
  if (info.project.name !== "iphone") return;
  // Windows-тағы WebKit видеоны Windows Media Player арқылы жүктейді, ол cookie жібермейді.
  // Сондықтан тек осы жобада видео файлын бөлек береміз. Шын Safari cookie жібереді.
  const file = readFileSync(`${FIX}/lesson.mp4`);
  media = createServer((req, res) => {
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    const a = m ? Number(m[1]) : 0;
    const b = m?.[2] ? Number(m[2]) : file.length - 1;
    res.writeHead(m ? 206 : 200, {
      "content-type": "video/mp4",
      "accept-ranges": "bytes",
      "content-length": b - a + 1,
      ...(m ? { "content-range": `bytes ${a}-${b}/${file.length}` } : {}),
    });
    res.end(file.subarray(a, b + 1));
  }).listen(4555);
});
test.afterAll(() => media?.close());
test.beforeEach(async ({ page }, info) => {
  if (info.project.name !== "iphone") return;
  await page.addInitScript(() => {
    const set = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name: string, value: string) {
      if (this instanceof HTMLVideoElement && name === "src" && value.includes("/api/media/video/")) value = "http://localhost:4555/lesson.mp4";
      return set.call(this, name, value);
    };
  });
});
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });

/** Мұғалім оқушыны Gmail-і бойынша қолмен ашады (кейде нүктемен, бас әріппен жазады). */
async function unlock(browser: Browser, typed: string) {
  const { ctx, page } = await adminPage(browser);
  await page.goto("/admin/oqushylar");
  await page.getByLabel("Оқушының Gmail мекенжайы").fill(typed);
  await page.getByRole("button", { name: "Курсты ашу" }).click();
  await expect(page.getByText(/Курс ашылды/)).toBeVisible();
  await ctx.close();
}
async function lock(browser: Browser, email: string) {
  const { ctx, page } = await adminPage(browser);
  await page.goto("/admin/oqushylar");
  await page.getByRole("button", { name: /Курс ашық/ }).click();
  await page.locator(".student-row", { hasText: email }).getByRole("button", { name: "Жабу" }).click();
  await page.getByRole("button", { name: "Рұқсатты жабу" }).click();
  await expect(page.getByText(/Рұқсат жабылды/)).toBeVisible();
  await ctx.close();
}

const protectedPages = () => [
  `/sabaq/${st.videoId}`,
  `/sabaq/${st.videoId}?t=20`,
  `/blok/${st.blockId}`,
  `/blok/${st.blockId}?bet=2`,
  `/test/${st.testMaterialId}`,
  `/synaq/${st.mockId}`,
];

/** Қорғалған әр сұраныс осы статуспен жабылуы керек. */
async function expectApiClosed(page: Page, status: number) {
  const same = { origin: "http://localhost:3100" };
  const uuid = crypto.randomUUID();
  const calls = [
    page.request.get(`/api/media/video/${st.videoId}`, { headers: { range: "bytes=0-100", "sec-fetch-dest": "video" } }),
    page.request.get(`/api/media/asset/${st.assetId}`),
    page.request.post("/api/progress/video", { headers: same, data: { materialId: st.videoId, position: 5 } }),
    page.request.post("/api/progress/block", { headers: same, data: { materialId: st.blockId, page: 1 } }),
    page.request.post(`/api/attempts/${uuid}/check`, { headers: same, data: { questionId: uuid, response: { selected: [] } } }),
    page.request.put(`/api/attempts/${uuid}/responses`, { headers: same, data: { questionId: uuid, response: { selected: [] }, seq: 1 } }),
    page.request.post(`/api/attempts/${uuid}/submit`, { headers: same, data: {} }),
  ];
  for (const c of calls) {
    const res = await c;
    expect(res.status(), res.url()).toBe(status);
    expect(res.headers()["content-type"] ?? "").not.toContain("video");
  }
  const admin = [
    await page.request.post("/api/admin/uploads", { headers: same, data: {} }),
    await page.request.put(`/api/admin/tests/${st.testId}`, { headers: same, data: {} }),
    await page.request.post(`/api/admin/uploads/${uuid}/complete`, { headers: same, data: {} }),
  ];
  for (const res of admin) expect([401, 403], res.url()).toContain(res.status());
}

/** Белгі кадрда, камера мен субтитрдің үстіне шықпайды. */
async function checkVideoMark(page: Page): Promise<Box> {
  await expect.poll(async () => (await marks(page, "video")).length).toBe(1);
  const [m] = await marks(page, "video");
  const f = await frameBox(page);
  const camera: Box = { x: f.x + f.w * 0.72, y: f.y, w: f.w * 0.28, h: f.h * 0.36 };
  const subtitles: Box = { x: f.x, y: f.y + f.h * 0.76, w: f.w, h: f.h * 0.24 };
  const info = JSON.stringify({ m, f });
  expect(hit(m!, camera), `камераны жапты ${info}`).toBe(false);
  expect(hit(m!, subtitles), `субтитрді жапты ${info}`).toBe(false);
  expect(m!.x >= f.x - 1 && m!.y >= f.y - 1 && m!.x + m!.w <= f.x + f.w + 1, `кадрдан шықты ${info}`).toBe(true);
  return m!;
}

/** Видео дәл сол жерде тұр. Windows-тағы WebKit орнына тек ойнату басталғанда секіреді. */
async function expectAt(page: Page, t: number) {
  if (test.info().project.name === "iphone") {
    await page.getByRole("button", { name: "Ойнату" }).click();
    await expect.poll(() => videoTime(page)).toBeGreaterThan(t - 0.8);
    expect(await videoTime(page)).toBeLessThan(t + 6);
    await page.evaluate(() => document.querySelector("video")!.pause());
  } else await expect.poll(async () => Math.abs((await videoTime(page)) - t)).toBeLessThan(1);
}

/** Белгі `moves` рет жылжығанша қарап тұрады: әр жаңа орны да бос, көрінетін болуы керек. */
async function watchMark(page: Page, moves: number) {
  const first = await checkVideoMark(page);
  let last = `${Math.round(first.x)},${Math.round(first.y)}`;
  let moved = 0;
  for (const end = Date.now() + moves * 12_000; moved < moves && Date.now() < end; ) {
    await page.waitForTimeout(400);
    const m = await checkVideoMark(page);
    const spot = `${Math.round(m.x)},${Math.round(m.y)}`;
    if (spot !== last) moved++;
    last = spot;
  }
  expect(moved).toBe(moves);
}

test("негізгі жол: кіру → жабық курс → ашу → видео → блок → тест → нәтиже", async ({ page, browser }, info) => {
  test.setTimeout(300_000);
  const tag = info.project.name;
  const email = `oqushy${tag}@gmail.com`;
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    // WebKit бет ауысқанда үзілген алдын ала жүктеуді де қате деп жазады.
    // Бет ауысып жатқанда экран бұрылса, браузер тек қозғалысты тоқтатады, бет дұрыс ашылады.
    if (!/due to access control checks|^Transition was (aborted|skipped)/.test(e.message)) errors.push(e.message);
  });

  await test.step("кірмеген адам", async () => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/kiru/);
    await settled(page);
    await shot(page, "01-kiru");
    for (const path of [...protectedPages(), "/admin", `/admin/test/${st.testId}`]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/kiru/);
    }
    await expectApiClosed(page, 401);
  });

  await test.step("рұқсаты жоқ оқушы тек тақырыптар тізімін көреді", async () => {
    await signIn(page, email);
    await expect(page.getByRole("heading", { name: "Курс сізге әлі ашылмаған" })).toBeVisible();
    await expect(page.locator(".locked-head__mail")).toHaveText(email);
    await expect(page.getByRole("link", { name: /Ежелгі Египет өркениеті/ })).toBeVisible();
    await settled(page);
    await shot(page, "02-jabyq");
    await page.getByRole("link", { name: /Ежелгі Египет өркениеті/ }).click();
    await expect(page.getByText("Перғауындар билігі")).toBeVisible();
    await expect(page.locator("a[href^='/sabaq'], a[href^='/blok'], a[href^='/test']")).toHaveCount(0);
    await shot(page, "03-jabyq-taqyryp");
    await page.goto("/nusqalar");
    await expect(page.locator("a[href^='/synaq']")).toHaveCount(0);

    // Біреу жіберген сілтеме де ашылмайды
    for (const path of protectedPages()) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/jabyq/);
      const html = await page.content();
      expect(html).not.toContain("Шампольон");
      expect(html).not.toContain("Розетта");
      expect(html).not.toContain("/api/media/");
    }
    for (const path of ["/admin", "/admin/oqushylar", `/admin/test/${st.testId}`]) {
      await page.goto(path);
      await expect(page, path).toHaveURL("http://localhost:3100/");
    }
    await expectApiClosed(page, 403);
  });

  await test.step("мұғалім Gmail бойынша ашады", async () => {
    // Gmail-де нүкте мен бас әріп мәнсіз: мұғалім басқаша жазса да сол оқушы ашылады
    await unlock(browser, `Oqushy.${tag}@Gmail.com`);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Перғауындар билігі" })).toBeVisible();
    await settled(page);
    await shot(page, "04-ashyq");
    // Safari алдымен екі байт сұрап көреді, сосын нақты аралық сұрайды
    const probe = await page.request.get(`/api/media/video/${st.videoId}`, { headers: { range: "bytes=0-1" } });
    expect(probe.status()).toBe(206);
    expect(probe.headers()["content-range"]).toMatch(/^bytes 0-1\/\d+$/);
    expect((await probe.body()).length).toBe(2);
    const part = await page.request.get(`/api/media/video/${st.videoId}`, { headers: { range: "bytes=1000-6000999" } });
    expect((await part.body()).length).toBe(6_000_000);
    expect(part.headers()["cache-control"]).toContain("no-store");

    await page.getByRole("link", { name: "Сабақты бастау" }).click();
    await expect(page).toHaveURL(new RegExp(`/sabaq/${st.videoId}`));
  });

  await test.step("видео және су белгісі", async () => {
    await expect(page.getByTestId("player-time")).toHaveText("0:00 / 1:00");
    await page.getByRole("button", { name: "Ойнату" }).click();
    await expect.poll(() => videoTime(page), { timeout: 20_000 }).toBeGreaterThan(1.5);
    await shot(page, "05-video");
    await watchMark(page, 2);

    const slider = page.getByRole("slider", { name: "Видео уақыты" });
    await page.locator(".player").hover({ position: { x: 30, y: 60 } });
    const box = (await slider.boundingBox())!;
    await slider.click({ position: { x: box.width * 0.5, y: box.height / 2 } });
    await expect.poll(() => videoTime(page)).toBeGreaterThan(28);
    const pause = page.getByRole("button", { name: "Тоқтату" });
    await page.locator(".player").hover({ position: { x: 32, y: 64 } });
    await pause.click();
    await expect(page.getByRole("button", { name: "Ойнату" })).toBeVisible();
  });

  let stopped = 0;
  await test.step("толық экран", async () => {
    stopped = await videoTime(page);
    await page.getByRole("button", { name: "Толық экран", exact: true }).click();
    await page.waitForTimeout(900);
    if (tag.startsWith("iphone")) {
      await expect(page.locator(".player")).toHaveAttribute("data-full", "true");
      await expect(page.locator(".player")).toHaveAttribute("data-turned", "true");
      const r = (await page.locator(".player").boundingBox())!;
      const vp = page.viewportSize()!;
      expect(Math.abs(r.width - vp.width)).toBeLessThan(3);
      expect(Math.abs(r.height - vp.height)).toBeLessThan(3);
    } else {
      expect(await page.evaluate(() => document.fullscreenElement?.querySelector("[data-wm=video]") !== null)).toBe(true);
    }
    await shot(page, "06-toly-ekran");
    await watchMark(page, 1);
    await page.getByRole("button", { name: "Толық экраннан шығу" }).click();
    await expect(page.locator(".player")).toHaveAttribute("data-full", "false");
    await page.waitForTimeout(500);
  });

  let label = `0:${String(Math.floor(stopped)).padStart(2, "0")}`;

  await test.step("блок: оқу, ұлғайту, видеоға оралу", async () => {
    await page.getByRole("link", { name: "Блокты оқу" }).first().click();
    await expect(page.locator(".doc table")).toBeVisible();
    await expect(page.getByText("Әә Ғғ Ққ Ңң Өө Ұұ Үү Һһ Іі")).toBeVisible();
    await expect(page.locator(".doc td[colspan='3']")).toBeVisible();
    await expect.poll(() => page.locator(".doc img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
    await settled(page);
    await shot(page, "07-blok");

    const inView = async () => {
      const ms = await marks(page, "document");
      expect(ms.length).toBe(3);
      const layer = (await page.locator("[data-wm=document]").boundingBox())!;
      for (const m of ms) {
        expect(m.x >= -1 && m.y >= -1 && m.x + m.w <= layer.width + 1 && m.y + m.h <= layer.height + 1, JSON.stringify({ m, layer })).toBe(true);
      }
    };
    await inView();
    const before = await page.locator(".doc p").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Ұлғайту" }).click();
    await expect(page.getByLabel("Қазіргі көлем")).toHaveText("200%");
    const after = await page.locator(".doc p").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(after / before).toBeGreaterThan(1.9);
    await page.waitForTimeout(800);
    await inView();
    await shot(page, "08-blok-200");
    // Бет өзі көлденең сырғымайды, тек оқу аймағының іші жылжиды
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.getByRole("link", { name: "Келесі бет" }).click();
    await expect(page.getByText("2 / 2")).toBeVisible();
    await page.getByRole("link", { name: `Видеоға оралу · ${label}` }).click();
    await expect(page).toHaveURL(new RegExp(`/sabaq/${st.videoId}`));
    await expect(page.getByTestId("player-time")).toHaveText(`${label} / 1:00`);
    await expectAt(page, stopped);
    await page.waitForTimeout(800);
    label = (await page.getByTestId("player-time").innerText()).split(" / ")[0]!;
  });

  await test.step("қайта келгенде сабақ атауы мен тоқтаған уақыты көрінеді", async () => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: `Сабақты жалғастыру · ${label}` })).toBeVisible();
    await settled(page);
    await shot(page, "09-jalgastyru");
    // Басқа құрылғы: уақыт серверден келеді
    const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
    const other = await ctx.newPage();
    await signIn(other, email);
    await expect(other.getByRole("heading", { name: "Перғауындар билігі" })).toBeVisible();
    await expect(other.getByRole("link", { name: `Сабақты жалғастыру · ${label}` })).toBeVisible();
    await ctx.close();
  });

  await test.step("тақырып тесті: әр жауаптан кейін талдау", async () => {
    await page.goto(`/blok/${st.blockId}?bet=2`);
    await page.getByRole("link", { name: "Тестті бастау" }).click();
    await page.getByRole("button", { name: "Бастау" }).click();
    await expect(page.getByText("Розетта тасын кім оқыды?")).toBeVisible();
    // Кілт пен түсіндірме жауап бергенге дейін бетте жоқ
    const html = await page.content();
    expect(html).not.toContain("үш жазуды салыстырды");
    expect(html).not.toContain("Зиккурат — Месопотамия");
    expect(html).not.toMatch(/\\?"correct\\?":\s*\[/);
    await settled(page);
    await shot(page, "10-test");

    const check = page.getByRole("button", { name: "Тексеру" });
    await expect(check).toBeDisabled();
    await page.getByRole("radio", { name: /Г\. Картер/ }).click();
    await check.click();
    await expect(page.getByText("Қате", { exact: true })).toBeVisible();
    await expect(page.getByText("Шампольон Розетта тасындағы үш жазуды салыстырды.")).toBeVisible();
    await settled(page);
    await shot(page, "11-test-qate");

    // Дәл сол түсіндірмеге бару, оралғанда тест орнында
    await page.getByRole("link", { name: "Түсіндірмесін көру · 0:20" }).click();
    await expect(page.getByTestId("player-time")).toHaveText("0:20 / 1:00");
    await expectAt(page, 20);
    await page.getByRole("link", { name: "Тестке оралу" }).first().click();
    await expect(page.getByText("Ежелгі Египетке қатысты")).toBeVisible();

    for (const n of ["Перғауын", "Пирамида"]) await page.getByRole("checkbox", { name: new RegExp(n) }).click();
    await page.getByRole("checkbox", { name: /Зиккурат/ }).click();
    await check.click();
    await expect(page.getByText(/Жартылай дұрыс|^Қате$/)).toBeVisible();
    await page.getByRole("button", { name: "Келесі сұрақ" }).click();

    await page.getByRole("button", { name: /Вавилон/ }).click();
    await page.getByRole("button", { name: /Қытай/ }).click();
    await settled(page);
    await shot(page, "12-sajkestendiru");
    await check.click();
    await expect(page.getByText("Дұрыс", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Келесі сұрақ" }).click();

    await expect(page.getByText("Спарта мемлекетінде әскери тәрбиеге")).toBeVisible();
    await page.getByRole("radio", { name: /Спарта/ }).click();
    await check.click();
    await settled(page);
    await shot(page, "13-matin");
    await page.getByRole("button", { name: "Келесі сұрақ" }).click();
    await expect(page.getByText("Спарта мемлекетінде әскери тәрбиеге")).toBeVisible();
    await page.getByRole("radio", { name: /Әскери тәрбие/ }).click();
    await check.click();
    await page.getByRole("button", { name: "Келесі сұрақ" }).click();
    await page.getByRole("radio", { name: /Бірінші/ }).click();
    await check.click();
    await page.getByRole("button", { name: "Келесі сұрақ" }).click();
    await page.getByRole("radio", { name: /Хеопс/ }).click();
    await check.click();
    await page.getByRole("button", { name: "Нәтижені көру" }).click();
    await expect(page.getByRole("heading", { name: "Жауаптарды талдау" })).toBeVisible();
    await settled(page);
    await page.screenshot({ path: `${SHOTS}/${tag}-14-natije.png`, fullPage: true });
    await expect(page.getByRole("link", { name: "Түсіндірмесін көру · 0:20" })).toBeVisible();
  });

  await test.step("рұқсат жабылса, сол сәтте бәрі жабылады", async () => {
    await page.goto(`/sabaq/${st.videoId}`);
    await expect(page.getByTestId("player-time")).toBeVisible();
    await lock(browser, email);
    await expectApiClosed(page, 403);
    await page.goto(`/blok/${st.blockId}`);
    await expect(page).toHaveURL(/\/jabyq/);
    // Қайта ашқанда прогресс орнында
    await unlock(browser, email);
    await page.goto("/");
    await expect(page.getByRole("link", { name: `Сабақты жалғастыру · ${label}` })).toBeVisible();
  });

  expect(errors).toEqual([]);
});

test("ДЖТ нұсқасы: өзі сақталады, тексеріп тапсырады, нәтиже кейін ашылады", async ({ page, browser, context }, info) => {
  const email = `nusqa${info.project.name}@gmail.com`;
  await unlock(browser, email);
  await signIn(page, email);
  await page.getByRole("link", { name: "ДЖТ нұсқалары" }).click();
  await settled(page);
  await shot(page, "20-nusqalar");
  await page.getByRole("link", { name: /1-нұсқа/ }).click();
  await page.getByRole("button", { name: "Бастау" }).click();
  const state = page.locator(".save-state");

  await page.getByRole("radio", { name: /Шампольон/ }).click();
  await expect(state).toHaveText("Сақталды");
  await page.reload();
  await expect(page.getByRole("radio", { name: /Шампольон/ })).toHaveAttribute("aria-checked", "true");

  // Интернет үзілсе, жауап құрылғыда қалып, кейін өзі жіберіледі
  await context.setOffline(true);
  await page.getByRole("button", { name: "Келесі сұрақ" }).click();
  for (const n of ["Перғауын", "Пирамида", "Иероглиф"]) await page.getByRole("checkbox", { name: new RegExp(n) }).click();
  await expect(state).toHaveText("Интернет жоқ, жауап құрылғыда тұр");
  await context.setOffline(false);
  await expect(state).toHaveText("Сақталды", { timeout: 20_000 });

  // Тапсырмайынша кілт те, нәтиже де берілмейді
  const html = await page.content();
  expect(html).not.toMatch(/\\?"correct\\?":\s*\[/);
  expect(html).not.toContain("Зиккурат — Месопотамия");
  const url = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.includes("/api/attempts/")) ?? "");
  const attempt = /attempts\/([0-9a-f-]{36})/.exec(url)?.[1];
  expect(attempt).toBeTruthy();
  const origin = { origin: "http://localhost:3100" };
  const q = await page.request.post(`/api/attempts/${attempt}/check`, {
    headers: origin,
    data: { questionId: crypto.randomUUID(), response: { selected: [] } },
  });
  expect(q.ok()).toBe(false);

  // Бөгде оқушы бұл жұмысқа кіре алмайды
  const ctx = await browser.newContext({ baseURL: "http://localhost:3100" });
  const other = await ctx.newPage();
  const otherMail = `bogde${info.project.name}@gmail.com`;
  await unlock(browser, otherMail);
  await signIn(other, otherMail);
  expect((await other.request.post(`/api/attempts/${attempt}/submit`, { headers: origin, data: {} })).status()).toBe(404);
  // Жарияланбаған сабақ рұқсаты бар оқушыға да ашылмайды
  expect((await other.request.get(`/api/media/video/${st.draftVideoId}`, { headers: { "sec-fetch-dest": "video" } })).status()).toBe(404);
  // Бөгде сайттан жіберілген сұраныс қабылданбайды
  expect((await other.request.post("/api/progress/video", { headers: { origin: "https://evil.example" }, data: { materialId: st.videoId, position: 1 } })).status()).toBe(403);
  await ctx.close();

  await page.getByRole("button", { name: "Барлық сұрақ" }).click();
  await expect(page.getByText("4 сұрақ жауапсыз қалды")).toBeVisible();
  await settled(page);
  await shot(page, "21-teksery");
  await page.getByRole("button", { name: "4-сұрақ, жауапсыз" }).click();
  await page.getByRole("radio", { name: /Афина/ }).click();
  await expect(state).toHaveText("Сақталды");
  await page.getByRole("button", { name: "Барлық сұрақ" }).click();
  await page.getByRole("button", { name: "Жұмысты тапсыру" }).click();
  await settled(page);
  await shot(page, "22-tapsyru");
  await page.getByRole("button", { name: "Тапсыру", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Жауаптарды талдау" })).toBeVisible();
  await settled(page);
  await shot(page, "23-nusqa-natije");
  await expect(page.locator(".score")).toContainText("3");

  // Тапсырған соң өзгерту мүмкін емес
  const late = await page.request.put(`/api/attempts/${attempt}/responses`, {
    headers: origin,
    data: { questionId: crypto.randomUUID(), response: { selected: [] }, seq: Date.now() },
  });
  expect(late.ok()).toBe(false);
});

test("су белгісін жойса, видео тоқтайды", async ({ page, browser }, info) => {
  const email = `belgi${info.project.name}@gmail.com`;
  await unlock(browser, email);
  await signIn(page, email);
  await page.goto(`/sabaq/${st.videoId}`);
  await page.getByRole("button", { name: "Ойнату" }).click();
  await expect.poll(() => videoTime(page), { timeout: 20_000 }).toBeGreaterThan(0.5);
  await page.evaluate(() => (document.querySelector<HTMLElement>("[data-wm=video]")!.style.display = "none"));
  await expect(page.getByText("Бетке бөгде өзгеріс енгізілді")).toBeVisible();
  expect(await page.evaluate(() => document.querySelector("video")!.paused)).toBe(true);
  // Бетті экранда ашпай, видеоның өз мекенжайын ашса, сабақ бетіне қайтарады
  await page.goto(`/api/media/video/${st.videoId}`);
  await expect(page).toHaveURL(new RegExp(`/sabaq/${st.videoId}`));
});
