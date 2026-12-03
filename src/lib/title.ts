/** Камера, телефон не экран жазу бағдарламасы өзі қойған сөздер сабақ атауына жарамайды. */
const MACHINE =
  /^(?:(?:whatsapp|telegram|vid|img|dsc|mov|mvi|gh|gx|pxl|dji|rec|obs|zoom|gmt|video|видео|запись|экрана|screen|bandicam|recording|new|new recording|document|документ|файл|untitled|безымянный|экспорт|export|final|at)(?=[\s\d.()-]|$)[\s\d.()-]*|\d[\s\d.()-]*)+/iu;

const letters = (s: string) => s.replace(/[^\p{L}]/gu, "").length;

/** «Ежелгі_Египет (1).mp4» → «Ежелгі Египет». Мағынасыз атау болса — null. */
export function titleFromFile(fileName: string): string | null {
  const name = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/_+/g, " ")
    .replace(/\s*\(\d+\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return letters(name.replace(MACHINE, "")) >= 3 ? name.slice(0, 120) : null;
}
