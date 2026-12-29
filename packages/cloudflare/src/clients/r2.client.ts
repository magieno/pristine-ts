import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  CreateMultipartUploadCommandOutput,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  DeleteObjectsCommandOutput,
  GetObjectCommand,
  GetObjectCommandOutput,
  HeadObjectCommand,
  HeadObjectCommandOutput,
  ListObjectsV2Command,
  ListObjectsV2CommandOutput,
  PutObjectCommand,
  S3Client as AWSS3Client,
  S3ClientConfig,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import {getSignedUrl} from "@aws-sdk/s3-request-presigner";
import {moduleScoped, tag, traced} from "@pristine-ts/common";
import {LogHandlerInterface} from "@pristine-ts/logging";
import {Readable} from "stream";
import {inject, injectable, injectAll} from "tsyringe";
import {CloudflareModuleKeyname} from "../cloudflare.module.keyname";
import {DEFAULT_R2_INSTANCE_NAME, R2ClientToken, R2ConfigProviderToken} from "../cloudflare.tokens";
import {DefaultR2ConfigProvider} from "../config-providers/default-r2.config-provider";
import {R2Config} from "../configs/r2.config";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {CloudflareR2RequestError} from "../errors/r2-request.error";
import {CloudflareR2ValidationError} from "../errors/r2-validation.error";
import {R2ClientInterface} from "../interfaces/r2-client.interface";
import {R2ConfigProviderInterface} from "../interfaces/r2-config-provider.interface";
import {R2InstanceClientInterface} from "../interfaces/r2-instance-client.interface";
import {
  R2ClientCreateMultipartUploadOptions,
  R2ClientListObjectsOptions,
  R2ClientPresignGetOptions,
  R2ClientPresignPutOptions,
  R2ClientPresignUploadPartsOptions,
  R2ClientRequestOptions,
  R2ClientUploadOptions,
  R2RequestOptions,
  R2UploadBody,
} from "../interfaces/r2-options.interface";
import {R2CompletedPart, R2HeadObjectResult} from "../interfaces/r2-results.interface";
import {R2BodyUtils} from "../utils/r2-body.utils";
import {R2EndpointUtils} from "../utils/r2-endpoint.utils";
import {R2ErrorUtils} from "../utils/r2-error.utils";
import {R2PresignUtils} from "../utils/r2-presign.utils";
import {R2InstanceClient} from "./r2-instance.client";

/**
 * First-class Cloudflare R2 object storage client wrapping `@aws-sdk/client-s3` and
 * `@aws-sdk/s3-request-presigner`.
 *
 * Supports both default single-instance module configuration and multi-instance / multi-bucket
 * setups via `R2ConfigProviderInterface` and `forInstance(instanceName)`.
 *
 * Registered under the `"R2ClientInterface"` DI tag when `CloudflareModule` is imported.
 */
@tag(R2ClientToken)
@moduleScoped(CloudflareModuleKeyname)
@injectable()
export class R2Client implements R2ClientInterface {
  public static readonly MAX_DELETE_OBJECTS_BATCH_SIZE = 1000;

  private readonly clients: Map<string, AWSS3Client> = new Map<string, AWSS3Client>();
  private readonly instanceClients: Map<string, R2InstanceClientInterface> = new Map<string, R2InstanceClientInterface>();
  private readonly providers: R2ConfigProviderInterface[];

  public constructor(
    @inject("LogHandlerInterface") private readonly logHandler: LogHandlerInterface,
    @injectAll(R2ConfigProviderToken, {isOptional: true}) configProviders: R2ConfigProviderInterface[] = [],
  ) {
    this.providers = configProviders ?? [];
  }

  /**
   * Returns a client view permanently bound to `instanceName`. Validates immediately that a
   * configuration exists for `instanceName`.
   */
  public forInstance(instanceName: string): R2InstanceClientInterface {
    const resolvedName = this.normalizeInstanceName(instanceName);
    this.resolveConfig(resolvedName);

    const existing = this.instanceClients.get(resolvedName);
    if (existing !== undefined) {
      return existing;
    }

    const bound = new R2InstanceClient(this, resolvedName);
    this.instanceClients.set(resolvedName, bound);
    return bound;
  }

  /**
   * Returns a cached, R2-compatible `AWSS3Client` for `instanceName` (or the default instance).
   */
  public getClient(instanceName?: string): AWSS3Client {
    const resolvedName = this.normalizeInstanceName(instanceName);
    const existing = this.clients.get(resolvedName);
    if (existing !== undefined) {
      return existing;
    }

    const config = this.resolveConfig(resolvedName);
    const accessKeyId = config.accessKeyId?.trim();
    const secretAccessKey = config.secretAccessKey?.trim();

    if (!accessKeyId || !secretAccessKey) {
      throw new CloudflareR2ConfigError(
        `Cloudflare R2 instance '${resolvedName}' requires both 'accessKeyId' and 'secretAccessKey'.`,
        CloudflareErrorCode.R2ConfigInvalid,
        {instanceName: resolvedName},
      );
    }

    const endpoint = R2EndpointUtils.resolveEndpoint(config);
    const region = R2EndpointUtils.resolveRegion(config);

    // Disable automatic CRC32 checksums unless explicitly required by the operation.
    // Newer @aws-sdk/client-s3 versions otherwise inject checksum query parameters into
    // presigned PUT URLs, causing direct browser/curl/Node uploads to Cloudflare R2 to fail.
    const clientConfig: S3ClientConfig = {
      region,
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      ...(config.forcePathStyle !== undefined ? {forcePathStyle: config.forcePathStyle} : {}),
    };

    const client = new AWSS3Client(clientConfig);
    this.clients.set(resolvedName, client);

    this.logHandler.debug("R2Client: Initialized Cloudflare R2 S3 client.", {
      extra: {
        instanceName: resolvedName,
        endpoint,
        region,
      },
    });

    return client;
  }

  /**
   * Returns the configured `defaultBucket` for `instanceName` (or the default instance).
   */
  public getDefaultBucket(instanceName?: string): string | undefined {
    const config = this.resolveConfig(instanceName);
    const bucket = config.defaultBucket?.trim();
    return bucket && bucket.length > 0 ? bucket : undefined;
  }

  @traced()
  public async get(
    bucket: string,
    key: string,
    options?: R2ClientRequestOptions,
  ): Promise<GetObjectCommandOutput> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    this.logHandler.debug("R2Client: Getting object from R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
      },
    });

    const command = new GetObjectCommand({
      Bucket: resolvedBucket,
      Key: key,
    });

    try {
      return await this.sendCommand(this.getClient(options?.instanceName), command, options);
    } catch (error) {
      this.logHandler.error("R2Client: Error getting object from R2.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async getObjectBodyAsArrayBuffer(
    bucket: string,
    key: string,
    options?: R2ClientRequestOptions,
  ): Promise<ArrayBuffer> {
    const response = await this.get(bucket, key, options);
    try {
      return await R2BodyUtils.toArrayBuffer(response.Body);
    } catch (error) {
      this.logHandler.error("R2Client: Error reading object body as ArrayBuffer.", {
        extra: {error, bucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async download(
    bucket: string,
    key: string,
    options?: R2ClientRequestOptions,
  ): Promise<Readable | ReadableStream | Blob> {
    const response = await this.get(bucket, key, options);
    return response.Body as Readable | ReadableStream | Blob;
  }

  @traced()
  public async upload(
    bucket: string,
    key: string,
    body: R2UploadBody,
    options?: R2ClientUploadOptions,
  ): Promise<void> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    this.logHandler.debug("R2Client: Uploading object to R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        contentType: options?.contentType,
        contentEncoding: options?.contentEncoding,
        cacheControl: options?.cacheControl,
      },
    });

    const command = new PutObjectCommand({
      Bucket: resolvedBucket,
      Key: key,
      Body: body,
      ContentType: options?.contentType,
      ContentEncoding: options?.contentEncoding,
      CacheControl: options?.cacheControl,
      Metadata: options?.metadata,
    });

    try {
      await this.sendCommand(this.getClient(options?.instanceName), command, options);
    } catch (error) {
      this.logHandler.error("R2Client: Error uploading object to R2.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async headObject(
    bucket: string,
    key: string,
    options?: R2ClientRequestOptions,
  ): Promise<R2HeadObjectResult | null> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    this.logHandler.debug("R2Client: Checking object metadata in R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
      },
    });

    const command = new HeadObjectCommand({
      Bucket: resolvedBucket,
      Key: key,
    });

    try {
      const response = await this.sendCommand<HeadObjectCommandOutput>(this.getClient(options?.instanceName), command, options);
      return {
        sizeBytes: response.ContentLength ?? 0,
        contentType: response.ContentType,
        etag: response.ETag,
        lastModified: response.LastModified,
        metadata: response.Metadata,
      };
    } catch (error) {
      if (R2ErrorUtils.isNotFoundError(error)) {
        return null;
      }

      this.logHandler.error("R2Client: Error executing HeadObject in R2.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async deleteObject(
    bucket: string,
    key: string,
    options?: R2ClientRequestOptions,
  ): Promise<void> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    this.logHandler.debug("R2Client: Deleting object from R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
      },
    });

    const command = new DeleteObjectCommand({
      Bucket: resolvedBucket,
      Key: key,
    });

    try {
      await this.sendCommand(this.getClient(options?.instanceName), command, options);
    } catch (error) {
      this.logHandler.error("R2Client: Error deleting object from R2.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async deleteObjects(
    bucket: string,
    keys: string[],
    options?: R2ClientRequestOptions,
  ): Promise<void> {
    const uniqueKeys = Array.from(new Set(keys));
    if (uniqueKeys.length === 0) {
      return;
    }

    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    const client = this.getClient(options?.instanceName);

    this.logHandler.debug("R2Client: Batch-deleting objects from R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        totalUniqueKeys: uniqueKeys.length,
      },
    });

    for (let offset = 0; offset < uniqueKeys.length; offset += R2Client.MAX_DELETE_OBJECTS_BATCH_SIZE) {
      const batch = uniqueKeys.slice(offset, offset + R2Client.MAX_DELETE_OBJECTS_BATCH_SIZE);
      const command = new DeleteObjectsCommand({
        Bucket: resolvedBucket,
        Delete: {
          Objects: batch.map((key) => ({Key: key})),
          Quiet: true,
        },
      });

      try {
        const response = await this.sendCommand<DeleteObjectsCommandOutput>(client, command, options);
        if (response?.Errors && response.Errors.length > 0) {
          throw new CloudflareR2RequestError(
            "DeleteObjects",
            `Cloudflare R2 DeleteObjects reported ${response.Errors.length} error(s) in bucket '${resolvedBucket}'.`,
            undefined,
            {
              bucket: resolvedBucket,
              errors: response.Errors.map((item) => ({
                key: item.Key,
                code: item.Code,
                message: item.Message,
              })),
            },
          );
        }
      } catch (error) {
        this.logHandler.error("R2Client: Error batch-deleting objects from R2.", {
          extra: {error, bucket: resolvedBucket, batchSize: batch.length},
        });
        throw error;
      }
    }
  }

  @traced()
  public async listObjects(
    bucket: string,
    options?: R2ClientListObjectsOptions,
  ): Promise<ListObjectsV2CommandOutput> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    this.logHandler.debug("R2Client: Listing objects in R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        prefix: options?.prefix,
        delimiter: options?.delimiter,
        continuationToken: options?.continuationToken,
        maxKeys: options?.maxKeys,
      },
    });

    const command = new ListObjectsV2Command({
      Bucket: resolvedBucket,
      Prefix: options?.prefix,
      Delimiter: options?.delimiter,
      ContinuationToken: options?.continuationToken,
      MaxKeys: options?.maxKeys,
    });

    try {
      return await this.sendCommand(this.getClient(options?.instanceName), command, options);
    } catch (error) {
      this.logHandler.error("R2Client: Error listing objects in R2.", {
        extra: {error, bucket: resolvedBucket, prefix: options?.prefix},
      });
      throw error;
    }
  }

  @traced()
  public async presignPut(
    bucket: string,
    key: string,
    options?: R2ClientPresignPutOptions,
  ): Promise<string> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    const expiresIn = R2PresignUtils.validateExpiresInSeconds(options?.expiresInSeconds);

    this.logHandler.debug("R2Client: Generating presigned PUT URL.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        contentType: options?.contentType,
        expiresInSeconds: expiresIn,
      },
    });

    const command = new PutObjectCommand({
      Bucket: resolvedBucket,
      Key: key,
      ContentType: options?.contentType,
      ContentEncoding: options?.contentEncoding,
      CacheControl: options?.cacheControl,
      Metadata: options?.metadata,
    });

    // `@aws-sdk/s3-request-presigner` adds `content-type` to `unsignableHeaders` by default,
    // which would silently ignore `PutObjectCommand.ContentType` during signing. Explicitly
    // include it in `signableHeaders` when the caller specifies `contentType` so R2 enforces it.
    const signOptions = options?.contentType
      ? {expiresIn, signableHeaders: new Set(["content-type"])}
      : {expiresIn};

    try {
      return await getSignedUrl(this.getClient(options?.instanceName), command, signOptions);
    } catch (error) {
      this.logHandler.error("R2Client: Error generating presigned PUT URL.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async presignGet(
    bucket: string,
    key: string,
    options?: R2ClientPresignGetOptions,
  ): Promise<string> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    const expiresIn = R2PresignUtils.validateExpiresInSeconds(options?.expiresInSeconds);
    const responseContentDisposition = options?.downloadFileName
      ? R2PresignUtils.formatContentDisposition(options.downloadFileName)
      : undefined;

    this.logHandler.debug("R2Client: Generating presigned GET URL.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        expiresInSeconds: expiresIn,
        hasDownloadFileName: Boolean(options?.downloadFileName),
        responseContentType: options?.responseContentType,
      },
    });

    const command = new GetObjectCommand({
      Bucket: resolvedBucket,
      Key: key,
      ResponseContentDisposition: responseContentDisposition,
      ResponseContentType: options?.responseContentType,
    });

    try {
      return await getSignedUrl(this.getClient(options?.instanceName), command, {expiresIn});
    } catch (error) {
      this.logHandler.error("R2Client: Error generating presigned GET URL.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  public getPublicUrl(key: string, instanceName?: string): string {
    const resolvedName = this.normalizeInstanceName(instanceName);
    const config = this.resolveConfig(resolvedName);

    if (!config.publicBaseUrl?.trim()) {
      throw new CloudflareR2ConfigError(
        `Cloudflare R2 instance '${resolvedName}' does not have 'publicBaseUrl' configured.`,
        CloudflareErrorCode.R2ConfigInvalid,
        {instanceName: resolvedName},
      );
    }

    return R2EndpointUtils.joinPublicUrl(config.publicBaseUrl, key);
  }

  @traced()
  public async createMultipartUpload(
    bucket: string,
    key: string,
    options?: R2ClientCreateMultipartUploadOptions,
  ): Promise<string> {
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    this.logHandler.debug("R2Client: Creating multipart upload in R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        contentType: options?.contentType,
      },
    });

    const command = new CreateMultipartUploadCommand({
      Bucket: resolvedBucket,
      Key: key,
      ContentType: options?.contentType,
      ContentEncoding: options?.contentEncoding,
      CacheControl: options?.cacheControl,
      Metadata: options?.metadata,
    });

    try {
      const response = await this.sendCommand<CreateMultipartUploadCommandOutput>(this.getClient(options?.instanceName), command, options);
      if (!response.UploadId) {
        throw new CloudflareR2RequestError(
          "CreateMultipartUpload",
          `Cloudflare R2 did not return an UploadId for '${resolvedBucket}/${key}'.`,
          undefined,
          {bucket: resolvedBucket, key},
        );
      }
      return response.UploadId;
    } catch (error) {
      this.logHandler.error("R2Client: Error creating multipart upload in R2.", {
        extra: {error, bucket: resolvedBucket, key},
      });
      throw error;
    }
  }

  @traced()
  public async presignUploadParts(
    bucket: string,
    key: string,
    uploadId: string,
    partNumbers: number[],
    options?: R2ClientPresignUploadPartsOptions,
  ): Promise<Record<string, string>> {
    this.assertUploadId(uploadId);
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);
    const expiresIn = R2PresignUtils.validateExpiresInSeconds(options?.expiresInSeconds);

    const uniquePartNumbers = Array.from(new Set(partNumbers.map((part) => R2PresignUtils.validatePartNumber(part))));
    if (uniquePartNumbers.length === 0) {
      return {};
    }

    this.logHandler.debug("R2Client: Generating presigned UploadPart URLs.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        uploadId,
        partCount: uniquePartNumbers.length,
        expiresInSeconds: expiresIn,
      },
    });

    const client = this.getClient(options?.instanceName);

    try {
      const entries = await Promise.all(
        uniquePartNumbers.map(async (partNumber): Promise<[string, string]> => {
          const command = new UploadPartCommand({
            Bucket: resolvedBucket,
            Key: key,
            UploadId: uploadId,
            PartNumber: partNumber,
          });
          const url = await getSignedUrl(client, command, {expiresIn});
          return [String(partNumber), url];
        }),
      );

      const result: Record<string, string> = {};
      for (const [partKey, url] of entries) {
        result[partKey] = url;
      }
      return result;
    } catch (error) {
      this.logHandler.error("R2Client: Error generating presigned UploadPart URLs.", {
        extra: {error, bucket: resolvedBucket, key, uploadId},
      });
      throw error;
    }
  }

  @traced()
  public async completeMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    parts: R2CompletedPart[],
    options?: R2ClientRequestOptions,
  ): Promise<void> {
    this.assertUploadId(uploadId);

    if (!Array.isArray(parts) || parts.length === 0) {
      throw new CloudflareR2ValidationError("At least one completed part is required to complete a multipart upload.");
    }

    const seenPartNumbers = new Set<number>();
    for (const part of parts) {
      const partNumber = R2PresignUtils.validatePartNumber(part.partNumber);
      if (seenPartNumbers.has(partNumber)) {
        throw new CloudflareR2ValidationError(
          `Duplicate multipart part number '${partNumber}'.`,
          {partNumber},
        );
      }
      seenPartNumbers.add(partNumber);

      if (!part.etag || part.etag.trim().length === 0) {
        throw new CloudflareR2ValidationError(
          `Multipart part '${partNumber}' is missing a non-empty etag.`,
          {partNumber},
        );
      }
    }

    const sortedParts = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);

    this.logHandler.debug("R2Client: Completing multipart upload in R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        uploadId,
        partCount: sortedParts.length,
      },
    });

    const command = new CompleteMultipartUploadCommand({
      Bucket: resolvedBucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: sortedParts.map((part) => ({
          PartNumber: part.partNumber,
          ETag: part.etag,
        })),
      },
    });

    try {
      await this.sendCommand(this.getClient(options?.instanceName), command, options);
    } catch (error) {
      this.logHandler.error("R2Client: Error completing multipart upload in R2.", {
        extra: {error, bucket: resolvedBucket, key, uploadId},
      });
      throw error;
    }
  }

  @traced()
  public async abortMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    options?: R2ClientRequestOptions,
  ): Promise<void> {
    this.assertUploadId(uploadId);
    const resolvedBucket = this.resolveBucket(bucket, options?.instanceName);

    this.logHandler.debug("R2Client: Aborting multipart upload in R2.", {
      extra: {
        instanceName: this.normalizeInstanceName(options?.instanceName),
        bucket: resolvedBucket,
        key,
        uploadId,
      },
    });

    const command = new AbortMultipartUploadCommand({
      Bucket: resolvedBucket,
      Key: key,
      UploadId: uploadId,
    });

    try {
      await this.sendCommand(this.getClient(options?.instanceName), command, options);
    } catch (error) {
      this.logHandler.error("R2Client: Error aborting multipart upload in R2.", {
        extra: {error, bucket: resolvedBucket, key, uploadId},
      });
      throw error;
    }
  }

  private resolveConfig(instanceName?: string): R2Config {
    const resolvedName = this.normalizeInstanceName(instanceName);

    // Check custom R2ConfigProviderInterface implementations before the built-in default
    // provider so application providers can cleanly override any instance (including "default").
    const customProviders = this.providers.filter((provider) => !(provider instanceof DefaultR2ConfigProvider));
    const defaultProviders = this.providers.filter((provider) => provider instanceof DefaultR2ConfigProvider);

    for (const provider of [...customProviders, ...defaultProviders]) {
      if (provider.supports(resolvedName)) {
        return provider.getR2Config(resolvedName);
      }
    }

    throw new CloudflareR2ConfigError(
      `The Cloudflare R2 configuration for instance '${resolvedName}' does not exist. Configure the module parameters (pristine.cloudflare.*) or register an R2Config / R2ConfigProviderInterface for '${resolvedName}'.`,
      CloudflareErrorCode.R2InstanceNotFound,
      {instanceName: resolvedName},
    );
  }

  private normalizeInstanceName(instanceName?: string): string {
    if (instanceName === undefined) {
      return DEFAULT_R2_INSTANCE_NAME;
    }

    const trimmed = instanceName.trim();
    if (trimmed.length === 0) {
      throw new CloudflareR2ConfigError(
        "Cloudflare R2 instanceName must be a non-empty string.",
        CloudflareErrorCode.R2ConfigInvalid,
      );
    }

    return trimmed;
  }

  private resolveBucket(bucket: string, instanceName?: string): string {
    const trimmed = bucket?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed;
    }

    const defaultBucket = this.getDefaultBucket(instanceName);
    if (defaultBucket) {
      return defaultBucket;
    }

    throw new CloudflareR2ConfigError(
      `No bucket name was provided and Cloudflare R2 instance '${this.normalizeInstanceName(instanceName)}' has no 'defaultBucket' configured.`,
      CloudflareErrorCode.R2ConfigInvalid,
      {instanceName: this.normalizeInstanceName(instanceName)},
    );
  }

  private assertUploadId(uploadId: string): void {
    if (!uploadId || uploadId.trim().length === 0) {
      throw new CloudflareR2ValidationError("Multipart uploadId must be a non-empty string.");
    }
  }

  private sendCommand<TOutput>(
    client: AWSS3Client,
    command: any,
    options?: R2RequestOptions,
  ): Promise<TOutput> {
    const sdkOptions: {abortSignal?: AbortSignal; requestTimeout?: number} = {};
    if (options?.abortSignal !== undefined) {
      sdkOptions.abortSignal = options.abortSignal;
    }
    if (options?.requestTimeout !== undefined) {
      sdkOptions.requestTimeout = options.requestTimeout;
    }

    if (Object.keys(sdkOptions).length > 0) {
      return client.send(command, sdkOptions as any) as Promise<TOutput>;
    }

    return client.send(command) as Promise<TOutput>;
  }
}
