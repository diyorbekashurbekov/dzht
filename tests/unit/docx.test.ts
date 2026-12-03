import { describe, expect, it } from "vitest";
import { questionProblems, testFlags } from "@/lib/assess/complete";
import { convertDocx, paginate } from "@/lib/docx/convert";
import { readDocx } from "@/lib/docx/lines";
import { parseQuestions } from "@/lib/docx/parse-questions";
import type { EditorItem, EditorQuestion } from "@/lib/assess/types";
import { autoNumberedDocx, blockDocx, keyAtEndDocx, tableMatchingDocx, testDocx } from "../fixtures";

const parse = async (file: Buffer) => parseQuestions((await readDocx(file)).blocks).items;
const question = (it: EditorItem | undefined): EditorQuestion => {
  if (it?.kind !== "question") throw new Error("сұрақ күтілді");
  return it.question;
};
const correctTexts = (q: EditorQuestion) => q.options.filter((o) => q.correct.includes(o.id)).map((o) => o.text);
const pairTexts = (q: EditorQuestion) =>
  q.left.map((l) => [l.text, q.right.find((r) => r.id === q.pairs[l.id])?.text]);

describe("Word блогын бетке айналдыру", () => {
  it("қазақ мәтінін, кестені, суретті және бет үзілімін сақтайды", async () => {
    const saved: string[] = [];
    const { pages, warnings } = await convertDocx(await blockDocx(), async (_d, type) => {
      saved.push(type);
      return "11111111-1111-4111-8111-111111111111";
    });
    expect(warnings).toEqual([]);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("Әә Ғғ Ққ Ңң Өө Ұұ Үү Һһ Іі");
    expect(pages[0]).toContain('<p class="center">');
    expect(pages[0]).toContain('<div class="table-wrap"><table>');
    expect(pages[0]).toContain('colspan="3"');
    expect(pages[0]).toContain("<strong>перғауын</strong>");
    expect(pages[0]).toContain("/api/media/asset/11111111-1111-4111-8111-111111111111");
    expect(saved).toEqual(["image/png"]);
    expect(pages[1]).toContain("<h2>Жазу және дін</h2>");
    expect(pages[1]).toContain("<li>Ра — күн құдайы</li>");
  });

  it("тақырыпша мәтінінен бөлінбейді, кесте үзілмейді", () => {
    const para = `<p>${"а".repeat(1300)}</p>`;
    const table = `<table>${"<tr><td>ұяшық мәтіні</td></tr>".repeat(80)}</table>`;
    const pages = paginate(`${para}${para}<h2>Бөлім</h2>${table}${para}`);
    const withTable = pages.filter((p) => p.includes("<table>"));
    expect(withTable).toHaveLength(1);
    expect(withTable[0]).toContain("<h2>Бөлім</h2>");
    expect(withTable[0]!.match(/<tr>/g)).toHaveLength(80);
  });

  it("зиянды кодты өткізбейді", async () => {
    await expect(convertDocx(Buffer.from("docx емес"), async () => "")).rejects.toThrow("docx");
  });
});

describe("Word-тан тест импорттау", () => {
  it("белгілеудің барлық тәсілін таниды", async () => {
    const items = await parse(await testDocx());
    expect(items).toHaveLength(5);

    const q1 = question(items[0]);
    expect(q1.prompt).toBe("Розетта тасын кім оқыды?");
    expect(q1.type).toBe("single");
    expect(correctTexts(q1)).toEqual(["Ж.Ф. Шампольон"]);

    const q2 = question(items[1]);
    expect(q2.type).toBe("multiple");
    expect(correctTexts(q2)).toEqual(["Перғауын", "Пирамида", "Иероглиф"]);
    expect(q2.explanation).toContain("Месопотамия");

    const q3 = question(items[2]);
    expect(q3.type).toBe("matching");
    expect(pairTexts(q3)).toEqual([["Хаммурапи", "Вавилон"], ["Цинь Шихуанди", "Қытай"]]);
    expect(q3.right).toHaveLength(3);

    const ps = items[3];
    if (ps?.kind !== "passage") throw new Error("мәтін күтілді");
    expect(ps.body).toContain("Спарта мемлекетінде");
    expect(ps.questions).toHaveLength(2);
    expect(ps.questions[0]!.options.map((o) => o.text)).toEqual(["Афина", "Спарта", "Коринф", "Фивы"]);
    expect(correctTexts(ps.questions[0]!)).toEqual(["Спарта"]);
    expect(correctTexts(ps.questions[1]!)).toEqual(["Әскери тәрбие"]);

    expect(question(items[4]).prompt).toBe("Кілті жоқ сұрақ");
    expect(testFlags(items)).toEqual([
      { questionId: question(items[4]).id, number: 6, problems: ["Дұрыс жауап белгіленбеген"] },
    ]);
  });

  it("Word-тың автоматты нөмірлеуін түсінеді", async () => {
    const items = await parse(await autoNumberedDocx());
    expect(items).toHaveLength(2);
    expect(question(items[0]).options).toHaveLength(3);
    expect(correctTexts(question(items[0]))).toEqual(["476 ж."]);
    expect(correctTexts(question(items[1]))).toEqual(["Константинополь"]);
  });

  it("файл соңындағы кілтті оқиды", async () => {
    const items = await parse(await keyAtEndDocx());
    expect(items.map((i) => correctTexts(question(i)))).toEqual([["б"], ["в"], ["а", "в"]]);
    expect(question(items[2]).type).toBe("multiple");
  });

  it("сәйкестендіру кестесін оқиды", async () => {
    const q = question((await parse(await tableMatchingDocx()))[0]);
    expect(pairTexts(q)).toEqual([["Ганнибал", "Канны"], ["Наполеон", "Ватерлоо"]]);
    expect(questionProblems(q)).toEqual([]);
  });
});
