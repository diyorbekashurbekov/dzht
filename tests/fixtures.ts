import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from "docx";
import { deflateSync } from "node:zlib";

/** Қарапайым түсті PNG суретін жасайды. */
export function png(w: number, h: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, () => Buffer.from(rgb)))]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const p = (text: string) => new Paragraph({ children: [new TextRun(text)] });
const cell = (text: string, extra: object = {}) => new TableCell({ children: [p(text)], ...extra });

/** Оқу блогы: тақырып, мәтін, кесте (біріктірілген ұяшықпен), сурет, бет үзілімі. */
export async function blockDocx(title = "Ежелгі Египет өркениеті"): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(title)] }),
          p("Ежелгі Египет Ніл өзенінің аңғарында қалыптасты. Өзеннің жыл сайынғы тасуы топырақты құнарландырып, егіншіліктің дамуына жол ашты."),
          new Paragraph({
            children: [
              new TextRun("Негізгі ұғым: "),
              new TextRun({ text: "перғауын", bold: true }),
              new TextRun(" — мемлекеттің билеушісі. Һәм қасиетті саналған."),
            ],
          }),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun("Әә Ғғ Ққ Ңң Өө Ұұ Үү Һһ Іі")] }),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Патшалық кезеңдері")] }),
          new Table({
            rows: [
              new TableRow({ children: [cell("Кезең"), cell("Уақыты"), cell("Ерекшелігі")] }),
              new TableRow({ children: [cell("Ежелгі патшалық"), cell("б.з.б. 2686–2181"), cell("Пирамидалар салынды")] }),
              new TableRow({ children: [cell("Орта патшалық"), cell("б.з.б. 2055–1650"), cell("Фивы күшейді")] }),
              new TableRow({ children: [cell("Барлық кезеңде билік перғауынның қолында болды", { columnSpan: 3 })] }),
            ],
          }),
          new Paragraph({
            children: [
              new ImageRun({ type: "png", data: png(320, 180, [196, 164, 110]), transformation: { width: 320, height: 180 } }),
            ],
          }),
          new Paragraph({ children: [new PageBreak()] }),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Жазу және дін")] }),
          p("Египеттіктер иероглиф жазуын қолданды. Розетта тасын 1822 жылы Жан-Франсуа Шампольон оқып шықты."),
          new Paragraph({ children: [new TextRun("Осирис — о дүниенің құдайы")], bullet: { level: 0 } }),
          new Paragraph({ children: [new TextRun("Ра — күн құдайы")], bullet: { level: 0 } }),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/** Қолмен нөмірленген тест: белгілеудің түрлі тәсілдері, мәтінге қатысты сұрақтар, сәйкестендіру. */
export async function testDocx(): Promise<Buffer> {
  const line = (text: string, run: object = {}) => new Paragraph({ children: [new TextRun({ text, ...run })] });
  const doc = new Document({
    sections: [
      {
        children: [
          line("1. Розетта тасын кім оқыды?"),
          line("A) Г. Картер"),
          line("B) Ж.Ф. Шампольон", { highlight: "green" }),
          line("C) А. Эванс"),
          line("D) Г. Шлиман"),
          line("2. Ежелгі Египетке қатысты бірнеше дұрыс жауапты белгілеңіз"),
          line("A) Перғауын"),
          line("B) Зиккурат"),
          line("C) Пирамида"),
          line("D) Иероглиф"),
          line("Жауабы: A, C, D"),
          line("Түсіндірме: Зиккурат — Месопотамия ғибадатханасы."),
          line("3. Сәйкестендіріңіз:"),
          line("1) Хаммурапи"),
          line("2) Цинь Шихуанди"),
          line("A) Қытай"),
          line("B) Вавилон"),
          line("C) Рим"),
          line("Жауабы: 1-B, 2-A"),
          line("Мәтінді оқып, 4–5 сұрақтарға жауап беріңіз"),
          line("Спарта мемлекетінде әскери тәрбиеге ерекше көңіл бөлінді."),
          line("4. Мәтінде қай мемлекет сипатталған?"),
          line("А) Афина  В) Спарта  С) Коринф  D) Фивы"),
          line("Жауабы: В"),
          line("5. Мәтіндегі басты құндылық қандай?"),
          line("A) Сауда"),
          line("*B) Әскери тәрбие"),
          line("C) Өнер"),
          line("6. Кілті жоқ сұрақ"),
          line("A) Бірінші"),
          line("B) Екінші"),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/** Word-тың автоматты нөмірлеуімен жазылған тест (нөмірлер мәтінде жоқ). */
export async function autoNumberedDocx(): Promise<Buffer> {
  const doc = new Document({
    numbering: {
      config: [
        {
          reference: "t",
          levels: [
            { level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START },
            { level: 1, format: LevelFormat.UPPER_LETTER, text: "%2)", alignment: AlignmentType.START },
          ],
        },
      ],
    },
    sections: [
      {
        children: [
          new Paragraph({ numbering: { reference: "t", level: 0 }, children: [new TextRun("Рим қай жылы құлады?")] }),
          new Paragraph({ numbering: { reference: "t", level: 1 }, children: [new TextRun("395 ж.")] }),
          new Paragraph({ numbering: { reference: "t", level: 1 }, children: [new TextRun({ text: "476 ж.", bold: true })] }),
          new Paragraph({ numbering: { reference: "t", level: 1 }, children: [new TextRun("1453 ж.")] }),
          new Paragraph({ numbering: { reference: "t", level: 0 }, children: [new TextRun("Византияның астанасы")] }),
          new Paragraph({ numbering: { reference: "t", level: 1 }, children: [new TextRun({ text: "Константинополь", color: "00B050" })] }),
          new Paragraph({ numbering: { reference: "t", level: 1 }, children: [new TextRun("Рим")] }),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/** Жауап кілті файл соңында тұрған тест. */
export async function keyAtEndDocx(): Promise<Buffer> {
  const lines = [
    "1. Бірінші сұрақ", "A) а", "B) б", "C) в",
    "2. Екінші сұрақ", "A) а", "B) б", "C) в",
    "3. Үшінші сұрақ", "A) а", "B) б", "C) в",
    "Жауаптар:", "1-B 2-C", "3. A,C",
  ];
  return Packer.toBuffer(new Document({ sections: [{ children: lines.map(p) }] }));
}

/** Сәйкестендіру кестесі бар тест. */
export async function tableMatchingDocx(): Promise<Buffer> {
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            p("1. Қолбасшы мен шайқасты сәйкестендіріңіз"),
            new Table({
              rows: [
                new TableRow({ children: [cell("1. Ганнибал"), cell("A) Ватерлоо")] }),
                new TableRow({ children: [cell("2. Наполеон"), cell("B) Канны")] }),
              ],
            }),
            p("Жауабы: 1-B, 2-A"),
          ],
        },
      ],
    }),
  );
}
