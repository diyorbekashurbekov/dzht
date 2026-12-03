import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

export const ADMIN = "samandarashirbekov@gmail.com";
export const FIX = ".local/fixtures";
export const SHOTS = ".local/shots";
const STATE = ".local/e2e-state.json";

export interface State {
  topicId: string;
  videoId: string;
  blockId: string;
  testMaterialId: string;
  testId: string;
  mockId: string;
  draftVideoId: string;
  assetId: string;
}
export const saveState = (s: State) => writeFileSync(STATE, JSON.stringify(s));
export const loadState = (): State => JSON.parse(readFileSync(STATE, "utf8")) as State;

/** Шын OAuth қадамдарымен кіреді, тек Google орнында жергілікті сынақ сервері тұр. */
export async function signIn(page: Page, email: string) {
  await page.goto("/kiru");
  await page.getByRole("link", { name: "Google арқылы кіру" }).click();
  await page.waitForURL(/localhost:4100/);
  await page.locator("input[name=email]").fill(email);
  await page.getByRole("button", { name: "Кіру" }).click();
  await page.waitForURL(/localhost:3100/);
}

export async function adminPage(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ baseURL: "http://localhost:3100", viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  await signIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin$/);
  return { ctx, page };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Су белгісінің қабат ішіндегі орындары. */
export async function marks(page: Page, kind: "video" | "document"): Promise<Box[]> {
  const raw = await page.locator(`[data-wm=${kind}] > div`).getAttribute("data-rects");
  return (raw ?? "")
    .split(";")
    .filter(Boolean)
    .map((r) => {
      const [x, y, w, h] = r.split(",").map(Number) as [number, number, number, number];
      return { x, y, w, h };
    });
}
export const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Видео кадрының қабат ішіндегі орны (қара жолақтарсыз). */
export async function frameBox(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const wrap = document.querySelector<HTMLElement>("[data-wm=video]")!;
    const v = document.querySelector("video")!;
    const s = Math.min(wrap.clientWidth / v.videoWidth, wrap.clientHeight / v.videoHeight);
    const w = v.videoWidth * s;
    const h = v.videoHeight * s;
    return { x: (wrap.clientWidth - w) / 2, y: (wrap.clientHeight - h) / 2, w, h };
  });
}

export const videoTime = (page: Page) => page.evaluate(() => document.querySelector("video")!.currentTime);

export async function settled(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
}
