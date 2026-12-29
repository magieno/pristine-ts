/**
 * Cloudflare R2 storage jurisdictions supported for endpoint derivation.
 */
export enum R2JurisdictionEnum {
  Default = "default",
  Eu = "eu",
  Fedramp = "fedramp",
}

/**
 * Union type of valid R2 jurisdiction identifiers (`"default" | "eu" | "fedramp"`).
 */
export type R2Jurisdiction = `${R2JurisdictionEnum}`;
