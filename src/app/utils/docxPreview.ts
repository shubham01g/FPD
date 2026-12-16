/* Reads the text of a Word .docx in the browser, for the File Cabinet's
 * Preview. A .docx is a zip; its body is word/document.xml. Browsers can't
 * show one inline (opening the link just downloads it), so we unzip it with
 * the browser's own DecompressionStream and keep what a reader needs:
 * headings, paragraphs, bold/italic/underline, list items and tables.
 * Pictures and page layout are not reproduced — Download shows those.
 *
 * Nothing is sent anywhere: the file never leaves the browser, and the result
 * is plain data rendered as React elements (no HTML string is injected). */

export interface DocxRun { text: string; b?: boolean; i?: boolean; u?: boolean }
export type DocxBlock =
  | { kind: "p"; style: "title" | "h1" | "h2" | "h3" | "list" | "normal"; runs: DocxRun[] }
  | { kind: "table"; rows: DocxBlock[][][] };

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/* ── zip ─────────────────────────────────────────────────────────── */

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One file out of a zip, or null if it isn't there. Handles stored and
 *  deflated entries (all a .docx uses); not zip64. */
export async function readZipEntry(buf: ArrayBuffer, wanted: string): Promise<Uint8Array | null> {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  // End-of-central-directory record: within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip file");
  const entries = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < entries; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("bad zip directory");
    const method = v.getUint16(p + 10, true);
    const compSize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    // Some Windows zip tools write "word\document.xml".
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, "/");
    if (name === wanted) {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + compSize);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new Error(`unsupported zip method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/* ── document.xml ────────────────────────────────────────────────── */

const kids = (el: Element) => Array.from(el.children);
const child = (el: Element, name: string) => kids(el).find(c => c.namespaceURI === W && c.localName === name);
const on = (el: Element | undefined) => {
  if (!el) return false;
  const val = el.getAttributeNS(W, "val");
  return val !== "0" && val !== "false" && val !== "none";
};

function runsOf(el: Element, out: DocxRun[]) {
  for (const c of kids(el)) {
    if (c.namespaceURI !== W) continue;
    switch (c.localName) {
      case "r": {
        const pr = child(c, "rPr");
        const fmt = { b: on(pr && child(pr, "b")), i: on(pr && child(pr, "i")), u: on(pr && child(pr, "u")) };
        let text = "";
        for (const t of kids(c)) {
          if (t.localName === "t") text += t.textContent ?? "";
          else if (t.localName === "tab") text += "\t";
          else if (t.localName === "br" || t.localName === "cr") text += "\n";
        }
        if (text) out.push({ text, ...fmt });
        break;
      }
      // Text nested in links, tracked insertions, content controls, fields.
      case "hyperlink": case "ins": case "smartTag": case "sdt": case "sdtContent": case "fldSimple": case "customXml":
        runsOf(c, out);
        break;
      // Tracked deletions are not part of the document's current text.
      default: break;
    }
  }
}

function paragraph(p: Element): DocxBlock {
  const pr = child(p, "pPr");
  const styleId = (pr && child(pr, "pStyle")?.getAttributeNS(W, "val")) || "";
  const level = /^heading\s?(\d)/i.exec(styleId)?.[1];
  const style: Extract<DocxBlock, { kind: "p" }>["style"] =
    /^title$/i.test(styleId) ? "title" :
    level === "1" ? "h1" : level === "2" ? "h2" : level ? "h3" :
    (pr && child(pr, "numPr")) || /list/i.test(styleId) ? "list" : "normal";
  const runs: DocxRun[] = [];
  runsOf(p, runs);
  return { kind: "p", style, runs };
}

function blocksOf(container: Element, out: DocxBlock[]) {
  for (const c of kids(container)) {
    if (c.namespaceURI !== W) continue;
    if (c.localName === "p") out.push(paragraph(c));
    else if (c.localName === "tbl") {
      const rows = kids(c).filter(r => r.localName === "tr").map(tr =>
        kids(tr).filter(tc => tc.localName === "tc").map(tc => { const cell: DocxBlock[] = []; blocksOf(tc, cell); return cell; }));
      out.push({ kind: "table", rows });
    } else if (c.localName === "sdt") {
      const content = child(c, "sdtContent");
      if (content) blocksOf(content, out);
    }
  }
}

/** The readable content of a .docx file. Throws if it isn't one. */
export async function parseDocx(buf: ArrayBuffer): Promise<DocxBlock[]> {
  const xml = await readZipEntry(buf, "word/document.xml");
  if (!xml) throw new Error("not a Word document");
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("unreadable document");
  const body = doc.getElementsByTagNameNS(W, "body")[0];
  if (!body) throw new Error("empty document");
  const out: DocxBlock[] = [];
  blocksOf(body, out);
  return out;
}
