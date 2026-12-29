import {
  GetObjectCommandOutput,
  ListObjectsV2CommandOutput,
  S3Client as AWSS3Client,
} from "@aws-sdk/client-s3";
import {Readable} from "stream";
import {R2ClientInterface} from "../interfaces/r2-client.interface";
import {R2InstanceClientInterface} from "../interfaces/r2-instance-client.interface";
import {
  R2CreateMultipartUploadOptions,
  R2ListObjectsOptions,
  R2PresignGetOptions,
  R2PresignPutOptions,
  R2PresignUploadPartsOptions,
  R2RequestOptions,
  R2UploadBody,
  R2UploadOptions,
} from "../interfaces/r2-options.interface";
import {R2CompletedPart, R2HeadObjectResult} from "../interfaces/r2-results.interface";

/**
 * Immutable R2 client view permanently bound to a single named R2 instance.
 *
 * Obtained via `r2Client.forInstance("artifacts")`, eliminating the need to pass
 * `instanceName` on every call while delegating all operations to the parent `R2Client`.
 */
export class R2InstanceClient implements R2InstanceClientInterface {
  public constructor(
    private readonly client: R2ClientInterface,
    public readonly instanceName: string,
  ) {
  }

  public getClient(): AWSS3Client {
    return this.client.getClient(this.instanceName);
  }

  public getDefaultBucket(): string | undefined {
    return this.client.getDefaultBucket(this.instanceName);
  }

  public get(bucket: string, key: string, options?: R2RequestOptions): Promise<GetObjectCommandOutput> {
    return this.client.get(bucket, key, {...options, instanceName: this.instanceName});
  }

  public getObjectBodyAsArrayBuffer(bucket: string, key: string, options?: R2RequestOptions): Promise<ArrayBuffer> {
    return this.client.getObjectBodyAsArrayBuffer(bucket, key, {...options, instanceName: this.instanceName});
  }

  public download(bucket: string, key: string, options?: R2RequestOptions): Promise<Readable | ReadableStream | Blob> {
    return this.client.download(bucket, key, {...options, instanceName: this.instanceName});
  }

  public upload(bucket: string, key: string, body: R2UploadBody, options?: R2UploadOptions): Promise<void> {
    return this.client.upload(bucket, key, body, {...options, instanceName: this.instanceName});
  }

  public headObject(bucket: string, key: string, options?: R2RequestOptions): Promise<R2HeadObjectResult | null> {
    return this.client.headObject(bucket, key, {...options, instanceName: this.instanceName});
  }

  public deleteObject(bucket: string, key: string, options?: R2RequestOptions): Promise<void> {
    return this.client.deleteObject(bucket, key, {...options, instanceName: this.instanceName});
  }

  public deleteObjects(bucket: string, keys: string[], options?: R2RequestOptions): Promise<void> {
    return this.client.deleteObjects(bucket, keys, {...options, instanceName: this.instanceName});
  }

  public listObjects(bucket: string, options?: R2ListObjectsOptions): Promise<ListObjectsV2CommandOutput> {
    return this.client.listObjects(bucket, {...options, instanceName: this.instanceName});
  }

  public presignPut(bucket: string, key: string, options?: R2PresignPutOptions): Promise<string> {
    return this.client.presignPut(bucket, key, {...options, instanceName: this.instanceName});
  }

  public presignGet(bucket: string, key: string, options?: R2PresignGetOptions): Promise<string> {
    return this.client.presignGet(bucket, key, {...options, instanceName: this.instanceName});
  }

  public getPublicUrl(key: string): string {
    return this.client.getPublicUrl(key, this.instanceName);
  }

  public createMultipartUpload(
    bucket: string,
    key: string,
    options?: R2CreateMultipartUploadOptions,
  ): Promise<string> {
    return this.client.createMultipartUpload(bucket, key, {...options, instanceName: this.instanceName});
  }

  public presignUploadParts(
    bucket: string,
    key: string,
    uploadId: string,
    partNumbers: number[],
    options?: R2PresignUploadPartsOptions,
  ): Promise<Record<string, string>> {
    return this.client.presignUploadParts(bucket, key, uploadId, partNumbers, {
      ...options,
      instanceName: this.instanceName,
    });
  }

  public completeMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    parts: R2CompletedPart[],
    options?: R2RequestOptions,
  ): Promise<void> {
    return this.client.completeMultipartUpload(bucket, key, uploadId, parts, {
      ...options,
      instanceName: this.instanceName,
    });
  }

  public abortMultipartUpload(
    bucket: string,
    key: string,
    uploadId: string,
    options?: R2RequestOptions,
  ): Promise<void> {
    return this.client.abortMultipartUpload(bucket, key, uploadId, {...options, instanceName: this.instanceName});
  }
}
