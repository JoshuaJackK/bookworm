import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export const chunkSize = 4 * 1024 * 1024;
export type Bytes = Uint8Array<ArrayBuffer>;

// Reads return an owned buffer that can be transferred to a PDF worker.
export type BookSource = {
  size: number;
  read(offset: number, length: number): Promise<Bytes>;
};

export function source(file: Blob | Bytes): BookSource {
  if (file instanceof Uint8Array) {
    return { size: file.length, async read(offset, length) { return file.slice(offset, offset + length); } };
  }
  return {
    size: file.size,
    async read(offset, length) {
      return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
    },
  };
}

export async function* chunks(file: BookSource) {
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const length = Math.min(chunkSize, file.size - offset);
    const part = await file.read(offset, length);
    if (part.length !== length) throw new Error("Incomplete book");
    yield part;
  }
}

export type BookStream = { size: number; parts: AsyncIterable<Bytes> };

// A consumer can encrypt or archive the same bytes without a second pass.
export async function bookHash(file: BookSource | BookStream, consume?: (part: Bytes, offset: number) => void | Promise<void>) {
  const hash = sha256.create();
  let offset = 0;
  for await (const part of "parts" in file ? file.parts : chunks(file)) {
    hash.update(part);
    if (consume) await consume(part, offset);
    offset += part.length;
  }
  if (offset !== file.size) throw new Error("Incomplete book");
  return bytesToHex(hash.digest());
}
