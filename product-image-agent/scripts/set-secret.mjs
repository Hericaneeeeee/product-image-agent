import { saveSecret } from '../server/secrets.mjs';
process.stdout.write('Paste Dify API key (input hidden), then Enter: ');
if (process.stdin.isTTY) process.stdin.setRawMode(true);
let value = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', async (chunk) => {
  if (chunk.includes('\u0003')) process.exit(130);
  value += chunk;
  if (!/[\r\n]/.test(value)) return;
  process.stdin.pause();
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  const key = value.trim().replace(/^<|>$/g, '');
  if (!/^app-[A-Za-z0-9_-]+$/.test(key)) throw new Error('Invalid Dify app key format');
  await saveSecret(key);
  console.log('\nEncrypted server credential saved.');
  process.exit(0);
});
