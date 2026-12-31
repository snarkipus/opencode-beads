/** Exact OpenCode version supported by registration and diagnostics. */
export const SUPPORTED_OPENCODE_RANGE = "2.7.0";

/**
 * Admit the supported stable version with optional build metadata.
 * @param version Host-reported version, including any prerelease or build suffix.
 */
export function isSupportedOpenCodeVersion(version: string): boolean {
  const match = /^([^+]+)(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
  return match?.[1] === SUPPORTED_OPENCODE_RANGE;
}
