import "reflect-metadata";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client as AWSS3Client,
} from "@aws-sdk/client-s3";
import {LogHandlerInterface} from "@pristine-ts/logging";
import {Readable} from "stream";
import {DefaultR2ConfigProvider} from "../config-providers/default-r2.config-provider";
import {R2Config} from "../configs/r2.config";
import {R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {CloudflareR2RequestError} from "../errors/r2-request.error";
import {CloudflareR2ValidationError} from "../errors/r2-validation.error";
import {R2ConfigProviderInterface} from "../interfaces/r2-config-provider.interface";
import {R2Client} from "./r2.client";

describe("R2Client", () => {
  const createLogHandlerMock = (): LogHandlerInterface => ({
    critical: jest.fn(),
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    success: jest.fn(),
    notice: jest.fn(),
    warning: jest.fn(),
    terminate: jest.fn(),
  });

  const makeProvider = (configs: Record<string, R2Config>): R2ConfigProviderInterface => ({
    supports: (name: string) => Object.prototype.hasOwnProperty.call(configs, name),
    getR2Config: (name: string) => configs[name],
  });

  const baseConfig: R2Config = {
    instanceName: "default",
    accountId: "1234567890abcdef",
    accessKeyId: "test-access-key-id",
    secretAccessKey: "test-secret-access-key",
    defaultBucket: "app-artifacts",
    publicBaseUrl: "https://cdn.example.com/",
  };

  const createMockedSendClient = (
    send: jest.Mock,
    configs: Record<string, R2Config> = {default: baseConfig},
  ) => {
    const logHandler = createLogHandlerMock();
    const client = new R2Client(logHandler, [makeProvider(configs)]);
    const fakeSdkClient = {send} as unknown as AWSS3Client;
    client.getClient = jest.fn().mockReturnValue(fakeSdkClient);
    return {client, logHandler, send};
  };

  describe("endpoint derivation, region, and AWS SDK v3 R2 compatibility", () => {
    it("should derive default, eu, and fedramp endpoints with region 'auto' and WHEN_REQUIRED checksums", async () => {
      const provider = makeProvider({
        default: {
          instanceName: "default",
          accountId: "acct-default",
          accessKeyId: "ak-1",
          secretAccessKey: "sk-1",
        },
        eu: {
          instanceName: "eu",
          accountId: "acct-eu",
          accessKeyId: "ak-2",
          secretAccessKey: "sk-2",
          jurisdiction: "eu",
        },
        fedramp: {
          instanceName: "fedramp",
          accountId: "acct-fed",
          accessKeyId: "ak-3",
          secretAccessKey: "sk-3",
          jurisdiction: "fedramp",
        },
        local: {
          instanceName: "local",
          accessKeyId: "minioadmin",
          secretAccessKey: "minioadmin",
          endpoint: "http://localhost:9000/",
          forcePathStyle: true,
        },
        customRegion: {
          instanceName: "customRegion",
          accountId: "acct-custom",
          accessKeyId: "ak-4",
          secretAccessKey: "sk-4",
          region: "weur",
        },
      });

      const r2 = new R2Client(createLogHandlerMock(), [provider]);

      const defaultSdk = r2.getClient();
      const euSdk = r2.getClient("eu");
      const fedrampSdk = r2.getClient("fedramp");
      const localSdk = r2.getClient("local");
      const customRegionSdk = r2.getClient("customRegion");

      expect(await defaultSdk.config.region()).toBe("auto");
      expect(await euSdk.config.region()).toBe("auto");
      expect(await fedrampSdk.config.region()).toBe("auto");
      expect(await localSdk.config.region()).toBe("auto");
      expect(await customRegionSdk.config.region()).toBe("weur");

      expect(await defaultSdk.config.endpoint!()).toMatchObject({
        protocol: "https:",
        hostname: "acct-default.r2.cloudflarestorage.com",
      });
      expect(await euSdk.config.endpoint!()).toMatchObject({
        protocol: "https:",
        hostname: "acct-eu.eu.r2.cloudflarestorage.com",
      });
      expect(await fedrampSdk.config.endpoint!()).toMatchObject({
        protocol: "https:",
        hostname: "acct-fed.fedramp.r2.cloudflarestorage.com",
      });
      expect(await localSdk.config.endpoint!()).toMatchObject({
        protocol: "http:",
        hostname: "localhost",
        port: 9000,
      });
      expect(localSdk.config.forcePathStyle).toBe(true);

      expect(await defaultSdk.config.requestChecksumCalculation()).toBe("WHEN_REQUIRED");
      expect(await defaultSdk.config.responseChecksumValidation()).toBe("WHEN_REQUIRED");

      // Clients are cached per instanceName without mutating other instances.
      expect(r2.getClient()).toBe(defaultSdk);
      expect(r2.getClient("eu")).toBe(euSdk);
      expect(defaultSdk).not.toBe(euSdk);
    });

    it("should reject missing credentials when creating an S3 client", () => {
      const r2 = new R2Client(createLogHandlerMock(), [
        makeProvider({
          default: {
            instanceName: "default",
            accountId: "acct-1",
            accessKeyId: "",
            secretAccessKey: "sk",
          },
        }),
      ]);

      expect(() => r2.getClient()).toThrow(CloudflareR2ConfigError);
    });
  });

  describe("multi-instance config provider resolution", () => {
    it("should resolve distinct named instances via forInstance without cross-talk", async () => {
      const provider = makeProvider({
        artifacts: {
          instanceName: "artifacts",
          accountId: "acct-artifacts",
          accessKeyId: "ak-art",
          secretAccessKey: "sk-art",
          defaultBucket: "bucket-artifacts",
          publicBaseUrl: "https://artifacts.example.com/",
        },
        backups: {
          instanceName: "backups",
          accountId: "acct-backups",
          accessKeyId: "ak-bak",
          secretAccessKey: "sk-bak",
          jurisdiction: "eu",
          defaultBucket: "bucket-backups",
        },
      });

      const r2 = new R2Client(createLogHandlerMock(), [provider]);
      const artifacts = r2.forInstance("artifacts");
      const backups = r2.forInstance("backups");

      expect(r2.forInstance("artifacts")).toBe(artifacts);
      expect(artifacts.getDefaultBucket()).toBe("bucket-artifacts");
      expect(backups.getDefaultBucket()).toBe("bucket-backups");
      expect(artifacts.getPublicUrl("/v1/app.dmg")).toBe("https://artifacts.example.com/v1/app.dmg");
      expect(() => backups.getPublicUrl("dump.sql.gz")).toThrow(CloudflareR2ConfigError);

      expect(await artifacts.getClient().config.endpoint!()).toMatchObject({
        hostname: "acct-artifacts.r2.cloudflarestorage.com",
      });
      expect(await backups.getClient().config.endpoint!()).toMatchObject({
        hostname: "acct-backups.eu.r2.cloudflarestorage.com",
      });

      // Bound instance operations forward instanceName cleanly.
      const artifactsSend = jest.fn().mockResolvedValue({ContentLength: 42});
      const backupsSend = jest.fn().mockResolvedValue({ContentLength: 99});
      r2.getClient = jest.fn((instanceName?: string) => {
        if (instanceName === "artifacts") {
          return {send: artifactsSend} as unknown as AWSS3Client;
        }
        return {send: backupsSend} as unknown as AWSS3Client;
      });

      const headArtifacts = await artifacts.headObject("bucket-artifacts", "a.bin");
      const headBackups = await backups.headObject("bucket-backups", "b.bin");

      expect(headArtifacts?.sizeBytes).toBe(42);
      expect(headBackups?.sizeBytes).toBe(99);
      expect(artifactsSend).toHaveBeenCalledTimes(1);
      expect(backupsSend).toHaveBeenCalledTimes(1);

      // Verify remaining bound R2InstanceClient methods forward instanceName consistently.
      artifactsSend.mockResolvedValueOnce({ContentType: "application/octet-stream"});
      expect((await artifacts.get("bucket-artifacts", "a.bin")).ContentType).toBe("application/octet-stream");

      artifactsSend.mockResolvedValueOnce({Body: Readable.from([Buffer.from("abc")])});
      expect(Buffer.from(await artifacts.getObjectBodyAsArrayBuffer("bucket-artifacts", "a.bin")).toString("utf8")).toBe("abc");

      const stream = Readable.from([Buffer.from("dl")]);
      artifactsSend.mockResolvedValueOnce({Body: stream});
      expect(await artifacts.download("bucket-artifacts", "a.bin")).toBe(stream);

      artifactsSend.mockResolvedValueOnce({});
      await artifacts.upload("bucket-artifacts", "a.bin", "body");

      artifactsSend.mockResolvedValueOnce({});
      await artifacts.deleteObject("bucket-artifacts", "a.bin");

      artifactsSend.mockResolvedValueOnce({});
      await artifacts.deleteObjects("bucket-artifacts", ["a.bin", "b.bin"]);

      artifactsSend.mockResolvedValueOnce({Contents: []});
      await artifacts.listObjects("bucket-artifacts", {prefix: "v1/"});

      artifactsSend.mockResolvedValueOnce({UploadId: "u-1"});
      expect(await artifacts.createMultipartUpload("bucket-artifacts", "big.bin")).toBe("u-1");

      artifactsSend.mockResolvedValueOnce({});
      await artifacts.completeMultipartUpload("bucket-artifacts", "big.bin", "u-1", [{partNumber: 1, etag: '"e1"'}]);

      artifactsSend.mockResolvedValueOnce({});
      await artifacts.abortMultipartUpload("bucket-artifacts", "big.bin", "u-1");

      expect(r2.getClient).toHaveBeenCalledWith("artifacts");
      expect(r2.getClient).toHaveBeenCalledWith("backups");
    });

    it("should also presign URLs via forInstance using the bound instance endpoint", async () => {
      const provider = makeProvider({
        eu: {
          instanceName: "eu",
          accountId: "acct-bound-eu",
          accessKeyId: "ak-eu",
          secretAccessKey: "sk-eu",
          jurisdiction: "eu",
        },
      });
      const r2 = new R2Client(createLogHandlerMock(), [provider]);
      const eu = r2.forInstance("eu");

      const putUrl = new URL(await eu.presignPut("eu-bucket", "file.bin", {contentType: "application/octet-stream"}));
      const getUrl = new URL(await eu.presignGet("eu-bucket", "file.bin", {downloadFileName: "file.bin"}));
      const parts = await eu.presignUploadParts("eu-bucket", "file.bin", "u-eu", [1]);

      expect(putUrl.hostname).toContain("acct-bound-eu.eu.r2.cloudflarestorage.com");
      expect(getUrl.hostname).toContain("acct-bound-eu.eu.r2.cloudflarestorage.com");
      expect(new URL(parts["1"]).hostname).toContain("acct-bound-eu.eu.r2.cloudflarestorage.com");
    });

    it("should prioritize custom R2ConfigProviderInterface over DefaultR2ConfigProvider", async () => {
      const defaultProvider = new DefaultR2ConfigProvider(
        "acct-default",
        "ak-default",
        "sk-default",
        "default-bucket",
        R2JurisdictionEnum.Default,
      );
      const customProvider = makeProvider({
        default: {
          instanceName: "default",
          accountId: "acct-override",
          accessKeyId: "ak-override",
          secretAccessKey: "sk-override",
          jurisdiction: "eu",
        },
      });

      // Mirror Kernel registration order: DefaultR2ConfigProvider first, custom provider second.
      const r2 = new R2Client(createLogHandlerMock(), [defaultProvider, customProvider]);
      expect(await r2.getClient().config.endpoint!()).toMatchObject({
        hostname: "acct-override.eu.r2.cloudflarestorage.com",
      });
    });

    it("should throw CloudflareR2ConfigError with R2InstanceNotFound for unknown instances", async () => {
      const r2 = new R2Client(createLogHandlerMock(), [makeProvider({artifacts: baseConfig})]);

      const assertNotFound = (fn: () => unknown) => {
        try {
          fn();
          fail("Expected CloudflareR2ConfigError");
        } catch (error) {
          expect(error).toBeInstanceOf(CloudflareR2ConfigError);
          expect((error as CloudflareR2ConfigError).options.code).toBe(CloudflareErrorCode.R2InstanceNotFound);
        }
      };

      assertNotFound(() => r2.getClient("unknown"));
      assertNotFound(() => r2.forInstance("unknown"));
      assertNotFound(() => r2.getPublicUrl("file.bin", "unknown"));
      expect(() => r2.getClient("   ")).toThrow(CloudflareR2ConfigError);

      await expect(r2.headObject("bucket", "key", {instanceName: "unknown"})).rejects.toThrow(
        CloudflareR2ConfigError,
      );
    });
  });

  describe("object operations", () => {
    it("should get, download, and read object body as ArrayBuffer", async () => {
      const send = jest.fn().mockResolvedValue({
        Body: Readable.from([Buffer.from("hello "), Buffer.from("r2")]),
        ContentType: "text/plain",
      });
      const {client} = createMockedSendClient(send);

      const res = await client.get("my-bucket", "notes/hello.txt");
      expect(res.ContentType).toBe("text/plain");
      expect(send.mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
      expect(send.mock.calls[0][0].input).toEqual({Bucket: "my-bucket", Key: "notes/hello.txt"});

      send.mockResolvedValueOnce({Body: Readable.from([Buffer.from("binary-data")])});
      const buf = await client.getObjectBodyAsArrayBuffer("my-bucket", "data.bin");
      expect(Buffer.from(buf).toString("utf8")).toBe("binary-data");

      const stream = Readable.from([Buffer.from("streamed")]);
      send.mockResolvedValueOnce({Body: stream});
      expect(await client.download("my-bucket", "data.bin")).toBe(stream);
    });

    it("should upload objects with contentType, contentEncoding, cacheControl, and metadata", async () => {
      const send = jest.fn().mockResolvedValue({});
      const {client} = createMockedSendClient(send);
      const payload = Buffer.from("release-binary");

      await client.upload("artifacts", "v1/app.dmg", payload, {
        contentType: "application/x-apple-diskimage",
        contentEncoding: "identity",
        cacheControl: "public, max-age=31536000, immutable",
        metadata: {sha256: "abc123"},
      });

      const command: PutObjectCommand = send.mock.calls[0][0];
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toEqual({
        Bucket: "artifacts",
        Key: "v1/app.dmg",
        Body: payload,
        ContentType: "application/x-apple-diskimage",
        ContentEncoding: "identity",
        CacheControl: "public, max-age=31536000, immutable",
        Metadata: {sha256: "abc123"},
      });
    });

    it("should fall back to defaultBucket when bucket is empty string", async () => {
      const send = jest.fn().mockResolvedValue({});
      const {client} = createMockedSendClient(send);

      await client.upload("", "hello.txt", "world");
      expect(send.mock.calls[0][0].input.Bucket).toBe("app-artifacts");

      const noDefaultBucketClient = createMockedSendClient(send, {
        default: {
          instanceName: "default",
          accountId: "acct-1",
          accessKeyId: "ak",
          secretAccessKey: "sk",
        },
      }).client;
      await expect(noDefaultBucketClient.upload("", "hello.txt", "world")).rejects.toThrow(CloudflareR2ConfigError);
    });

    it("should forward requestTimeout and abortSignal to the AWS SDK client and rethrow/log errors", async () => {
      const send = jest.fn().mockResolvedValue({ContentType: "text/plain"});
      const {client, logHandler} = createMockedSendClient(send);
      const controller = new AbortController();

      await client.get("my-bucket", "k", {requestTimeout: 5000, abortSignal: controller.signal});
      expect(send.mock.calls[0][1]).toEqual({requestTimeout: 5000, abortSignal: controller.signal});

      const boom = new Error("network failure");
      send.mockRejectedValue(boom);

      await expect(client.get("my-bucket", "k")).rejects.toBe(boom);
      await expect(client.upload("my-bucket", "k", "data")).rejects.toBe(boom);
      await expect(client.deleteObject("my-bucket", "k")).rejects.toBe(boom);
      await expect(client.listObjects("my-bucket")).rejects.toBe(boom);
      await expect(client.completeMultipartUpload("my-bucket", "k", "u-1", [{partNumber: 1, etag: '"e1"'}])).rejects.toBe(boom);
      await expect(client.abortMultipartUpload("my-bucket", "k", "u-1")).rejects.toBe(boom);
      expect(logHandler.error).toHaveBeenCalledTimes(6);
    });

    it("should return normalized metadata from headObject, null on 404/NotFound, and rethrow other errors", async () => {
      const lastModified = new Date("2026-01-15T12:00:00Z");
      const send = jest.fn().mockResolvedValue({
        ContentLength: 2048,
        ContentType: "application/octet-stream",
        ETag: '"etag-1"',
        LastModified: lastModified,
        Metadata: {version: "1.0.0"},
      });
      const {client, logHandler} = createMockedSendClient(send);

      const head = await client.headObject("artifacts", "v1/app.dmg");
      expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
      expect(head).toEqual({
        sizeBytes: 2048,
        contentType: "application/octet-stream",
        etag: '"etag-1"',
        lastModified,
        metadata: {version: "1.0.0"},
      });

      // 404 via HTTP status code
      const err404: any = new Error("NotFound");
      err404.$metadata = {httpStatusCode: 404};
      send.mockRejectedValueOnce(err404);
      expect(await client.headObject("artifacts", "missing-1")).toBeNull();

      // 404 via error name
      const errNotFound: any = new Error("missing");
      errNotFound.name = "NotFound";
      send.mockRejectedValueOnce(errNotFound);
      expect(await client.headObject("artifacts", "missing-2")).toBeNull();
      expect(logHandler.error).not.toHaveBeenCalled();

      // Non-404 error must rethrow and log
      const err403: any = new Error("AccessDenied");
      err403.name = "AccessDenied";
      err403.$metadata = {httpStatusCode: 403};
      send.mockRejectedValueOnce(err403);
      await expect(client.headObject("artifacts", "forbidden")).rejects.toBe(err403);
      expect(logHandler.error).toHaveBeenCalledTimes(1);
    });

    it("should delete a single object", async () => {
      const send = jest.fn().mockResolvedValue({});
      const {client} = createMockedSendClient(send);

      await client.deleteObject("artifacts", "old.dmg");
      expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
      expect(send.mock.calls[0][0].input).toEqual({Bucket: "artifacts", Key: "old.dmg"});
    });

    it("should deduplicate keys and chunk deleteObjects into batches of 1,000 with Quiet: true", async () => {
      const send = jest.fn().mockResolvedValue({});
      const {client} = createMockedSendClient(send);

      // Empty array should make no API call
      await client.deleteObjects("artifacts", []);
      expect(send).not.toHaveBeenCalled();

      // 2,500 unique keys + 5 duplicates = 2,505 input entries -> 3 batches (1000, 1000, 500)
      const uniqueKeys = Array.from({length: 2500}, (_, index) => `key-${index}`);
      const keysWithDuplicates = [
        uniqueKeys[0],
        uniqueKeys[10],
        ...uniqueKeys,
        uniqueKeys[500],
        uniqueKeys[1999],
        uniqueKeys[2499],
      ];

      await client.deleteObjects("artifacts", keysWithDuplicates);

      expect(send).toHaveBeenCalledTimes(3);

      const batch1: DeleteObjectsCommand = send.mock.calls[0][0];
      const batch2: DeleteObjectsCommand = send.mock.calls[1][0];
      const batch3: DeleteObjectsCommand = send.mock.calls[2][0];

      expect(batch1).toBeInstanceOf(DeleteObjectsCommand);
      expect(batch1.input.Bucket).toBe("artifacts");
      expect(batch1.input.Delete?.Quiet).toBe(true);
      expect(batch1.input.Delete?.Objects).toHaveLength(1000);
      expect(batch1.input.Delete?.Objects?.[0]).toEqual({Key: "key-0"});

      expect(batch2.input.Delete?.Quiet).toBe(true);
      expect(batch2.input.Delete?.Objects).toHaveLength(1000);

      expect(batch3.input.Delete?.Quiet).toBe(true);
      expect(batch3.input.Delete?.Objects).toHaveLength(500);

      const sentKeys = [
        ...(batch1.input.Delete?.Objects ?? []),
        ...(batch2.input.Delete?.Objects ?? []),
        ...(batch3.input.Delete?.Objects ?? []),
      ].map((o) => o.Key);
      expect(sentKeys).toHaveLength(2500);
      expect(new Set(sentKeys).size).toBe(2500);
    });

    it("should throw CloudflareR2RequestError when deleteObjects reports partial errors", async () => {
      const send = jest.fn().mockResolvedValue({
        Errors: [{Key: "protected.bin", Code: "AccessDenied", Message: "Access Denied"}],
      });
      const {client} = createMockedSendClient(send);

      await expect(client.deleteObjects("artifacts", ["protected.bin"])).rejects.toThrow(
        CloudflareR2RequestError,
      );
    });

    it("should list objects with prefix, delimiter, continuationToken, and maxKeys", async () => {
      const send = jest.fn().mockResolvedValue({
        Contents: [{Key: "releases/v1/app.dmg"}],
        IsTruncated: true,
        NextContinuationToken: "token-2",
      });
      const {client} = createMockedSendClient(send);

      const result = await client.listObjects("artifacts", {
        prefix: "releases/",
        delimiter: "/",
        continuationToken: "token-1",
        maxKeys: 50,
      });

      const command: ListObjectsV2Command = send.mock.calls[0][0];
      expect(command).toBeInstanceOf(ListObjectsV2Command);
      expect(command.input).toEqual({
        Bucket: "artifacts",
        Prefix: "releases/",
        Delimiter: "/",
        ContinuationToken: "token-1",
        MaxKeys: 50,
      });
      expect(result.NextContinuationToken).toBe("token-2");
    });
  });

  describe("presigned URLs and public URLs", () => {
    it("should generate presigned PUT URLs with contentType, validated expiry, and no CRC32 checksum query params", async () => {
      const r2 = new R2Client(createLogHandlerMock(), [makeProvider({default: baseConfig})]);

      const url = await r2.presignPut("app-artifacts", "releases/v2/app.dmg", {
        contentType: "application/octet-stream",
        expiresInSeconds: 900,
      });

      const parsed = new URL(url);
      expect(parsed.hostname).toContain("1234567890abcdef.r2.cloudflarestorage.com");
      expect(parsed.searchParams.get("X-Amz-Expires")).toBe("900");
      expect(parsed.searchParams.get("X-Amz-Credential")).toContain("/auto/s3/aws4_request");
      expect(parsed.searchParams.get("X-Amz-SignedHeaders")).toContain("content-type");
      // Crucial R2 compatibility check: AWS SDK v3 must not inject CRC32 checksum params into presigned PUTs.
      expect(parsed.searchParams.has("x-amz-checksum-crc32")).toBe(false);
      expect(parsed.searchParams.has("x-amz-sdk-checksum-algorithm")).toBe(false);

      // Without contentType, content-type is not forced into X-Amz-SignedHeaders.
      const untypedUrl = new URL(await r2.presignPut("app-artifacts", "releases/v2/app.dmg"));
      expect(untypedUrl.searchParams.get("X-Amz-Expires")).toBe("300");
      expect(untypedUrl.searchParams.get("X-Amz-SignedHeaders")).toBe("host");

      await expect(
        r2.presignPut("app-artifacts", "releases/v2/app.dmg", {expiresInSeconds: 0}),
      ).rejects.toThrow(CloudflareR2ValidationError);
      await expect(
        r2.presignPut("app-artifacts", "releases/v2/app.dmg", {expiresInSeconds: 604801}),
      ).rejects.toThrow(CloudflareR2ValidationError);
    });

    it("should generate presigned GET URLs with sanitized Content-Disposition and responseContentType", async () => {
      const r2 = new R2Client(createLogHandlerMock(), [makeProvider({default: baseConfig})]);

      const url = await r2.presignGet("app-artifacts", "releases/v2/app.dmg", {
        expiresInSeconds: 1800,
        downloadFileName: '../My "App"\r\nX-Bad: 1.dmg',
        responseContentType: "application/x-apple-diskimage",
      });

      const parsed = new URL(url);
      expect(parsed.searchParams.get("X-Amz-Expires")).toBe("1800");
      expect(parsed.searchParams.get("response-content-type")).toBe("application/x-apple-diskimage");
      const disposition = parsed.searchParams.get("response-content-disposition");
      expect(disposition).toBe('attachment; filename=".._My AppX-Bad: 1.dmg"');
      expect(disposition).not.toMatch(/[\r\n]/);

      const plainUrl = await r2.presignGet("app-artifacts", "releases/v2/app.dmg");
      const parsedPlain = new URL(plainUrl);
      expect(parsedPlain.searchParams.get("X-Amz-Expires")).toBe("300");
      expect(parsedPlain.searchParams.has("response-content-disposition")).toBe(false);

      await expect(
        r2.presignGet("app-artifacts", "releases/v2/app.dmg", {expiresInSeconds: 604801}),
      ).rejects.toThrow(CloudflareR2ValidationError);
    });

    it("should join publicBaseUrl cleanly without double slashes", () => {
      const r2 = new R2Client(createLogHandlerMock(), [
        makeProvider({
          default: baseConfig,
          privateOnly: {
            instanceName: "privateOnly",
            accountId: "acct-priv",
            accessKeyId: "ak",
            secretAccessKey: "sk",
          },
        }),
      ]);

      expect(r2.getPublicUrl("/releases/app.dmg")).toBe("https://cdn.example.com/releases/app.dmg");
      expect(r2.getPublicUrl("releases/app.dmg")).toBe("https://cdn.example.com/releases/app.dmg");
      expect(() => r2.getPublicUrl("secret.bin", "privateOnly")).toThrow(CloudflareR2ConfigError);
    });
  });

  describe("multipart upload lifecycle", () => {
    it("should create, presignUploadParts, complete (sorting parts ascending without mutating input), and abort", async () => {
      const send = jest.fn();
      const {client} = createMockedSendClient(send);

      // 1. createMultipartUpload
      send.mockResolvedValueOnce({UploadId: "upload-xyz-123"});
      const uploadId = await client.createMultipartUpload("app-artifacts", "big/installer.pkg", {
        contentType: "application/octet-stream",
        metadata: {release: "2.0.0"},
      });
      expect(uploadId).toBe("upload-xyz-123");
      const createCmd: CreateMultipartUploadCommand = send.mock.calls[0][0];
      expect(createCmd).toBeInstanceOf(CreateMultipartUploadCommand);
      expect(createCmd.input).toEqual({
        Bucket: "app-artifacts",
        Key: "big/installer.pkg",
        ContentType: "application/octet-stream",
        ContentEncoding: undefined,
        CacheControl: undefined,
        Metadata: {release: "2.0.0"},
      });

      // Missing UploadId throws CloudflareR2RequestError
      send.mockResolvedValueOnce({});
      await expect(client.createMultipartUpload("app-artifacts", "big/installer.pkg")).rejects.toThrow(
        CloudflareR2RequestError,
      );

      // 2. presignUploadParts (real signing on real S3Client to verify partNumber, uploadId, and no CRC32 params)
      const realR2 = new R2Client(createLogHandlerMock(), [makeProvider({default: baseConfig})]);
      const partUrls = await realR2.presignUploadParts(
        "app-artifacts",
        "big/installer.pkg",
        uploadId,
        [3, 1, 2, 1],
        {expiresInSeconds: 3600},
      );
      expect(Object.keys(partUrls).sort()).toEqual(["1", "2", "3"]);
      for (const partNum of ["1", "2", "3"]) {
        const parsed = new URL(partUrls[partNum]);
        expect(parsed.searchParams.get("partNumber")).toBe(partNum);
        expect(parsed.searchParams.get("uploadId")).toBe(uploadId);
        expect(parsed.searchParams.get("X-Amz-Expires")).toBe("3600");
        expect(parsed.searchParams.has("x-amz-checksum-crc32")).toBe(false);
        expect(parsed.searchParams.has("x-amz-sdk-checksum-algorithm")).toBe(false);
      }

      expect(await realR2.presignUploadParts("app-artifacts", "big/installer.pkg", uploadId, [])).toEqual({});

      await expect(
        realR2.presignUploadParts("app-artifacts", "big/installer.pkg", uploadId, [0]),
      ).rejects.toThrow(CloudflareR2ValidationError);
      await expect(
        realR2.presignUploadParts("app-artifacts", "big/installer.pkg", uploadId, [10001]),
      ).rejects.toThrow(CloudflareR2ValidationError);
      await expect(
        realR2.presignUploadParts("app-artifacts", "big/installer.pkg", uploadId, [1], {expiresInSeconds: 700000}),
      ).rejects.toThrow(CloudflareR2ValidationError);

      // 3. completeMultipartUpload (unsorted input must be sorted ascending without mutating caller array)
      send.mockResolvedValueOnce({});
      const unsortedParts = [
        {partNumber: 3, etag: '"etag-3"'},
        {partNumber: 1, etag: '"etag-1"'},
        {partNumber: 2, etag: '"etag-2"'},
      ];
      await client.completeMultipartUpload("app-artifacts", "big/installer.pkg", uploadId, unsortedParts);

      // Original array order untouched
      expect(unsortedParts.map((p) => p.partNumber)).toEqual([3, 1, 2]);

      const completeCmd: CompleteMultipartUploadCommand = send.mock.calls[2][0];
      expect(completeCmd).toBeInstanceOf(CompleteMultipartUploadCommand);
      expect(completeCmd.input).toEqual({
        Bucket: "app-artifacts",
        Key: "big/installer.pkg",
        UploadId: uploadId,
        MultipartUpload: {
          Parts: [
            {PartNumber: 1, ETag: '"etag-1"'},
            {PartNumber: 2, ETag: '"etag-2"'},
            {PartNumber: 3, ETag: '"etag-3"'},
          ],
        },
      });

      // Validation errors on completeMultipartUpload
      await expect(client.completeMultipartUpload("app-artifacts", "k", uploadId, [])).rejects.toThrow(
        CloudflareR2ValidationError,
      );
      await expect(
        client.completeMultipartUpload("app-artifacts", "k", uploadId, [
          {partNumber: 1, etag: '"a"'},
          {partNumber: 1, etag: '"b"'},
        ]),
      ).rejects.toThrow(CloudflareR2ValidationError);
      await expect(
        client.completeMultipartUpload("app-artifacts", "k", uploadId, [{partNumber: 1, etag: ""}]),
      ).rejects.toThrow(CloudflareR2ValidationError);

      // 4. abortMultipartUpload
      send.mockResolvedValueOnce({});
      await client.abortMultipartUpload("app-artifacts", "big/installer.pkg", uploadId);
      const abortCmd: AbortMultipartUploadCommand = send.mock.calls[3][0];
      expect(abortCmd).toBeInstanceOf(AbortMultipartUploadCommand);
      expect(abortCmd.input).toEqual({
        Bucket: "app-artifacts",
        Key: "big/installer.pkg",
        UploadId: uploadId,
      });

      await expect(client.abortMultipartUpload("app-artifacts", "big/installer.pkg", "  ")).rejects.toThrow(
        CloudflareR2ValidationError,
      );
    });
  });
});
