import "reflect-metadata";
import {Readable} from "stream";
import {R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {CloudflareR2ValidationError} from "../errors/r2-validation.error";
import {R2BodyUtils} from "./r2-body.utils";
import {R2EndpointUtils} from "./r2-endpoint.utils";
import {R2ErrorUtils} from "./r2-error.utils";
import {R2PresignUtils} from "./r2-presign.utils";

describe("R2 Utilities", () => {
  describe("R2EndpointUtils", () => {
    it("should derive default R2 endpoint when jurisdiction is omitted or 'default'", () => {
      expect(R2EndpointUtils.resolveEndpoint({accountId: "acc123"})).toBe(
        "https://acc123.r2.cloudflarestorage.com",
      );
      expect(R2EndpointUtils.resolveEndpoint({accountId: "acc123", jurisdiction: R2JurisdictionEnum.Default})).toBe(
        "https://acc123.r2.cloudflarestorage.com",
      );
    });

    it("should derive EU and FedRAMP R2 endpoints from accountId and jurisdiction", () => {
      expect(R2EndpointUtils.resolveEndpoint({accountId: "acc123", jurisdiction: "eu"})).toBe(
        "https://acc123.eu.r2.cloudflarestorage.com",
      );
      expect(R2EndpointUtils.resolveEndpoint({accountId: "acc123", jurisdiction: "fedramp"})).toBe(
        "https://acc123.fedramp.r2.cloudflarestorage.com",
      );
    });

    it("should prefer an explicit endpoint override and strip trailing slashes", () => {
      expect(R2EndpointUtils.resolveEndpoint({endpoint: "http://localhost:9000///"})).toBe(
        "http://localhost:9000",
      );
      expect(
        R2EndpointUtils.resolveEndpoint({
          accountId: "acc123",
          jurisdiction: "eu",
          endpoint: "https://seaweed.internal:8333/",
        }),
      ).toBe("https://seaweed.internal:8333");
    });

    it("should reject missing accountId and endpoint, invalid endpoint URLs, invalid accountIds, and invalid jurisdictions", () => {
      expect(() => R2EndpointUtils.resolveEndpoint({})).toThrow(CloudflareR2ConfigError);
      expect(() => R2EndpointUtils.resolveEndpoint({endpoint: "not-a-url"})).toThrow(CloudflareR2ConfigError);
      expect(() => R2EndpointUtils.resolveEndpoint({endpoint: "ftp://example.com"})).toThrow(CloudflareR2ConfigError);
      expect(() => R2EndpointUtils.resolveEndpoint({accountId: "bad/id"})).toThrow(CloudflareR2ConfigError);
      expect(() => R2EndpointUtils.resolveEndpoint({accountId: "acc123", jurisdiction: "us" as any})).toThrow(
        CloudflareR2ConfigError,
      );
    });

    it("should default region to 'auto' and honor an explicit region override", () => {
      expect(R2EndpointUtils.resolveRegion({})).toBe("auto");
      expect(R2EndpointUtils.resolveRegion({region: "   "})).toBe("auto");
      expect(R2EndpointUtils.resolveRegion({region: "us-east-1"})).toBe("us-east-1");
    });

    it("should join publicBaseUrl and key cleanly without double slashes", () => {
      expect(R2EndpointUtils.joinPublicUrl("https://cdn.example.com", "releases/app.dmg")).toBe(
        "https://cdn.example.com/releases/app.dmg",
      );
      expect(R2EndpointUtils.joinPublicUrl("https://cdn.example.com///", "///releases/app.dmg")).toBe(
        "https://cdn.example.com/releases/app.dmg",
      );
      expect(R2EndpointUtils.joinPublicUrl("https://cdn.example.com/assets/", "/img/logo.png")).toBe(
        "https://cdn.example.com/assets/img/logo.png",
      );
      expect(R2EndpointUtils.joinPublicUrl("https://cdn.example.com/", "")).toBe(
        "https://cdn.example.com",
      );
      expect(() => R2EndpointUtils.joinPublicUrl("   ", "file.bin")).toThrow(CloudflareR2ConfigError);
    });
  });

  describe("R2PresignUtils", () => {
    it("should validate presigned URL expiry within 1..604800 seconds", () => {
      expect(R2PresignUtils.validateExpiresInSeconds(undefined)).toBe(300);
      expect(R2PresignUtils.validateExpiresInSeconds(1)).toBe(1);
      expect(R2PresignUtils.validateExpiresInSeconds(604800)).toBe(604800);

      for (const invalid of [0, -1, 604801, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(() => R2PresignUtils.validateExpiresInSeconds(invalid)).toThrow(CloudflareR2ValidationError);
      }
    });

    it("should validate multipart part numbers within 1..10000", () => {
      expect(R2PresignUtils.validatePartNumber(1)).toBe(1);
      expect(R2PresignUtils.validatePartNumber(10000)).toBe(10000);

      for (const invalid of [0, -5, 1.2, 10001, Number.NaN]) {
        expect(() => R2PresignUtils.validatePartNumber(invalid)).toThrow(CloudflareR2ValidationError);
      }
    });

    it("should sanitize Content-Disposition filenames safely", () => {
      expect(R2PresignUtils.formatContentDisposition("release-1.2.3.dmg")).toBe(
        'attachment; filename="release-1.2.3.dmg"',
      );

      const crlf = R2PresignUtils.formatContentDisposition("evil\r\nX-Injected: header\0.txt");
      expect(crlf).toBe('attachment; filename="evilX-Injected: header.txt"');
      expect(crlf).not.toMatch(/[\r\n\0]/);

      const quoted = R2PresignUtils.formatContentDisposition('my "quoted" file.zip');
      expect(quoted).toBe('attachment; filename="my quoted file.zip"');

      const traversal = R2PresignUtils.formatContentDisposition("../../etc/passwd\\secret");
      expect(traversal).toBe('attachment; filename=".._.._etc_passwd_secret"');
      expect(traversal).not.toContain("/");
      expect(traversal).not.toContain("\\");

      const unicode = R2PresignUtils.formatContentDisposition("rapport-été (2026).pdf");
      expect(unicode).toBe(
        'attachment; filename="rapport-_t_ (2026).pdf"; filename*=UTF-8\'\'rapport-%C3%A9t%C3%A9%20%282026%29.pdf',
      );

      expect(R2PresignUtils.formatContentDisposition('\r\n""   ')).toBe('attachment; filename="download"');
    });
  });

  describe("R2BodyUtils", () => {
    it("should convert supported body types into exact-length ArrayBuffers", async () => {
      expect((await R2BodyUtils.toArrayBuffer(undefined)).byteLength).toBe(0);

      const raw = new Uint8Array([10, 20, 30, 40, 50]);
      const slice = raw.subarray(1, 4);
      const fromSlice = await R2BodyUtils.toArrayBuffer(slice);
      expect(Array.from(new Uint8Array(fromSlice))).toEqual([20, 30, 40]);

      const directBuffer = new Uint8Array([1, 2, 3]).buffer;
      expect(await R2BodyUtils.toArrayBuffer(directBuffer)).toBe(directBuffer);

      const sdkStreamLike = {
        transformToByteArray: async () => new Uint8Array([7, 8, 9]),
      };
      expect(Array.from(new Uint8Array(await R2BodyUtils.toArrayBuffer(sdkStreamLike)))).toEqual([7, 8, 9]);

      const blobLike = {
        arrayBuffer: async () => new Uint8Array([4, 5]).buffer,
      };
      expect(Array.from(new Uint8Array(await R2BodyUtils.toArrayBuffer(blobLike)))).toEqual([4, 5]);

      const readable = Readable.from([Buffer.from("hel"), Buffer.from("lo")]);
      const fromReadable = await R2BodyUtils.toArrayBuffer(readable);
      expect(Buffer.from(fromReadable).toString("utf8")).toBe("hello");

      const webStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([65, 66]));
          controller.enqueue(new Uint8Array([67]));
          controller.close();
        },
      });
      const fromWebStream = await R2BodyUtils.toArrayBuffer(webStream);
      expect(Buffer.from(fromWebStream).toString("utf8")).toBe("ABC");

      const failingStream = new Readable({
        read() {
          this.destroy(new Error("stream boom"));
        },
      });
      await expect(R2BodyUtils.toArrayBuffer(failingStream)).rejects.toThrow("stream boom");

      await expect(R2BodyUtils.toArrayBuffer(12345)).rejects.toThrow(TypeError);
    });
  });

  describe("R2ErrorUtils", () => {
    it("should detect 404 / NotFound / NoSuchKey errors and reject others", () => {
      expect(R2ErrorUtils.isNotFoundError({$metadata: {httpStatusCode: 404}})).toBe(true);
      expect(R2ErrorUtils.isNotFoundError({name: "NotFound"})).toBe(true);
      expect(R2ErrorUtils.isNotFoundError({name: "NoSuchKey"})).toBe(true);
      expect(R2ErrorUtils.isNotFoundError({Code: "NotFound"})).toBe(true);
      expect(R2ErrorUtils.isNotFoundError({$metadata: {httpStatusCode: 403}, name: "AccessDenied"})).toBe(false);
      expect(R2ErrorUtils.isNotFoundError({$metadata: {httpStatusCode: 500}, name: "InternalError"})).toBe(false);
      expect(R2ErrorUtils.isNotFoundError(null)).toBe(false);
      expect(R2ErrorUtils.isNotFoundError("NotFound")).toBe(false);
    });
  });
});
