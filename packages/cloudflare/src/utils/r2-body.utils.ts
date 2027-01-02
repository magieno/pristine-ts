import {Readable} from "stream";

/**
 * Stateless utility for converting S3/R2 `GetObjectCommandOutput["Body"]` payloads into an
 * exact-length `ArrayBuffer` without slab-offset leakage.
 */
export class R2BodyUtils {
  /**
   * Converts an AWS SDK v3 `GetObject` response body (SDK stream mixin, Node `Readable`,
   * Web `ReadableStream`, `Blob`, `Buffer`, `Uint8Array`, or `ArrayBuffer`) into a standalone
   * `ArrayBuffer`.
   */
  public static async toArrayBuffer(body: unknown): Promise<ArrayBuffer> {
    if (body === null || body === undefined) {
      return new ArrayBuffer(0);
    }

    if (body instanceof ArrayBuffer) {
      return body;
    }

    if (body instanceof Uint8Array) {
      return R2BodyUtils.sliceExactArrayBuffer(body);
    }

    if (typeof (body as {transformToByteArray?: unknown}).transformToByteArray === "function") {
      const bytes: Uint8Array = await (body as {transformToByteArray: () => Promise<Uint8Array>}).transformToByteArray();
      return R2BodyUtils.sliceExactArrayBuffer(bytes);
    }

    if (typeof (body as {arrayBuffer?: unknown}).arrayBuffer === "function") {
      return await (body as {arrayBuffer: () => Promise<ArrayBuffer>}).arrayBuffer();
    }

    if (body instanceof Readable || typeof (body as {on?: unknown}).on === "function") {
      return await R2BodyUtils.nodeStreamToArrayBuffer(body as Readable);
    }

    if (typeof (body as {getReader?: unknown}).getReader === "function") {
      return await R2BodyUtils.webStreamToArrayBuffer(body as ReadableStream<Uint8Array>);
    }

    throw new TypeError("Unsupported Cloudflare R2 object body type.");
  }

  private static sliceExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy.buffer;
  }

  private static async nodeStreamToArrayBuffer(stream: Readable): Promise<ArrayBuffer> {
    const chunks: Buffer[] = [];
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      stream.on("data", (chunk: Uint8Array | string) => {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk));
      });
      stream.on("error", (err: Error) => reject(err));
      stream.on("end", () => {
        const combined = Buffer.concat(chunks);
        resolve(R2BodyUtils.sliceExactArrayBuffer(combined));
      });
    });
  }

  private static async webStreamToArrayBuffer(stream: ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let totalLength = 0;

    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          chunks.push(value);
          totalLength += value.byteLength;
        }
      }
    } finally {
      reader.releaseLock();
    }

    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return result.buffer;
  }
}
