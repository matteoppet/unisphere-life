import dns from "node:dns";
import dnsPromises from "node:dns/promises";
import https from "node:https";
import { isPrivateOrReservedIp, validateExternalHttpsUrl } from "../../src/utils/ssrfGuard.js";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

async function resolvePublicRecords(hostname: string): Promise<dns.LookupAddress[]> {
  const records = await dnsPromises.lookup(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error("Host could not be resolved.");
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error("Resolved IP address is private or restricted.");
    }
  }
  return records;
}

function createPinnedLookup(expectedHostname: string) {
  const normalizedExpected = expectedHostname.toLowerCase().replace(/\.$/, "");
  return (
    hostname: string,
    options:
      | dns.LookupOptions
      | ((
          err: NodeJS.ErrnoException | null,
          address: string | dns.LookupAddress[],
          family?: number
        ) => void),
    maybeCallback?: (
      err: NodeJS.ErrnoException | null,
      address: string | dns.LookupAddress[],
      family?: number
    ) => void
  ) => {
    const opts = typeof options === "function" ? {} : options || {};
    const cb = typeof options === "function" ? options : maybeCallback!;
    const cleanHost = String(hostname || "").toLowerCase().replace(/\.$/, "");
    if (cleanHost !== normalizedExpected) {
      cb(new Error("Unexpected DNS lookup hostname mismatch."), "");
      return;
    }

    resolvePublicRecords(cleanHost)
      .then((records) => {
        if (opts.all) {
          cb(null, records);
        } else {
          cb(null, records[0].address, records[0].family);
        }
      })
      .catch((err) => {
        cb(err instanceof Error ? err : new Error("DNS lookup failed."), "");
      });
  };
}

function executePinnedHttpsGet(
  parsedUrl: URL,
  headers: Record<string, string>
): Promise<{
  status: number;
  contentType: string;
  location: string | null;
  text: string;
}> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finishError = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error(String(err || "Request failed")));
    };

    const req = https.request(
      parsedUrl,
      {
        method: "GET",
        servername: parsedUrl.hostname,
        lookup: createPinnedLookup(parsedUrl.hostname) as unknown as typeof dns.lookup,
        headers: {
          "User-Agent": "UniSphere-CalendarSync/1.0 (+https://www.unispherelife.me)",
          ...headers,
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] || "");
        const rawLoc = res.headers.location;
        const location = Array.isArray(rawLoc)
          ? rawLoc[0] ?? null
          : typeof rawLoc === "string"
            ? rawLoc
            : null;

        if (status >= 300 && status < 400) {
          res.resume();
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ status, contentType, location, text: "" });
          return;
        }

        const contentLength = Number(res.headers["content-length"] || "0");
        if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
          res.destroy();
          req.destroy();
          finishError(new Error("Remote response exceeds 2 MB limit."));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;

        res.on("data", (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.byteLength;
          if (total > MAX_RESPONSE_BYTES) {
            res.destroy();
            req.destroy();
            finishError(new Error("Remote response exceeds 2 MB limit."));
            return;
          }
          chunks.push(buf);
        });

        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({
            status,
            contentType,
            location,
            text: Buffer.concat(chunks).toString("utf8"),
          });
        });

        res.on("error", finishError);
      }
    );

    const timer = setTimeout(() => {
      req.destroy(new Error("Remote request timed out."));
    }, REQUEST_TIMEOUT_MS);

    req.on("error", finishError);
    req.end();
  });
}

export async function safeServerFetchText(
  rawUrl: string,
  init: { method?: string; headers?: Record<string, string> } = {}
): Promise<{ status: number; contentType: string; text: string; finalUrl: string }> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = validateExternalHttpsUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.error);
    }
    const parsed = new URL(check.url);
    const result = await executePinnedHttpsGet(parsed, init.headers || {});

    if (result.status >= 300 && result.status < 400) {
      if (!result.location) {
        throw new Error("Redirect missing Location header.");
      }
      currentUrl = new URL(result.location, check.url).toString();
      continue;
    }

    return {
      status: result.status,
      contentType: result.contentType,
      text: result.text,
      finalUrl: check.url,
    };
  }

  throw new Error("Too many redirects.");
}

export { validateExternalHttpsUrl };
