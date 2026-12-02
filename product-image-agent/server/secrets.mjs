import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../.local/', import.meta.url));
export async function saveSecret(value) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  await writeFile(`${dir}/master.key`, key, { mode: 0o600 });
  await writeFile(`${dir}/dify.enc`, JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }), { mode: 0o600 });
  await chmod(`${dir}/master.key`, 0o600);
  await chmod(`${dir}/dify.enc`, 0o600);
}
export async function readSecret() {
  if (process.env.DIFY_API_KEY) return process.env.DIFY_API_KEY;
  const [key, raw] = await Promise.all([readFile(`${dir}/master.key`), readFile(`${dir}/dify.enc`, 'utf8')]);
  const value = JSON.parse(raw);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(value.data, 'base64')), decipher.final()]).toString('utf8');
}
