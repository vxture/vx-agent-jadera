/**
 * Constrain secret-bearing egress to the caller's required transport boundary.
 * @package @bidproposal/app
 * @layer Application
 * @category TransportSecurity
 * @author AI-Generated
 * @date 2026-12-10
 */
// Default callers may use public HTTPS. Private-only callers require an internal
// destination under either protocol; HTTPS does not make a public host private.

const PRIVATE_V4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // CGNAT / tailnet 100.64.0.0/10
];

const PRIVATE_HOST_SUFFIX = [".ts.net", ".tailnet", ".internal"];

function isPrivateHost(host: string): boolean {
  if (host === "localhost") return true;
  if (PRIVATE_V4.some((re) => re.test(host))) return true;
  if (PRIVATE_HOST_SUFFIX.some((s) => host.endsWith(s))) return true;
  // An IPv6 literal arrives from URL.hostname in BRACKETED form ("[::1]"), which
  // is both why the loopback comparison needs the brackets and why the literal
  // has to be settled here: it contains no dot, so the single-label rule below
  // would otherwise treat every globally routable IPv6 address as internal.
  if (host.startsWith("[")) return host === "[::1]";
  // Single-label hostnames cannot resolve on public DNS - they are container DNS
  // names (bidproposal-db, bidproposal-redis) or tailscale MagicDNS short names (worker-02,
  // which is how the platform line publishes the Atlas and Runos base URLs).
  // Rejecting them would refuse the documented internal endpoints while letting
  // a genuinely public target through unnoticed.
  return !host.includes(".") && host.length > 0;
}

/**
 * Check a secret-bearing target without changing existing callers' HTTPS behavior.
 * @param rawUrl Configured absolute target URL.
 * @param options Whether the caller requires a private host under both protocols.
 * @returns The parsed target when its transport and destination are allowed.
 * @throws Error when transport or the requested private boundary is invalid.
 */
export function assertInternalTarget(
  rawUrl: string,
  options: { privateOnly?: boolean } = {},
): URL {
  const url = new URL(rawUrl);
  if (options.privateOnly && !isPrivateHost(url.hostname))
    throw new Error(
      `refusing public egress to host '${url.hostname}': ` +
        "this service requires a private destination under both HTTP and HTTPS",
    );
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && isPrivateHost(url.hostname)) return url;
  throw new Error(
    `refusing cleartext egress to public host '${url.hostname}': ` +
      "internal-auth secret must not cross the public internet in the clear",
  );
}
