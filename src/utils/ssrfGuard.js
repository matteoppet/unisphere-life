const PRIVATE_HOST_SUFFIXES = [
  ".local",
  ".internal",
  ".localhost",
  ".home",
  ".lan",
  ".corp",
];

function parseIpv4Octets(cleanIp) {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(cleanIp);
  if (!v4) return null;
  const octets = [Number(v4[1]), Number(v4[2]), Number(v4[3]), Number(v4[4])];
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;
  return octets;
}

function isPrivateIpv4Octets(octets) {
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function parseIpv6Hextets(cleanIp) {
  const withoutZone = cleanIp.split("%")[0];
  if (!withoutZone.includes(":")) return null;
  const doubleColonParts = withoutZone.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side) => {
    if (!side) return [];
    const tokens = side.split(":");
    const hextets = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) return null;
      if (tok.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        hextets.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
        hextets.push(parseInt(tok, 16));
      }
    }
    return hextets;
  };

  const left = parseSide(doubleColonParts[0]);
  if (!left) return null;
  if (doubleColonParts.length === 1) {
    return left.length === 8 ? left : null;
  }
  const right = parseSide(doubleColonParts[1]);
  if (!right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array(missing).fill(0), ...right];
}

/**
 * Checks whether an IPv4 or IPv6 literal falls inside loopback, link-local,
 * private RFC 1918, CGNAT, documentation, NAT64, IPv4-mapped IPv6, or ULA ranges.
 */
export function isPrivateOrReservedIp(ip) {
  const clean = String(ip || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!clean) return true;

  const v4 = parseIpv4Octets(clean);
  if (v4) {
    return isPrivateIpv4Octets(v4);
  }

  if (clean.includes(":")) {
    const h = parseIpv6Hextets(clean);
    if (!h) return true;

    const isAllZeroPrefix96 =
      h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
    // :: unspecified and ::1 loopback
    if (isAllZeroPrefix96 && h[5] === 0 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) {
      return true;
    }
    // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
    if (isAllZeroPrefix96 && (h[5] === 0xffff || h[5] === 0)) {
      const mapped = [
        (h[6] >> 8) & 0xff,
        h[6] & 0xff,
        (h[7] >> 8) & 0xff,
        h[7] & 0xff,
      ];
      return isPrivateIpv4Octets(mapped);
    }
    // NAT64 64:ff9b::/96 & 64:ff9b:1::/48
    if (h[0] === 0x0064 && h[1] === 0xff9b && (h[2] === 0x0001 || (h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0))) {
      return true;
    }
    // Documentation 2001:db8::/32 & Teredo 2001::/32
    if (h[0] === 0x2001 && (h[1] === 0x0db8 || h[1] === 0x0000)) {
      return true;
    }
    // 6to4 2002::/16 (check embedded IPv4)
    if (h[0] === 0x2002) {
      const embedded = [
        (h[1] >> 8) & 0xff,
        h[1] & 0xff,
        (h[2] >> 8) & 0xff,
        h[2] & 0xff,
      ];
      if (isPrivateIpv4Octets(embedded)) return true;
    }
    if ((h[0] & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
    if ((h[0] & 0xffc0) === 0xfe80) return true; // Link-local fe80::/10
    if ((h[0] & 0xffc0) === 0xfec0) return true; // Site-local fec0::/10
    if ((h[0] & 0xff00) === 0xff00) return true; // Multicast ff00::/8
    return false;
  }

  return false;
}

/**
 * Validates and normalizes an external calendar/Moodle URL for server-side fetching.
 * Converts `webcal://` -> `https://` and blocks non-HTTPS, credentials, IP literals,
 * localhost, and internal hostnames.
 */
export function validateExternalHttpsUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { ok: false, error: "Enter a valid HTTPS or webcal URL." };
  }
  const normalized = rawUrl.trim().replace(/^webcal:\/\//i, "https://");
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Only HTTPS or webcal:// URLs are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Credentials inside URLs are not permitted." };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".")) {
    return { ok: false, error: "Host must be a valid public domain." };
  }
  if (
    host === "localhost" ||
    PRIVATE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return { ok: false, error: "Local or internal hosts are not allowed." };
  }

  // Reject raw IPv4/IPv6 host literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":") || host.startsWith("[")) {
    return { ok: false, error: "Direct IP addresses are not allowed." };
  }

  return { ok: true, url: parsed.toString() };
}
