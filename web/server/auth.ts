import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_MS = 30 * 24 * 3600 * 1000;

export function same(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

// The key depends on the PIN, so changing the PIN signs everyone out.
function key(pin: string, publishKey: string) {
  return createHash("sha256").update(`pin:${pin}:${publishKey}`).digest();
}

export function issueToken(pin: string, publishKey: string, now: number) {
  const exp = now + SESSION_MS;
  const sig = createHmac("sha256", key(pin, publishKey))
    .update(String(exp))
    .digest("hex");
  return { token: `${exp}.${sig}`, expires_at: exp };
}

export function validToken(
  token: string | undefined,
  pin: string,
  publishKey: string,
  now: number,
): boolean {
  const [exp, sig] = (token ?? "").split(".");
  if (!exp || !sig || !/^\d{1,15}$/.test(exp) || Number(exp) < now) return false;
  const expected = createHmac("sha256", key(pin, publishKey))
    .update(exp)
    .digest("hex");
  return same(sig, expected);
}
