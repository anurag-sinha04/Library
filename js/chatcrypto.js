// Club chat encryption: PBKDF2 password -> AES-GCM key. The password and key are never saved.
const PREFIX = "enc1:", utf = new TextEncoder();
export const isSealed = text => String(text).startsWith(PREFIX);

export async function makeKey(password, clubId) {
  const base = await crypto.subtle.importKey("raw", utf.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: utf.encode("openshelf:" + clubId), iterations: 310000, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function seal(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf.encode(text)));
  return PREFIX + btoa(String.fromCharCode(...iv, ...data));
}
export async function unseal(key, text) {
  const bytes = Uint8Array.from(atob(text.slice(PREFIX.length)), c => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return new TextDecoder().decode(plain);
}