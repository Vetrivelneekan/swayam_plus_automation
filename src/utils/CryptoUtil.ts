import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

/**
 * AES-256-GCM encryption helper for protected test values.
 * Master key MUST be supplied via process.env.CRYPTO_SECRET_KEY (64 hex chars / 32 bytes).
 */
export class CryptoUtil {
  private static getKey(): Buffer {
    const hex = (process.env.CRYPTO_SECRET_KEY ?? '').trim();
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error('CRYPTO_SECRET_KEY must be a 64-character hex string (32 bytes) in process.env.');
    }
    return Buffer.from(hex, 'hex');
  }

  static generateKeyHex(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  static encrypt(plainText: string): string {
    const key = this.getKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  static decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted payload format. Expected iv:authTag:cipherText.');
    }
    const [ivHex, tagHex, dataHex] = parts;
    const key = this.getKey();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }
}
