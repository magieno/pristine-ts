import {
  GetObjectCommandOutput,
  ListObjectsV2CommandOutput,
  S3Client as AWSS3Client,
} from "@aws-sdk/client-s3";
import {Readable} from "stream";
import {
  R2CreateMultipartUploadOptions,
  R2ListObjectsOptions,
  R2PresignGetOptions,
  R2PresignPutOptions,
  R2PresignUploadPartsOptions,
  R2RequestOptions,
  R2UploadBody,
  R2UploadOptions,
} from "./r2-options.interface";
import {R2CompletedPart, R2HeadObjectResult} from "./r2-results.interface";

/**
 * Cloudflare R2 client surface bound to a single configured R2 instance (obtained via
 * `R2ClientInterface.forInstance(instanceName)`).
 */
export interface R2InstanceClientInterface {
  /**
   * Returns the underlying configured `@aws-sdk/client-s3` client for this instance.
   */
  getClient(): AWSS3Client;

  /**
   * Returns the configured `defaultBucket` for this instance, if any.
   */
  getDefaultBucket(): string | undefined;

  /**
   * Retrieves an object and its metadata from R2.
   */
  get(bucket: string, key: string, options?: R2RequestOptions): Promise<GetObjectCommandOutput>;

  /**
   * Retrieves an object's body as an `ArrayBuffer`.
   */
  getObjectBodyAsArrayBuffer(bucket: string, key: string, options?: R2RequestOptions): Promise<ArrayBuffer>;

  /**
   * Downloads an object's body stream from R2.
   */
  download(bucket: string, key: string, options?: R2RequestOptions): Promise<Readable | ReadableStream | Blob>;

  /**
   * Uploads an object to R2.
   */
  upload(bucket: string, key: string, body: R2UploadBody, options?: R2UploadOptions): Promise<void>;

  /**
   * Retrieves object metadata via `HeadObject`, returning `null` if the object does not exist (404).
   */
  headObject(bucket: string, key: string, options?: R2RequestOptions): Promise<R2HeadObjectResult | null>;

  /**
   * Deletes a single object from R2.
   */
  deleteObject(bucket: string, key: string, options?: R2RequestOptions): Promise<void>;

  /**
   * Deletes multiple objects from R2, deduplicating keys and chunking into batches of 1,000
   * with `Quiet: true`.
   */
  deleteObjects(bucket: string, keys: string[], options?: R2RequestOptions): Promise<void>;

  /**
   * Lists objects in an R2 bucket using `ListObjectsV2`.
   */
  listObjects(bucket: string, options?: R2ListObjectsOptions): Promise<ListObjectsV2CommandOutput>;

  /**
   * Generates a SigV4 presigned PUT URL for uploading an object directly to R2.
   */
  presignPut(bucket: string, key: string, options?: R2PresignPutOptions): Promise<string>;

  /**
   * Generates a SigV4 presigned GET URL for downloading an object from R2.
   */
  presignGet(bucket: string, key: string, options?: R2PresignGetOptions): Promise<string>;

  /**
   * Builds a public URL for `key` using this instance's configured `publicBaseUrl`.
   */
  getPublicUrl(key: string): string;

  /**
   * Initiates a multipart upload and returns the R2 `uploadId`.
   */
  createMultipartUpload(bucket: string, key: string, options?: R2CreateMultipartUploadOptions): Promise<string>;

  /**
   * Generates SigV4 presigned `UploadPart` URLs keyed by part number string (`"1"`, `"2"`, ...).
   */
  presignUploadParts(
    bucket: string,
    key: string,
    uploadId: string,
    partNumbers: number[],
    options?: R2PresignUploadPartsOptions,
  ): Promise<Record<string, string>>;

  /**
   * Completes a multipart upload, sorting parts by `partNumber` ascending before sending.
   */
  completeMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    parts: R2CompletedPart[],
    options?: R2RequestOptions,
  ): Promise<void>;

  /**
   * Aborts an in-progress multipart upload and frees uploaded part storage.
   */
  abortMultipartUpload(bucket: string, key: string, uploadId: string, options?: R2RequestOptions): Promise<void>;
}
