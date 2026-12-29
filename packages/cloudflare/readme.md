# `@pristine-ts/cloudflare`

Cloudflare integrations for Pristine-TS, featuring first-class **Cloudflare R2** object storage support (with single- and multi-instance configuration, SigV4 presigned URLs, multipart uploads, and zero-egress public URL generation).

## Installation

```bash
npm install @pristine-ts/cloudflare
```

## Quick Start (Default Single-Instance Configuration)

Import `CloudflareModule` into your application module and configure it via environment variables (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, and optionally `CLOUDFLARE_R2_DEFAULT_BUCKET`, `CLOUDFLARE_R2_JURISDICTION`, `CLOUDFLARE_R2_ENDPOINT`, `CLOUDFLARE_R2_PUBLIC_BASE_URL`), `pristine.config.ts`, or explicit configuration overrides passed to `kernel.start()`:

```ts
import {AppModuleInterface} from "@pristine-ts/common";
import {Kernel} from "@pristine-ts/core";
import {CloudflareConfigurationKeys, CloudflareModule, R2ClientInterface} from "@pristine-ts/cloudflare";
import {inject, injectable} from "tsyringe";

export const AppModule: AppModuleInterface = {
  keyname: "my.app",
  importModules: [CloudflareModule],
  importServices: [],
  providerRegistrations: [],
};

@injectable()
export class ArtifactService {
  constructor(
    @inject("R2ClientInterface") private readonly r2: R2ClientInterface,
  ) {}

  async publishArtifact(key: string, body: Buffer): Promise<string> {
    await this.r2.upload("app-artifacts", key, body, {
      contentType: "application/octet-stream",
      cacheControl: "public, max-age=31536000, immutable",
    });
    return this.r2.getPublicUrl(key);
  }
}

const kernel = new Kernel();
await kernel.start(AppModule, {
  [CloudflareConfigurationKeys.AccountId]: process.env.CLOUDFLARE_ACCOUNT_ID!,
  [CloudflareConfigurationKeys.R2AccessKeyId]: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID!,
  [CloudflareConfigurationKeys.R2SecretAccessKey]: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY!,
  [CloudflareConfigurationKeys.R2PublicBaseUrl]: "https://cdn.example.com",
});
```

## Multi-Instance / Multi-Bucket Configuration

To connect to multiple R2 accounts or buckets without mutating a shared client, implement `R2ConfigProviderInterface`, decorate it with `@tag("R2ConfigProviderInterface")` and `@injectable()`, and inject your configuration values via `@injectConfig(...)`:

```ts
import {injectConfig, tag} from "@pristine-ts/common";
import {R2Config, R2ConfigProviderInterface} from "@pristine-ts/cloudflare";
import {injectable} from "tsyringe";

@tag("R2ConfigProviderInterface")
@injectable()
export class AppR2ConfigProvider implements R2ConfigProviderInterface {
  constructor(
    @injectConfig("app.r2.accountId") private readonly accountId: string,
    @injectConfig("app.r2.artifacts.accessKeyId") private readonly artifactsAccessKeyId: string,
    @injectConfig("app.r2.artifacts.secretAccessKey") private readonly artifactsSecretAccessKey: string,
    @injectConfig("app.r2.backups.accessKeyId") private readonly backupsAccessKeyId: string,
    @injectConfig("app.r2.backups.secretAccessKey") private readonly backupsSecretAccessKey: string,
  ) {}

  supports(instanceName: string): boolean {
    return instanceName === "artifacts" || instanceName === "backups";
  }

  getR2Config(instanceName: string): R2Config {
    if (instanceName === "artifacts") {
      return {
        instanceName,
        accountId: this.accountId,
        accessKeyId: this.artifactsAccessKeyId,
        secretAccessKey: this.artifactsSecretAccessKey,
        defaultBucket: "app-artifacts",
        publicBaseUrl: "https://cdn.example.com",
      };
    }

    return {
      instanceName,
      accountId: this.accountId,
      accessKeyId: this.backupsAccessKeyId,
      secretAccessKey: this.backupsSecretAccessKey,
      jurisdiction: "eu",
      defaultBucket: "db-backups",
    };
  }
}
```

Then bind a scoped client via `forInstance(name)` so callers don't repeat `instanceName`:

```ts
const artifacts = this.r2.forInstance("artifacts");
const backups = this.r2.forInstance("backups");

await artifacts.upload("app-artifacts", "v1/app.dmg", data, {contentType: "application/octet-stream"});
const url = artifacts.getPublicUrl("v1/app.dmg");
```

## Configuration Keys

| Key | Parameter Name | Env Vars | Default |
| --- | --- | --- | --- |
| `CloudflareConfigurationKeys.AccountId` | `pristine.cloudflare.accountId` | `CLOUDFLARE_ACCOUNT_ID`, `PRISTINE_CLOUDFLARE_ACCOUNT_ID` | `""` |
| `CloudflareConfigurationKeys.R2AccessKeyId` | `pristine.cloudflare.r2.accessKeyId` | `CLOUDFLARE_R2_ACCESS_KEY_ID`, `PRISTINE_CLOUDFLARE_R2_ACCESS_KEY_ID` | `""` |
| `CloudflareConfigurationKeys.R2SecretAccessKey` | `pristine.cloudflare.r2.secretAccessKey` | `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `PRISTINE_CLOUDFLARE_R2_SECRET_ACCESS_KEY` | `""` |
| `CloudflareConfigurationKeys.R2DefaultBucket` | `pristine.cloudflare.r2.defaultBucket` | `CLOUDFLARE_R2_DEFAULT_BUCKET`, `PRISTINE_CLOUDFLARE_R2_DEFAULT_BUCKET` | `""` |
| `CloudflareConfigurationKeys.R2Jurisdiction` | `pristine.cloudflare.r2.jurisdiction` | `CLOUDFLARE_R2_JURISDICTION`, `PRISTINE_CLOUDFLARE_R2_JURISDICTION` | `"default"` |
| `CloudflareConfigurationKeys.R2Endpoint` | `pristine.cloudflare.r2.endpoint` | `CLOUDFLARE_R2_ENDPOINT`, `PRISTINE_CLOUDFLARE_R2_ENDPOINT` | `""` |
| `CloudflareConfigurationKeys.R2PublicBaseUrl` | `pristine.cloudflare.r2.publicBaseUrl` | `CLOUDFLARE_R2_PUBLIC_BASE_URL`, `PRISTINE_CLOUDFLARE_R2_PUBLIC_BASE_URL` | `""` |
