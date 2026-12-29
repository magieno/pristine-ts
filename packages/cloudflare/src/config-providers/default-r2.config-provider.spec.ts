import "reflect-metadata";
import {DEFAULT_R2_INSTANCE_NAME} from "../cloudflare.tokens";
import {R2JurisdictionEnum} from "../enums/r2-jurisdiction.enum";
import {CloudflareErrorCode} from "../errors/cloudflare-error-code.enum";
import {CloudflareR2ConfigError} from "../errors/r2-config.error";
import {DefaultR2ConfigProvider} from "./default-r2.config-provider";

describe("DefaultR2ConfigProvider", () => {
  it("should resolve the default instance from module-level configuration parameters", () => {
    const provider = new DefaultR2ConfigProvider(
      "acct-123",
      "ak-default",
      "sk-default",
      "my-bucket",
      R2JurisdictionEnum.Eu,
      "",
      "https://cdn.example.com",
    );

    expect(provider.supports(DEFAULT_R2_INSTANCE_NAME)).toBe(true);
    expect(provider.supports("artifacts")).toBe(false);

    expect(provider.getR2Config(DEFAULT_R2_INSTANCE_NAME)).toEqual({
      instanceName: DEFAULT_R2_INSTANCE_NAME,
      accountId: "acct-123",
      accessKeyId: "ak-default",
      secretAccessKey: "sk-default",
      defaultBucket: "my-bucket",
      jurisdiction: "eu",
      endpoint: undefined,
      publicBaseUrl: "https://cdn.example.com",
    });
  });

  it("should resolve the default instance when configured with a custom endpoint override only", () => {
    const provider = new DefaultR2ConfigProvider(
      "",
      "minioadmin",
      "minioadmin",
      "",
      R2JurisdictionEnum.Default,
      "http://localhost:9000",
      "",
    );

    expect(provider.supports(DEFAULT_R2_INSTANCE_NAME)).toBe(true);
    expect(provider.getR2Config(DEFAULT_R2_INSTANCE_NAME)).toEqual({
      instanceName: DEFAULT_R2_INSTANCE_NAME,
      accountId: undefined,
      accessKeyId: "minioadmin",
      secretAccessKey: "minioadmin",
      defaultBucket: undefined,
      jurisdiction: "default",
      endpoint: "http://localhost:9000",
      publicBaseUrl: undefined,
    });
  });

  it("should not report support for 'default' or unknown instances when unconfigured", () => {
    const provider = new DefaultR2ConfigProvider();

    expect(provider.supports(DEFAULT_R2_INSTANCE_NAME)).toBe(false);
    expect(provider.supports("unknown")).toBe(false);

    for (const name of [DEFAULT_R2_INSTANCE_NAME, "unknown"]) {
      try {
        provider.getR2Config(name);
        fail("Expected CloudflareR2ConfigError to be thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(CloudflareR2ConfigError);
        expect((error as CloudflareR2ConfigError).options.code).toBe(CloudflareErrorCode.R2InstanceNotFound);
      }
    }
  });
});
