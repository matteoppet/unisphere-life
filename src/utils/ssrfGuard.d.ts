export function isPrivateOrReservedIp(ip: string): boolean;

export function validateExternalHttpsUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string };
