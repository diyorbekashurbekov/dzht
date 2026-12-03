import { DOMParser, type Element as XElement, type Node as XNode } from "@xmldom/xmldom";
import JSZip from "jszip";

/** Word файлының бір жолы: мәтіні, нөмірі және «дұрыс» деп белгіленген-белгіленбегені. */
export interface DocLine {
  text: string;
  /** Word-тың автоматты нөмірі: question — 1, 2, 3; option — A, B, C немесе ішкі деңгей. */
  list: "question" | "option" | null;
  /** Жасыл түс, маркер немесе қалың қаріп. Қалың қаріп әлсіз белгі: бәрі қалың болса есепке алынбайды. */
  mark: "strong" | "bold" | null;
  images: string[];
}

export type DocBlock = { kind: "line"; line: DocLine } | { kind: "table"; rows: string[][] };

export interface DocImage {
  data: Buffer;
  contentType: string;
}

const IMAGE_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

function kids(n: XNode, name?: string): XElement[] {
  const out: XElement[] = [];
  for (let c = n.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && (!name || c.nodeName === name)) out.push(c as XElement);
  }
  return out;
}
const child = (n: XNode, name: string) => kids(n, name)[0];
const val = (n: XElement | undefined) => n?.getAttribute("w:val") ?? null;
const isOn = (n: XElement | undefined) => Boolean(n) && !["0", "false", "none"].includes(val(n) ?? "1");

function isGreenish(hex: string | null): boolean {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return g > 70 && g > r * 1.25 && g > b * 1.15;
}

export async function readDocx(file: Buffer): Promise<{ blocks: DocBlock[]; images: Map<string, DocImage> }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error("Бұл .docx файлы емес немесе файл бүлінген");
  }
  const read = async (p: string) => zip.file(p)?.async("string");
  const docXml = await read("word/document.xml");
  if (!docXml) throw new Error("Бұл .docx файлы емес немесе файл бүлінген");
  const parse = (s: string) => new DOMParser().parseFromString(s, "text/xml");

  const formats = new Map<string, string>();
  const numXml = await read("word/numbering.xml");
  if (numXml) {
    const root = parse(numXml).documentElement!;
    const abstract = new Map<string, Map<string, string>>();
    for (const a of kids(root, "w:abstractNum")) {
      const levels = new Map<string, string>();
      for (const l of kids(a, "w:lvl")) levels.set(l.getAttribute("w:ilvl") ?? "0", val(child(l, "w:numFmt")) ?? "decimal");
      abstract.set(a.getAttribute("w:abstractNumId") ?? "", levels);
    }
    for (const n of kids(root, "w:num")) {
      const levels = abstract.get(val(child(n, "w:abstractNumId")) ?? "");
      for (const [lvl, fmt] of levels ?? []) formats.set(`${n.getAttribute("w:numId")}/${lvl}`, fmt);
    }
  }

  const images = new Map<string, DocImage>();
  const rels = await read("word/_rels/document.xml.rels");
  if (rels) {
    for (const r of kids(parse(rels).documentElement!)) {
      const target = r.getAttribute("Target") ?? "";
      const type = IMAGE_EXT[target.split(".").pop()?.toLowerCase() ?? ""];
      const entry = type ? zip.file(`word/${target.replace(/^\/?(word\/)?/, "")}`) : null;
      if (type && entry) images.set(r.getAttribute("Id") ?? "", { data: await entry.async("nodebuffer"), contentType: type });
    }
  }

  function listKind(p: XElement): DocLine["list"] {
    const numPr = child(child(p, "w:pPr") ?? p, "w:numPr");
    if (!numPr) return null;
    const id = val(child(numPr, "w:numId"));
    const lvl = val(child(numPr, "w:ilvl")) ?? "0";
    if (!id || id === "0") return null;
    const fmt = formats.get(`${id}/${lvl}`) ?? "decimal";
    return lvl === "0" && /^decimal/.test(fmt) ? "question" : "option";
  }

  function paragraph(p: XElement): DocLine[] {
    const out: { text: string; images: string[]; chars: number; strong: number; bold: number }[] = [];
    const fresh = () => ({ text: "", images: [] as string[], chars: 0, strong: 0, bold: 0 });
    let cur = fresh();

    const walk = (n: XNode, run: { strong: boolean; bold: boolean }) => {
      for (const c of kids(n)) {
        switch (c.nodeName) {
          case "w:r": {
            const pr = child(c, "w:rPr");
            const highlight = pr ? val(child(pr, "w:highlight")) : null;
            const fill = pr ? (child(pr, "w:shd")?.getAttribute("w:fill") ?? null) : null;
            walk(c, {
              strong: Boolean(
                pr &&
                  ((highlight && !["none", "white"].includes(highlight)) ||
                    isGreenish(val(child(pr, "w:color"))) ||
                    isGreenish(fill) ||
                    /^ffff00$/i.test(fill ?? "")),
              ),
              bold: Boolean(pr && isOn(child(pr, "w:b"))),
            });
            break;
          }
          case "w:t": {
            const t = c.textContent ?? "";
            cur.text += t;
            const n2 = t.trim().length;
            cur.chars += n2;
            if (run.strong) cur.strong += n2;
            if (run.bold) cur.bold += n2;
            break;
          }
          case "w:tab":
            cur.text += "\t";
            break;
          case "w:br":
          case "w:cr":
            out.push(cur);
            cur = fresh();
            break;
          case "a:blip": {
            const rid = c.getAttribute("r:embed");
            if (rid && images.has(rid)) cur.images.push(rid);
            break;
          }
          case "w:rPr":
          case "w:pPr":
          case "w:del":
          case "mc:Fallback":
            break;
          default:
            walk(c, run);
        }
      }
    };
    walk(p, { strong: false, bold: false });
    out.push(cur);

    const list = listKind(p);
    return out.map((l, i) => ({
      text: l.text.replace(/ /g, " ").trim(),
      list: i === 0 ? list : null,
      // Белгі жолдың көп бөлігін қамтуы керек: бір бөлінген сөз «дұрыс» дегенді білдірмейді.
      mark: l.chars && l.strong >= l.chars * 0.6 ? "strong" : l.chars && l.bold >= l.chars * 0.8 ? "bold" : null,
      images: l.images,
    }));
  }

  const blocks: DocBlock[] = [];
  const body = child(parse(docXml).documentElement!, "w:body");
  const visit = (n: XNode) => {
    for (const c of kids(n)) {
      if (c.nodeName === "w:p") {
        for (const line of paragraph(c)) if (line.text || line.images.length) blocks.push({ kind: "line", line });
      } else if (c.nodeName === "w:tbl") {
        const rows = kids(c, "w:tr").map((tr) =>
          kids(tr, "w:tc").map((tc) =>
            kids(tc, "w:p")
              .flatMap((p) => paragraph(p).map((l) => l.text))
              .filter(Boolean)
              .join(" "),
          ),
        );
        if (rows.length) blocks.push({ kind: "table", rows });
      } else if (c.nodeName === "w:sdt" || c.nodeName === "w:sdtContent") visit(c);
    }
  };
  if (body) visit(body);
  return { blocks, images };
}
