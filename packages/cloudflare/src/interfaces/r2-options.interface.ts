import {Readable} from "stream";

/**
 * Supported payload body types for uploading objects to Cloudflare R2.
 */
export type R2UploadBody = string | Buffer | Uint8Array | Readable;

/**
 * Low-level HTTP/SDK request options forwarded to `@aws-sdk/client-s3`.
 */
export interface R2RequestOptions {
  /**
   * Optional request timeout in milliseconds.
   */
  requestTimeout?: number;

  /**
   * Optional AbortSignal for cancelling an in-flight request.
   */
  abortSignal?: AbortSignal;
}

/**
 * Optional named-instance selector available on top-level `R2ClientInterface` calls.
 */
export interface R2InstanceOption {
  /**
   * Named R2 instance to target (defaults to `"default"`).
   */
  instanceName?: string;
}

/**
 * Options for uploading an object to R2.
 */
export interface R2UploadOptions extends R2RequestOptions {
  contentType?: string;
  contentEncoding?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

/**
 * Options for listing objects in an R2 bucket.
 */
export interface R2ListObjectsOptions extends R2RequestOptions {
  prefix?: string;
  delimiter?: string;
  continuationToken?: string;
  maxKeys?: number;
}

/**
 * Options for generating a presigned PUT URL.
 */
export interface R2PresignPutOptions {
  contentType?: string;
  contentEncoding?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  expiresInSeconds?: number;
}

/**
 * Options for generating a presigned GET URL.
 */
export interface R2PresignGetOptions {
  expiresInSeconds?: number;
  downloadFileName?: string;
  responseContentType?: string;
}

/**
 * Options for initiating a multipart upload in R2.
 */
export interface R2CreateMultipartUploadOptions extends R2RequestOptions {
  contentType?: string;
  contentEncoding?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

/**
 * Options for presigning multipart upload part URLs.
 */
export interface R2PresignUploadPartsOptions {
  expiresInSeconds?: number;
}

export type R2ClientRequestOptions = R2RequestOptions & R2InstanceOption;
export type R2ClientUploadOptions = R2UploadOptions & R2InstanceOption;
export type R2ClientListObjectsOptions = R2ListObjectsOptions & R2InstanceOption;
export type R2ClientPresignPutOptions = R2PresignPutOptions & R2InstanceOption;
export type R2ClientPresignGetOptions = R2PresignGetOptions & R2InstanceOption;
export type R2ClientCreateMultipartUploadOptions = R2CreateMultipartUploadOptions & R2InstanceOption;
export type R2ClientPresignUploadPartsOptions = R2PresignUploadPartsOptions & R2InstanceOption;
