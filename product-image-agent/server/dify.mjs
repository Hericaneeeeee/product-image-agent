import { readSecret } from './secrets.mjs';

const base = 'https://api.dify.ai/v1';
export async function dify(path, options = {}) {
  const key = await readSecret();
  const response = await fetch(base + path, {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(60000),
    headers: { ...options.headers, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = String(body.message || body.code || '').replaceAll(key, '[redacted]').slice(0, 500);
    throw new Error(`Dify ${response.status}：${detail || '请求失败，请稍后重试'}`);
  }
  return response;
}

export async function* streamEvents(response) {
  if (!response.body) throw new Error('Dify 未返回事件流');
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trimEnd();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      yield JSON.parse(data);
    }
  }
  if (buffer.startsWith('data:')) yield JSON.parse(buffer.slice(5).trim());
}

export function extractImages(value) {
  const urls = new Set();
  const add = (value) => {
    if (typeof value !== 'string') return;
    const cleaned = value.replaceAll('&amp;', '&');
    try { if (new URL(cleaned).protocol === 'https:') urls.add(cleaned); } catch {}
  };
  function walk(item) {
    if (typeof item === 'string') {
      // Markdown image links, HTML image sources, and plain image/file URLs.
      for (const match of item.matchAll(/!\[[^\]]*\]\(\s*<?(https:\/\/[^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g)) add(match[1]);
      for (const match of item.matchAll(/<img\b[^>]*src=["'](https:\/\/[^"']+)/gi)) add(match[1]);
      for (const match of item.matchAll(/https:\/\/[^\s<>"'`\)\]\\]+/g)) {
        if (/\.(png|jpe?g|webp|gif|avif)(?:\?|$)|\/files\/|\/image\//i.test(match[0])) add(match[0]);
      }
      if (/^[\[{]/.test(item.trim())) { try { walk(JSON.parse(item)); } catch {} }
    } else if (Array.isArray(item)) item.forEach(walk);
    else if (item && typeof item === 'object') {
      if (item.type === 'image' || String(item.mime_type || '').startsWith('image/')) add(item.url || item.remote_url || item.download_url);
      for (const [key, child] of Object.entries(item)) {
        if (/^(image_url|download_url|image|url)$/.test(key)) add(child);
        walk(child);
      }
    }
  }
  walk(value);
  return [...urls];
}
