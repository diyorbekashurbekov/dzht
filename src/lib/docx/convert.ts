import render from "dom-serializer";
import { Element, isTag, isText, type ChildNode } from "domhandler";
import { findAll, textContent } from "domutils";
import { parseDocument } from "htmlparser2";
import JSZip from "jszip";
import mammoth from "mammoth";
import sanitizeHtml from "sanitize-html";

export interface ConvertedDocument {
  pages: string[];
  warnings: string[];
}

/** Суретті жабық қоймаға сақтап, оның id-ін қайтарады. */
export type SaveImage = (data: Buffer, contentType: string) => Promise<string>;

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
export const ASSET_PREFIX = "/api/media/asset/";

const STYLE_MAP = [
  "br[type='page'] => hr.page-break",
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='dzht-center'] => p.center:fresh",
  "p[style-name='dzht-right'] => p.right:fresh",
  "u => u",
  "strike => s",
  "highlight => mark",
];

interface MammothParagraph {
  alignment?: string;
  styleName?: string | null;
  styleId?: string | null;
  numbering?: unknown;
}

export async function convertDocx(file: Buffer, saveImage: SaveImage): Promise<ConvertedDocument> {
  const warnings: string[] = [];
  const xml = await documentXml(file);
  let skippedImages = 0;

  const { value } = await mammoth.convertToHtml(
    { buffer: file },
    {
      styleMap: STYLE_MAP,
      transformDocument: (
        mammoth as unknown as { transforms: { paragraph(f: (p: MammothParagraph) => MammothParagraph): unknown } }
      ).transforms.paragraph((p) => {
        if (p.styleName || p.numbering) return p;
        if (p.alignment === "center") return { ...p, styleId: "DzhtCenter", styleName: "dzht-center" };
        if (p.alignment === "right") return { ...p, styleId: "DzhtRight", styleName: "dzht-right" };
        return p;
      }) as never,
      convertImage: mammoth.images.imgElement(async (image) => {
        if (!IMAGE_TYPES.has(image.contentType)) {
          skippedImages++;
          return { src: "" };
        }
        const id = await saveImage(await image.readAsBuffer(), image.contentType);
        return { src: `${ASSET_PREFIX}${id}` };
      }),
    },
  );

  if (skippedImages > 0) {
    warnings.push(`${skippedImages} сурет ескі форматта (EMF/WMF), сондықтан көрсетілмейді. Оларды Word-та PNG етіп қайта салыңыз.`);
  }
  if (/<c:chart\b/.test(xml)) warnings.push("Word диаграммасы көрсетілмейді. Оны сурет етіп салыңыз.");
  if (/<dgm:relIds\b/.test(xml)) warnings.push("SmartArt сызбасы көрсетілмейді. Оны сурет етіп салыңыз.");
  if (/<m:oMath\b/.test(xml)) warnings.push("Формулалар көрсетілмейді. Оларды сурет етіп салыңыз.");

  const pages = paginate(sanitize(value));
  if (pages.length === 0) throw new Error("Файлда мәтін табылмады");
  return { pages, warnings };
}

async function documentXml(file: Buffer): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error("Бұл .docx файлы емес немесе файл бүлінген");
  }
  const entry = zip.file("word/document.xml");
  if (!entry) throw new Error("Бұл .docx файлы емес немесе файл бүлінген");
  return entry.async("string");
}

function sanitize(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "p", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "u", "s", "sub", "sup", "mark",
      "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "img", "br", "hr", "a",
    ],
    allowedAttributes: {
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      img: ["src", "alt"],
      a: ["href", "target", "rel"],
      p: ["class"],
      hr: ["class"],
    },
    allowedClasses: { p: ["center", "right"], hr: ["page-break"] },
    allowedSchemes: ["http", "https"],
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href ?? "";
        const safe: Record<string, string> = /^https?:\/\//.test(href)
          ? { href, target: "_blank", rel: "noopener noreferrer" }
          : {};
        return { tagName, attribs: safe };
      },
    },
    exclusiveFilter: (f) => f.tag === "img" && !(f.attribs.src ?? "").startsWith(ASSET_PREFIX),
  });
}

/* ── Беттерге бөлу ── */

const TARGET = 2600;
const LIMIT = 3600;

const isBreak = (n: ChildNode) => isTag(n) && n.name === "hr" && n.attribs.class === "page-break";
const isHeading = (n: ChildNode) => isTag(n) && /^h[1-4]$/.test(n.name);

function weight(n: ChildNode): number {
  const images = isTag(n) ? findAll((e) => e.name === "img", [n]).length : 0;
  const rows = isTag(n) ? findAll((e) => e.name === "tr", [n]).length : 0;
  return textContent(n).length + images * 700 + rows * 40 + 40;
}

function isEmpty(n: ChildNode): boolean {
  if (isText(n)) return !n.data.trim();
  if (!isTag(n)) return true;
  if (n.name === "hr" || n.name === "img") return false;
  return !textContent(n).trim() && findAll((e) => e.name === "img" || e.name === "table", [n]).length === 0;
}

/** Word абзацының ортасындағы бет үзілімін абзацтан бөліп шығарады. */
function splitAtBreaks(node: ChildNode): ChildNode[] {
  if (!isTag(node) || isBreak(node) || node.name === "table") return [node];
  const at = node.children.findIndex((c) => isBreak(c) || (isTag(c) && findAll((e) => isBreak(e), [c]).length > 0));
  if (at === -1) return [node];
  const before = new Element(node.name, { ...node.attribs }, node.children.slice(0, at));
  const after = new Element(node.name, { ...node.attribs }, node.children.slice(at + 1));
  return [before, new Element("hr", { class: "page-break" }), ...splitAtBreaks(after)];
}

function serialize(nodes: ChildNode[]): string {
  return nodes
    .map((n) => {
      const html = render(n, { encodeEntities: "utf8" });
      return isTag(n) && n.name === "table" ? `<div class="table-wrap">${html}</div>` : html;
    })
    .join("");
}

/** Телефонда оқуға ыңғайлы беттер: кесте бөлінбейді, тақырыпша мәтінінен айырылмайды. */
export function paginate(html: string): string[] {
  const nodes = parseDocument(html).children.flatMap((n) => splitAtBreaks(n as ChildNode));
  const pages: ChildNode[][] = [];
  let cur: ChildNode[] = [];
  let size = 0;

  const flush = () => {
    if (cur.some((n) => !isEmpty(n))) pages.push(cur);
    cur = [];
    size = 0;
  };

  for (const n of nodes) {
    if (isBreak(n)) {
      flush();
      continue;
    }
    if (isEmpty(n)) continue;
    const w = weight(n);
    const natural = isHeading(n) && size > TARGET;
    const overflow = size > 0 && size + w > LIMIT;
    // Тек тақырыпшадан тұратын бет болмайды.
    if ((natural || overflow) && !cur.every(isHeading)) {
      const carry: ChildNode[] = [];
      while (cur.length > 1 && isHeading(cur[cur.length - 1]!)) carry.unshift(cur.pop()!);
      flush();
      cur = carry;
      size = carry.reduce((s, c) => s + weight(c), 0);
    }
    cur.push(n);
    size += w;
  }
  flush();
  return pages.map(serialize);
}
