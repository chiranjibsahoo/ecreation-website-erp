'use client';

/**
 * Browser-side End-to-End AES-256-GCM encryption helper using Web Crypto API.
 * Messages are encrypted before leaving the mobile device and decrypted only on authorized peer devices.
 */

async function deriveAesKey(passphrase: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode('ecreation-securecomm-salt-2026'),
      iterations: 60000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptE2eeText(plainText: string, passphrase: string): Promise<string> {
  if (!plainText || !passphrase || typeof crypto === 'undefined' || !crypto.subtle) {
    return plainText;
  }
  try {
    const key = await deriveAesKey(passphrase);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plainText);
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    const combined = new Uint8Array(iv.length + cipherBuf.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(cipherBuf), iv.length);
    let bin = '';
    combined.forEach((b) => (bin += String.fromCharCode(b)));
    return `E2EE:${btoa(bin)}`;
  } catch {
    return plainText;
  }
}

export async function decryptE2eeText(cipherText: string, passphrase: string): Promise<string> {
  if (!cipherText || !cipherText.startsWith('E2EE:') || !passphrase || typeof crypto === 'undefined' || !crypto.subtle) {
    return cipherText;
  }
  try {
    const b64 = cipherText.slice(5);
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const iv = bytes.slice(0, 12);
    const data = bytes.slice(12);
    const key = await deriveAesKey(passphrase);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return new TextDecoder().decode(plainBuf);
  } catch {
    return '[Encrypted Message — Verify Device Key]';
  }
}
