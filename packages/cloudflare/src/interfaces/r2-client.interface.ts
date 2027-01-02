import {
  GetObjectCommandOutput,
  ListObjectsV2CommandOutput,
  S3Client as AWSS3Client,
} from "@aws-sdk/client-s3";
import {Readable} from "stream";
import {R2InstanceClientInterface} from "./r2-instance-client.interface";
import {
  R2ClientCreateMultipartUploadOptions,
  R2ClientListObjectsOptions,
  R2ClientPresignGetOptions,
  R2ClientPresignPutOptions,
  R2ClientPresignUploadPartsOptions,
  R2ClientRequestOptions,
  R2ClientUploadOptions,
  R2UploadBody,
} from "./r2-options.interface";
import {R2CompletedPart, R2HeadObjectResult} from "./r2-results.interface";

/**
 * Primary Cloudflare R2 client interface registered under the `"R2ClientInterface"` DI tag.
 *
 * Calls operate against the default R2 instance unless an `instanceName` is supplied or a
 * scoped client is obtained via `forInstance(instanceName)`.
 */
export interface R2ClientInterface extends R2InstanceClientInterface {
  /**
   * Returns a client surface permanently bound to the named R2 instance.
   */
  forInstance(instanceName: string): R2InstanceClientInterface;

  /**
   * Returns the underlying configured `@aws-sdk/client-s3` client for `instanceName`
   * (or the default instance when omitted).
   */
  getClient(instanceName?: string): AWSS3Client;

  /**
   * Returns the configured `defaultBucket` for `instanceName` (or the default instance).
   */
  getDefaultBucket(instanceName?: string): string | undefined;

  get(bucket: string, key: string, options?: R2ClientRequestOptions): Promise<GetObjectCommandOutput>;

  getObjectBodyAsArrayBuffer(bucket: string, key: string, options?: R2ClientRequestOptions): Promise<ArrayBuffer>;

  download(bucket: string, key: string, options?: R2ClientRequestOptions): Promise<Readable | ReadableStream | Blob>;

  upload(bucket: string, key: string, body: R2UploadBody, options?: R2ClientUploadOptions): Promise<void>;

  headObject(bucket: string, key: string, options?: R2ClientRequestOptions): Promise<R2HeadObjectResult | null>;

  deleteObject(bucket: string, key: string, options?: R2ClientRequestOptions): Promise<void>;

  deleteObjects(bucket: string, keys: string[], options?: R2ClientRequestOptions): Promise<void>;

  listObjects(bucket: string, options?: R2ClientListObjectsOptions): Promise<ListObjectsV2CommandOutput>;

  presignPut(bucket: string, key: string, options?: R2ClientPresignPutOptions): Promise<string>;

  presignGet(bucket: string, key: string, options?: R2ClientPresignGetOptions): Promise<string>;

  /**
   * Builds a public URL for `key` using `publicBaseUrl` from `instanceName` (or the default
   * instance when omitted), cleanly joining without double slashes.
   */
  getPublicUrl(key: string, instanceName?: string): string;

  createMultipartUpload(
    bucket: string,
    key: string,
    options?: R2ClientCreateMultipartUploadOptions,
  ): Promise<string>;

  presignUploadParts(
    bucket: string,
    key: string,
    uploadId: string,
    partNumbers: number[],
    options?: R2ClientPresignUploadPartsOptions,
  ): Promise<Record<string, string>>;

  completeMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    parts: R2CompletedPart[],
    options?: R2ClientRequestOptions,
  ): Promise<void>;

  abortMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    options?: R2ClientRequestOptions,
  ): Promise<void>;
}
