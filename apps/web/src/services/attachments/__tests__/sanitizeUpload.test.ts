import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import sharp from "sharp";

const { UnsafeFileError, pdfActiveContent, sanitizeUpload } = await import("../sanitizeUpload");

const pdf = (body: string) => Buffer.from(`%PDF-1.7\n${body}\n%%EOF`, "latin1");
const pdfWithStream = (content: string) =>
  Buffer.concat([
    Buffer.from("%PDF-1.7\n1 0 obj << /Type /ObjStm /Filter /FlateDecode >>\nstream\n", "latin1"),
    deflateSync(Buffer.from(content, "latin1")),
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);

describe("limpeza do arquivo enviado (22/12/2026)", () => {
  it("foto perde o GPS e os dados do aparelho", async () => {
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#c33" } })
      .jpeg()
      .withExif({ IFD0: { Make: "Celular", Model: "X" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } })
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    const clean = await sanitizeUpload(photo, "image/jpeg");
    expect(clean.type).toBe("image/jpeg");
    expect((await sharp(clean.buffer).metadata()).exif).toBeUndefined();
  });

  it("conteúdo colado depois da imagem some", async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 4, background: "#000" } }).png().toBuffer();
    const polyglot = Buffer.concat([png, Buffer.from("<script>alert(1)</script>")]);
    const clean = await sanitizeUpload(polyglot, "image/png");
    expect(clean.buffer.includes(Buffer.from("<script>"))).toBe(false);
  });

  it("imagem grande é reduzida; corrompida é recusada", async () => {
    const big = await sharp({ create: { width: 5000, height: 1000, channels: 3, background: "#fff" } }).png().toBuffer();
    const clean = await sanitizeUpload(big, "image/png");
    expect((await sharp(clean.buffer).metadata()).width).toBe(3000);
    await expect(sanitizeUpload(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]), "image/png")).rejects.toBeInstanceOf(
      UnsafeFileError,
    );
  });

  it("PDF comum passa, inclusive com ação de abrir na página", () => {
    expect(pdfActiveContent(pdf("1 0 obj << /Type /Catalog /OpenAction [3 0 R /Fit] >> endobj"))).toBeNull();
    expect(pdfActiveContent(pdfWithStream("2 0 obj << /Type /Page /Annots [<< /S /URI /URI (https://x.com) >>] >>"))).toBeNull();
  });

  it("PDF com script ou arquivo embutido é recusado, até escondido", async () => {
    expect(pdfActiveContent(pdf("<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>"))).toBe("JavaScript");
    expect(pdfActiveContent(pdf("<< /S /J#61vaScript >>"))).toBe("JavaScript");
    expect(pdfActiveContent(pdf("<< /Names << /EmbeddedFiles 4 0 R >> >>"))).toBe("EmbeddedFiles");
    expect(pdfActiveContent(pdfWithStream("<< /S /Launch /F (cmd.exe) >>"))).toBe("Launch");
    await expect(sanitizeUpload(pdf("<< /JS (x) >>"), "application/pdf")).rejects.toBeInstanceOf(UnsafeFileError);
  });

  it("PDF que descompacta demais é recusado", () => {
    expect(pdfActiveContent(pdfWithStream("0".repeat(70 * 1024 * 1024)))).toBe("compactação excessiva");
  });
});
