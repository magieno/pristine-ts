/**
 * Normalized metadata returned by `headObject`.
 */
export interface R2HeadObjectResult {
  sizeBytes: number;
  contentType?: string;
  etag?: string;
  lastModified?: Date;
  metadata?: Record<string, string>;
}

/**
 * A completed multipart upload part submitted to `completeMultipartUpload`.
 */
export interface R2CompletedPart {
  partNumber: number;
  etag: string;
}
