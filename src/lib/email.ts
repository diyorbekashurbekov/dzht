/**
 * Google үшін a.b@gmail.com мен ab@gmail.com — бір аккаунт.
 * Мұғалім адресті нүктесіз терсе де рұқсат дәл сол адамға тиеді.
 */
export function emailKey(raw: string): string {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") {
    local = local.split("+")[0]!.replaceAll(".", "");
  }
  return `${local}@${domain}`;
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
}
