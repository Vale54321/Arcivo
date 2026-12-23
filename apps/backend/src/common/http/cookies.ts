import type { Request } from 'express';

/** Reads a cookie whose value needs no decoding, such as base64url. */
export function readCookie(request: Request, name: string): string | undefined {
  for (const cookie of (request.headers.cookie ?? '').split(';')) {
    const separator = cookie.indexOf('=');
    if (separator > 0 && cookie.slice(0, separator).trim() === name) {
      return cookie.slice(separator + 1).trim();
    }
  }
  return undefined;
}
