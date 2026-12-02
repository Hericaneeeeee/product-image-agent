import http from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { lookup } from 'node:dns/promises';
import { dify, streamEvents, extractImages } from './dify.mjs';

const root = fileURLToPath(new URL('../.local/jobs/', import.meta.url));
await mkdir(root, { recursive: true, mode: 0o700 });
const jobs = new Map();
const listeners = new Map();
const ratios = ['1:1', '3:4', '4:3', '2:3', '3:2', '16:9', '9:16'];
const scenes = ['两种都要', '纯商品展示场景', '人机交互场景'];
const uuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
for (const id of await readdir(root)) {
  if (!uuid.test(id)) continue;
  try {
    const job = JSON.parse(await readFile(`${root}/${id}/job.json`, 'utf8'));
    if (job.status === 'running') { job.status = 'error'; job.error = '本地服务已重启，上次任务被中断。请重新生成。'; }
    jobs.set(id, job);
  } catch {}
}
const publicJob = ({ user, candidates, ...job }) => job;
function notify(job) {
  const event = `data: ${JSON.stringify(publicJob(job))}\n\n`;
  for (const response of listeners.get(job.id) || []) response.write(event);
}
async function save(job) {
  await writeFile(`${root}/${job.id}/job.json`, JSON.stringify(job, null, 2), { mode: 0o600 });
}
function progress(job, title, phase, nodeId) {
  job.phase = Math.max(job.phase, phase);
  job.currentStep = title;
  if (job.steps.at(-1)?.title !== title) job.steps.push({ title, at: Date.now(), nodeId });
  notify(job);
}
function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function getUser(req, res) {
  const cookie = req.headers.cookie?.match(/(?:^|; )studio_user=([0-9a-f-]+)/)?.[1];
  if (cookie && uuid.test(cookie)) return cookie;
  const id = randomUUID();
  res.setHeader('Set-Cookie', `studio_user=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`);
  return id;
}
async function body(req, max) {
  const chunks = []; let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > max) throw new Error('图片超过 3 MB，请重新选择以自动压缩');
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}
function imageMime(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([255,216,255]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
function isPrivate(ip) {
  return /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|::|fc|fd|fe[89ab])/i.test(ip) || ip.includes(':ffff:');
}
async function fetchImage(address, hops = 0) {
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new Error('图片链接不安全');
  const resolved = await lookup(url.hostname, { all: true });
  if (!resolved.length || resolved.some(x => isPrivate(x.address))) throw new Error('图片地址不可访问');
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(60000) });
  if ([301,302,303,307,308].includes(response.status)) {
    if (hops >= 3) throw new Error('图片重定向过多');
    return fetchImage(new URL(response.headers.get('location'), url).href, hops + 1);
  }
  if (!response.ok) throw new Error(`图片下载失败 (${response.status})`);
  const type = response.headers.get('content-type')?.split(';')[0];
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'].includes(type)) throw new Error('生成结果不是有效图片');
  const chunks = []; let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 25 * 1024 * 1024) throw new Error('生成图片过大');
    chunks.push(chunk);
  }
  return { buffer: Buffer.concat(chunks), type };
}
async function generate(job, file, mime) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10 * 60 * 1000);
  try {
    progress(job, '正在上传商品图片', 0);
    const form = new FormData();
    form.append('file', new Blob([file], { type: mime }), 'product.' + (mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1]));
    form.append('user', job.user);
    const upload = await (await dify('/files/upload', { method: 'POST', body: form, signal: controller.signal })).json();
    const reference = { type: 'image', transfer_method: 'local_file', upload_file_id: upload.id };
    const query = `请根据上传的商品图生成 ${job.count} 张商品场景图，图片比例 ${job.ratio}，场景类型：${job.scene}。保持商品外观、颜色和材质一致。${job.prompt ? '补充要求：' + job.prompt : ''}`;
    const response = await dify('/chat-messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ inputs: { product_image: reference, ratio: job.ratio, scene: job.scene, count: job.count }, query, user: job.user, response_mode: 'streaming', auto_generate_name: false }),
    });
    let workflowFinished = false; let messageFinished = false; let workflowStarted = false;
    let outputs = null; const toolOutputs = []; const messageFiles = [];
    for await (const event of streamEvents(response)) {
      if (event.conversation_id) job.conversationId = event.conversation_id;
      if (event.workflow_run_id) job.workflowRunId = event.workflow_run_id;
      if (event.task_id) job.taskId = event.task_id;
      const data = event.data || {};
      if (event.event === 'workflow_started') { workflowStarted = true; progress(job, '正在分析商品与创作需求', 1); }
      if (event.event === 'node_started') {
        const title = String(data.title || '正在处理创作任务');
        const phase = /生图|生成图|绘图|image|render|工具/i.test(title) || data.node_type === 'tool' ? 2 : 1;
        progress(job, title, phase, data.node_id);
      }
      if (event.event === 'node_finished' && data.status === 'failed') throw new Error(String(data.error || `步骤「${data.title}」执行失败`));
      if (event.event === 'node_finished' && data.node_type === 'tool') toolOutputs.push(data.outputs);
      if (event.event === 'message' || event.event === 'agent_message') { job.answer += event.answer || ''; notify(job); }
      if (event.event === 'message_replace') { job.answer = event.answer || ''; notify(job); }
      if (event.event === 'message_file' && event.type === 'image') messageFiles.push(event);
      if (event.event === 'error') throw new Error(String(event.message || '生成服务返回错误'));
      if (event.event === 'workflow_paused' || event.event === 'human_input_required') throw new Error('Dify 工作流需要人工确认，请在 Dify 中完成确认后重试。');
      if (event.event === 'workflow_finished') {
        workflowFinished = true;
        if (data.status !== 'succeeded') throw new Error(String(data.error || '工作流未能完成'));
        outputs = data.outputs;
      }
      if (event.event === 'message_end') messageFinished = true;
      if ((workflowFinished && messageFinished) || (!workflowStarted && messageFinished)) break;
    }
    if (!workflowFinished && !(!workflowStarted && messageFinished)) throw new Error('生成连接中断，未收到完成确认。请稍后重新生成。');
    progress(job, '正在整理并保存生成图片', 3);
    let urls = extractImages([job.answer, outputs, messageFiles]);
    if (!urls.length) urls = extractImages(toolOutputs);
    urls = urls.filter(url => url !== upload.source_url && !url.includes(upload.id));
    // Dify can repeat the same file in the answer, outputs and message_file
    // using different expiring signatures. Those links still name one image.
    const fileIdentities = new Set();
    urls = urls.filter(address => {
      const url = new URL(address);
      const identity = url.hostname.endsWith('.dify.ai') && url.pathname.startsWith('/files/') ? url.origin + url.pathname : address;
      if (fileIdentities.has(identity)) return false;
      fileIdentities.add(identity); return true;
    });
    if (!urls.length) throw new Error('Dify 已返回，但没有可下载的生成图片。请查看下方返回内容，检查工作流的图片输出。');
    const failures = []; const hashes = new Set();
    for (const url of urls.slice(0, 12)) {
      try {
        const { buffer, type } = await fetchImage(url);
        const hash = createHash('sha256').update(buffer).digest('hex');
        if (hashes.has(hash)) continue;
        hashes.add(hash);
        const extension = type === 'image/jpeg' ? 'jpg' : type.split('/')[1];
        const filename = `${job.images.length + 1}.${extension}`;
        await writeFile(`${root}/${job.id}/${filename}`, buffer, { mode: 0o600 });
        job.images.push({ id: filename, url: `/api/images/${job.id}/${filename}`, size: buffer.length, type });
        notify(job);
      } catch (error) { failures.push(error.message); }
    }
    if (!job.images.length) throw new Error(`图片未能保存：${failures[0] || '生成链接无效'}`);
    job.status = 'done'; job.phase = 4; job.currentStep = '创作完成'; job.finishedAt = Date.now();
    if (job.images.length !== job.count) job.warning = `请求 ${job.count} 张，Dify 实际返回并保存了 ${job.images.length} 张。`;
    if (failures.length) job.warning = `${job.warning || ''} 有 ${failures.length} 个图片链接未能下载。`;
  } catch (error) {
    const detail = String(error.message).replace(/app-[A-Za-z0-9_-]{16,}/g, '[redacted]');
    await writeFile(`${root}/${job.id}/error.txt`, detail, { mode: 0o600 });
    job.status = 'error';
    if (error.name === 'AbortError') job.error = '生成超过 10 分钟，连接已结束。请稍后重试。';
    else if (/429|Resource exhausted|rate.limit/i.test(detail)) job.error = `「${job.currentStep}」的模型服务暂时繁忙（429 / 资源不足）。请稍后重试；若持续出现，请在 Dify 检查该节点的模型服务额度和并发限制。`;
    else if (/401|403|unauthorized|invalid.*key/i.test(detail)) job.error = '生成服务认证失败，请检查服务端 Dify 密钥或 Dify 内的模型供应商配置。';
    else if (/PluginInvokeError|Traceback/i.test(detail)) job.error = `「${job.currentStep}」执行失败，请在 Dify 工作流日志检查该节点的模型或工具配置。`;
    else job.error = detail.slice(0, 800);
    job.finishedAt = Date.now();
  } finally { clearTimeout(timeout); await save(job); notify(job); }
}

export const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const host = req.headers.host || '';
  if (!/^(localhost|127\.0\.0\.1):(?:5173|3001)$/.test(host)) return json(res, { error: 'Invalid host' }, 403);
  if (req.headers.origin && !['http://localhost:5173', 'http://127.0.0.1:5173'].includes(req.headers.origin)) return json(res, { error: '请求来源不受支持' }, 403);
  const user = getUser(req, res);
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, { ok: true });
    if (req.method === 'GET' && url.pathname === '/api/jobs') return json(res, [...jobs.values()].filter(j => j.user === user).sort((a,b) => a.startedAt - b.startedAt).map(publicJob));
    if (req.method === 'POST' && url.pathname === '/api/jobs') {
      if (req.headers['x-studio-request'] !== '1') return json(res, { error: '缺少请求标识' }, 403);
      if ([...jobs.values()].some(j => j.user === user && j.status === 'running')) return json(res, { error: '已有任务正在生成，请等待完成' }, 409);
      const buffer = await body(req, 3 * 1024 * 1024 + 32 * 1024);
      const form = await new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': req.headers['content-type'] || '' }, body: buffer }).formData();
      const file = form.get('file');
      const ratio = String(form.get('ratio')); const scene = String(form.get('scene')); const count = Number(form.get('count'));
      const prompt = String(form.get('prompt') || '').trim();
      if (!file || typeof file === 'string' || !file.size || file.size > 3 * 1024 * 1024) return json(res, { error: '请上传 3 MB 以内的商品图' }, 400);
      if (!ratios.includes(ratio) || !scenes.includes(scene) || !Number.isInteger(count) || count < 1 || count > 4 || prompt.length > 1500) return json(res, { error: '生成参数无效，请检查尺寸、场景、数量和描述长度' }, 400);
      const bytes = Buffer.from(await file.arrayBuffer()); const mime = imageMime(bytes);
      if (!mime) return json(res, { error: '请上传 JPG、PNG 或 WebP 格式图片' }, 400);
      const id = randomUUID();
      const job = { id, user, ratio, scene, count, prompt, status: 'running', startedAt: Date.now(), phase: 0, currentStep: '准备商品图片', steps: [], images: [], answer: '', source: `/api/images/${id}/source`, sourceType: mime, sourceSize: bytes.length };
      await mkdir(`${root}/${id}`, { mode: 0o700 });
      await writeFile(`${root}/${id}/source`, bytes, { mode: 0o600 });
      jobs.set(id, job); await save(job);
      json(res, publicJob(job), 202);
      void generate(job, bytes, mime);
      return;
    }
    const eventMatch = url.pathname.match(/^\/api\/jobs\/([0-9a-f-]+)\/events$/);
    if (req.method === 'GET' && eventMatch) {
      const job = jobs.get(eventMatch[1]);
      if (!job || job.user !== user) return json(res, { error: '任务不存在' }, 404);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`data: ${JSON.stringify(publicJob(job))}\n\n`);
      if (!listeners.has(job.id)) listeners.set(job.id, new Set());
      listeners.get(job.id).add(res);
      const timer = setInterval(() => res.write(': heartbeat\n\n'), 15000);
      req.on('close', () => { clearInterval(timer); listeners.get(job.id)?.delete(res); });
      return;
    }
    const imageMatch = url.pathname.match(/^\/api\/images\/([0-9a-f-]+)\/(source|\d+\.(?:png|jpg|webp|avif|gif))$/);
    if (req.method === 'GET' && imageMatch) {
      const job = jobs.get(imageMatch[1]);
      if (!job || job.user !== user) return json(res, { error: '图片不存在' }, 404);
      const img = job.images.find(x => x.id === imageMatch[2]);
      if (!img && imageMatch[2] !== 'source') return json(res, { error: '图片不存在' }, 404);
      const bytes = await readFile(`${root}/${job.id}/${imageMatch[2]}`);
      res.writeHead(200, { 'Content-Type': img?.type || job.sourceType, 'Content-Length': bytes.length, 'Cache-Control': 'private, max-age=86400', ...(url.searchParams.has('download') ? { 'Content-Disposition': `attachment; filename="product-${imageMatch[2]}"` } : {}) });
      res.end(bytes); return;
    }
    json(res, { error: '接口不存在' }, 404);
  } catch (error) { if (!res.headersSent) json(res, { error: String(error.message).slice(0, 500) }, 400); else res.end(); }
});
server.requestTimeout = 120000;
server.listen(3001, '127.0.0.1', () => console.log('Product image API: http://127.0.0.1:3001'));
