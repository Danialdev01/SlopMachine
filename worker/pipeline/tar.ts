import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

/** A tar.gz with one folder at its root. The same files always give the same bytes, so the checksum can name the bundle. */
export function pack(folder: string, files: Record<string, Buffer | string>) {
  const blocks: Buffer[] = [];
  for (const name of Object.keys(files).sort()) {
    const body = Buffer.from(files[name]!), full = `${folder}/${name}`;
    if (Buffer.byteLength(full) > 100) throw new Error("A file name in the bundle is too long.");
    const head = Buffer.alloc(512);
    const field = (text: string, at: number) => head.write(text, at, "ascii");
    head.write(full, 0, "utf8");
    field("0000644\0", 100); field("0000000\0", 108); field("0000000\0", 116);
    field(body.length.toString(8).padStart(11, "0") + "\0", 124);
    field("00000000000\0", 136); field("        ", 148); field("0", 156); field("ustar\u000000", 257);
    field(head.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  const data = gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]), { level: 6 });
  return { data, sha256: createHash("sha256").update(data).digest("hex") };
}
