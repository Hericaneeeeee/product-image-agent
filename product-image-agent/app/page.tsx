"use client";
import { useEffect, useRef, useState } from 'react';
import { Aperture, Plus, ImagePlus, Sparkles, ChevronDown, Minus, Check, Download, X, Expand, LoaderCircle, CircleAlert, RotateCcw, SlidersHorizontal, Menu, WandSparkles, Camera, ScanLine, Layers, HelpCircle } from 'lucide-react';
import { compressImage } from '@/lib/compress-image';

type GeneratedImage = { id: string; url: string; size: number; type: string };
type Job = { id: string; ratio: string; scene: string; count: number; prompt: string; status: 'running' | 'done' | 'error'; startedAt: number; finishedAt?: number; phase: number; currentStep: string; steps: { title: string; at: number }[]; images: GeneratedImage[]; source: string; sourceSize: number; answer: string; error?: string; warning?: string };
const ratios = ['1:1', '3:4', '4:3', '2:3', '3:2', '16:9', '9:16'];
const scenes = ['两种都要', '纯商品展示场景', '人机交互场景'];
const phases = ['上传商品', '分析与构思', '生成场景', '整理图片'];
const bytes = (n: number) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`;
const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export default function Studio() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [originalSize, setOriginalSize] = useState(0);
  const [ratio, setRatio] = useState('1:1');
  const [scene, setScene] = useState('两种都要');
  const [count, setCount] = useState(2);
  const [prompt, setPrompt] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  const uploadRef = useRef<HTMLInputElement>(null);
  const job = jobs.find(j => j.id === active);
  const running = jobs.find(j => j.status === 'running');
  const busy = compressing || submitting || Boolean(running);
  useEffect(() => {
    fetch('/api/jobs').then(async r => { if (!r.ok) throw new Error(); return r.json() as Promise<Job[]>; }).then((data: Job[]) => { setJobs(data); if (data.length) setActive(data.at(-1)!.id); }).catch(() => setError('无法连接本地服务，请确认已运行 npm run dev。'));
  }, []);
  useEffect(() => { if (!photo) { setPreview(''); return; } const url = URL.createObjectURL(photo); setPreview(url); return () => URL.revokeObjectURL(url); }, [photo]);
  useEffect(() => { if (!running) return; const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer); }, [running?.id]);
  useEffect(() => {
    if (!running) return;
    const events = new EventSource(`/api/jobs/${running.id}/events`);
    events.onopen = () => setConnected(true);
    events.onmessage = event => {
      const next: Job = JSON.parse(event.data);
      setJobs(current => current.map(j => j.id === next.id ? next : j));
      if (next.status !== 'running') events.close();
    };
    events.onerror = () => setConnected(false);
    return () => events.close();
  }, [running?.id]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') { setLightbox(null); setHelp(false); setMenu(false); } };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, []);
  async function selectPhoto(file?: File) {
    if (!file || busy) return; setError(''); setCompressing(true);
    try { const compressed = await compressImage(file); setPhoto(compressed); setOriginalSize(file.size); }
    catch (e) { setError(e instanceof Error ? e.message : '图片处理失败'); }
    finally { setCompressing(false); }
  }
  async function useExample() {
    try { const response = await fetch('/sample-product.png'); if (!response.ok) throw new Error(); const blob = await response.blob(); await selectPhoto(new File([blob], 'full-boots-2.png', { type: 'image/png' })); }
    catch { setError('示例图片读取失败，请直接上传文件夹中的商品照。'); }
  }
  async function submit(event?: React.FormEvent) {
    event?.preventDefault(); if (busy) return;
    if (!photo) { setError('先上传一张商品图，让 Agent 认识你的商品。'); uploadRef.current?.click(); return; }
    setError(''); setSubmitting(true);
    const form = new FormData(); form.append('file', photo); form.append('ratio', ratio); form.append('scene', scene); form.append('count', String(count)); form.append('prompt', prompt);
    try {
      const response = await fetch('/api/jobs', { method: 'POST', body: form, headers: { 'X-Studio-Request': '1' } });
      const data = await response.json() as Job & { error?: string }; if (!response.ok) throw new Error(data.error || '任务提交失败');
      setJobs(current => [...current, data]); setActive(data.id); setClock(Date.now());
    } catch (e) { setError(e instanceof Error ? e.message : '网络连接失败，请重试'); }
    finally { setSubmitting(false); }
  }
  function newCreation() { setActive(null); setMenu(false); setPrompt(''); setError(''); }
  async function reuseJob() {
    if (!job || busy) return;
    setRatio(job.ratio); setScene(job.scene); setCount(job.count); setPrompt(job.prompt);
    try { const blob = await (await fetch(job.source)).blob(); await selectPhoto(new File([blob], 'product.png', { type: blob.type })); }
    catch { setError('原图读取失败，请重新上传。'); }
  }
  return <div className="studio-shell">
    {menu && <button className="sidebar-scrim" aria-label="关闭侧栏" onClick={() => setMenu(false)} />}
    <aside className={`sidebar ${menu ? 'is-open' : ''}`}>
      <a className="brand" href="/" aria-label="映物首页"><span className="brand-icon"><Aperture size={25} strokeWidth={1.65} /></span><span>映物<span className="brand-en">FRAME STUDIO</span></span></a>
      <button className="new-creation" onClick={newCreation}><Plus size={18} /> 新的创作</button>
      <div className="sidebar-label">工作空间</div>
      <button className={`nav-item ${active === null ? 'selected' : ''}`} onClick={newCreation}><WandSparkles size={18} /> 商品图 Agent <span className="nav-badge">BETA</span></button>
      <div className="sidebar-label history-label">最近创作 <span>{jobs.length ? String(jobs.length).padStart(2, '0') : ''}</span></div>
      <div className="history">{!jobs.length && <div className="history-empty">你的灵感，会在这里留下记录。</div>}
        {[...jobs].reverse().map((j, index) => <button key={j.id} className={`history-item ${active === j.id ? 'selected' : ''}`} onClick={() => { setActive(j.id); setMenu(false); }}><img src={j.source} alt="商品缩略图" /><span><strong>{j.prompt.slice(0, 12) || `商品场景创作 ${jobs.length - index}`}</strong><small>{j.ratio} · {j.count} 张 · {j.status === 'running' ? '创作中' : j.status === 'error' ? '待重试' : '已完成'}</small></span>{j.status === 'running' && <LoaderCircle className="spin" size={14} />}</button>)}
      </div>
      <div className="sidebar-bottom"><div className="studio-note"><span className="mini-spark"><Sparkles size={17} /></span><strong>好商品，值得好画面。</strong><p>从一张原图，到更多可能。</p></div><button className="help-button" onClick={() => setHelp(true)}><HelpCircle size={17} /> 使用指南</button><div className="profile"><div className="avatar">创</div><div><strong>我的创作空间</strong><small>本地工作室</small></div><span className="local-tag">LOCAL</span></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><button className="mobile-menu icon-button" onClick={() => setMenu(true)} aria-label="打开导航"><Menu size={22}/></button><span className="breadcrumb">工作空间</span><span className="breadcrumb-slash">/</span><strong>商品图 Agent</strong><span className="version">1.0</span></div><button className="topbar-help" onClick={() => setHelp(true)}><HelpCircle size={16} /> 创作指南</button></header>
      <main className={`main ${job ? 'has-conversation' : ''}`}>
        {!job ? <section className="welcome">
          <div className="eyebrow"><span className="eyebrow-line"/> YOUR PRODUCT, REIMAGINED</div>
          <h1>让商品，<span>自带好场景。</span></h1>
          <p className="welcome-copy">上传一张商品图，把布景、光影和灵感交给 Agent。</p>
          <div className="intro-cards"><div><span className="intro-icon"><ScanLine size={19}/></span><span><strong>读懂你的商品</strong><small>保留外观与材质细节</small></span></div><div><span className="intro-icon"><Camera size={19}/></span><span><strong>搭建理想场景</strong><small>商品展示、人机交互都可以</small></span></div><div><span className="intro-icon"><Layers size={19}/></span><span><strong>一次，多种可能</strong><small>7 种画幅，最多 4 张</small></span></div></div>
        </section> : <section className="conversation" aria-label="创作对话">
          <div className="conversation-date">{new Date(job.startedAt).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })} · 本次创作</div>
          <div className="user-message"><div className="request-text"><p>{job.prompt || '帮我为这件商品，创作一组新的场景图。'}</p><div className="request-tags"><span>{job.ratio}</span><span>{job.scene}</span><span>{job.count} 张</span></div></div><img src={job.source} alt="本次上传的商品原图" onClick={() => setLightbox(job.source)} /></div>
          <div className="assistant-heading"><span className="agent-avatar"><Aperture size={20}/></span><strong>商品图 Agent</strong><span>你的 AI 视觉搭档</span></div>
          {job.status === 'running' ? <div className="progress-card" role="status" aria-live="polite"><div className="progress-title"><div><span className="live-dot"/> 正在为你的商品寻找好画面</div><span className="elapsed">{duration(Math.max(0, Math.floor((clock - job.startedAt) / 1000)))}</span></div><p>通常需要 1–2 分钟，复杂场景可能更久。灵感正在显影。</p><div className="phase-track">{phases.map((p, i) => <div key={p} className={job.phase > i ? 'complete' : job.phase === i ? 'current' : ''}><span>{job.phase > i ? <Check size={14}/> : job.phase === i ? <LoaderCircle size={14} className="spin"/> : <span className="phase-dot"/>}</span><strong>{p}</strong></div>)}</div><div className="current-step"><span className="step-label">当前步骤</span><span>{connected ? job.currentStep : '连接恢复中，任务仍在服务端继续…'}</span><span className="loading-dots"><i/><i/><i/></span></div><details className="step-details"><summary>查看执行过程 · {job.steps.length} 个步骤</summary><ol>{job.steps.map((step, i) => <li key={i}><Check size={12}/>{step.title}<time>{duration(Math.floor((step.at - job.startedAt) / 1000))}</time></li>)}</ol></details></div> : job.status === 'error' ? <div className="failure-card" role="alert"><CircleAlert size={22}/><div><strong>这次创作遇到了一点问题</strong><p>{job.error}</p><button onClick={reuseJob} disabled={busy}><RotateCcw size={15}/> 恢复原图与参数</button></div></div> : <div className="result-intro"><p>场景已就位。为你创作了 <strong>{job.images.length} 张</strong>商品图。</p><span><Check size={14}/> 已保存{job.finishedAt ? ` · 耗时 ${duration(Math.round((job.finishedAt - job.startedAt) / 1000))}` : ''}</span></div>}
          {job.warning && <div className="result-warning"><CircleAlert size={16}/>{job.warning}</div>}
          {job.images.length > 0 && <div className="image-wall">{job.images.map((img, i) => <figure key={img.id}><div className="result-image" style={{ aspectRatio: job.ratio.replace(':', '/') }}><img src={img.url} alt={`生成的商品场景图 ${i + 1}`}/><button className="expand-button" onClick={() => setLightbox(img.url)} aria-label={`放大图片 ${i + 1}`}><Expand size={17}/></button><span className="image-number">{String(i + 1).padStart(2, '0')}</span></div><figcaption><span><strong>场景作品 {String(i + 1).padStart(2, '0')}</strong><small>{job.ratio} · {bytes(img.size)}</small></span><a href={`${img.url}?download=1`} download aria-label={`下载图片 ${i + 1}`}><Download size={17}/> 下载</a></figcaption></figure>)}</div>}
          {job.status !== 'running' && <div className="result-actions"><button onClick={reuseJob} disabled={busy}><RotateCcw size={15}/> 沿用这组设置</button>{job.answer && <details><summary>查看 Agent 回复</summary><div className="answer-text">{job.answer.replace(/!\[[^\]]*\]\([^)]*\)/g, '[图片已展示在上方]').replace(/https:\/\/[^\s)]+/g, '[图片链接]')}</div></details>}</div>}
        </section>}
        <section className="composer-section" aria-label="生成设置">
          {job && <div className="next-creation"><span/> 继续你的下一次创作 <span/></div>}
          <form className={`composer ${dragging ? 'dragging' : ''}`} onSubmit={submit} onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); void selectPhoto(e.dataTransfer.files[0]); }}>
            <div className="composer-main">
              <input ref={uploadRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={e => { void selectPhoto(e.target.files?.[0]); e.target.value = ''; }} hidden />
              <div className={`upload-slot ${preview ? 'has-photo' : ''}`}><button type="button" className="upload-button" disabled={busy} onClick={() => uploadRef.current?.click()} aria-label={photo ? '更换商品图' : '上传商品图'}>{compressing ? <><LoaderCircle className="spin" size={25}/><strong>正在处理图片</strong><small>自动压缩至 3 MB 以内</small></> : preview ? <><img src={preview} alt="准备上传的商品图"/><span className="replace-photo">更换商品图</span></> : <><span className="upload-symbol"><ImagePlus size={23}/></span><strong>上传商品图</strong><small>点击上传或拖拽到这里</small></>}</button>{photo && !busy && <button className="remove-photo" type="button" onClick={() => { setPhoto(null); setOriginalSize(0); }} aria-label="移除商品图"><X size={12}/></button>}</div>
              <div className="prompt-area"><label htmlFor="prompt">你想把商品放进怎样的场景？<span>选填</span></label><textarea id="prompt" value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={1500} disabled={busy} placeholder="比如：清晨的森林步道，柔和阳光，突出皮革质感…" onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit(); }}/><div className="prompt-chips">{['极简摄影棚', '自然生活感', '户外探索'].map((s,i) => <button type="button" key={s} disabled={busy} onClick={() => setPrompt(['极简摄影棚，干净背景，柔和侧光，突出商品质感。','自然生活场景，温暖日光，真实的使用氛围。','户外森林步道，清晨自然光，充满探索感，突出商品材质。'][i])}><Sparkles size={12}/>{s}</button>)}</div></div>
            </div>
            <div className="composer-settings"><div className="settings-left"><div className="select-wrap ratio-select"><ScanLine size={16}/><label htmlFor="ratio">尺寸</label><select id="ratio" value={ratio} disabled={busy} onChange={e => setRatio(e.target.value)}>{ratios.map(x => <option key={x}>{x}</option>)}</select><ChevronDown size={13}/></div><div className="select-wrap scene-select"><SlidersHorizontal size={16}/><select aria-label="场景类型" value={scene} disabled={busy} onChange={e => setScene(e.target.value)}>{scenes.map(x => <option key={x}>{x}</option>)}</select><ChevronDown size={13}/></div><div className="count-picker"><span>数量</span><button type="button" aria-label="减少数量" onClick={() => setCount(n => Math.max(1, n - 1))} disabled={busy || count === 1}><Minus size={13}/></button><output aria-label="生成数量">{count}</output><button type="button" aria-label="增加数量" onClick={() => setCount(n => Math.min(4, n + 1))} disabled={busy || count === 4}><Plus size={13}/></button></div></div><button type="submit" className="generate-button" disabled={busy}>{busy ? <LoaderCircle size={17} className="spin"/> : <Sparkles size={17}/>} {compressing ? '处理图片中' : submitting ? '提交中' : running ? '正在生成' : '生成图片'}<span>{count} 张</span></button></div>
          </form>
          {error && <div className="form-error" role="alert"><CircleAlert size={16}/>{error}<button onClick={() => setError('')} aria-label="关闭提示"><X size={14}/></button></div>}
          <div className="composer-caption"><span>{photo ? <><Check size={13}/>{originalSize > photo.size ? `已压缩 ${bytes(originalSize)} → ${bytes(photo.size)}` : `图片已就绪 · ${bytes(photo.size)}`}</> : <><Check size={13}/> 自动压缩至 3 MB 以内 · 支持手机照片</>}</span><span>预计 1–2 分钟 <span className="caption-dot">·</span> ⌘ / Ctrl + Enter 生成</span></div>
        </section>
        {!job && <section className="example"><div className="example-photo"><img src="/sample-product.png" alt="棕色户外靴商品原图"/></div><div><span className="example-label">从这里开始</span><strong>还没准备好图片？先试试这双靴子。</strong><p>用工作室里的商品原图，开启第一次场景创作。</p></div><button onClick={useExample} disabled={busy}>{photo?.name === 'full-boots-2.png' ? <><Check size={15}/>已选用</> : <>使用这张商品图 <Plus size={15}/></>}</button></section>}
        <footer className="page-footer"><Aperture size={14}/><span>映物，让每一件商品都有自己的故事。</span><span className="footer-line"/> MADE FOR YOUR NEXT IDEA</footer>
      </main>
    </div>
    {lightbox && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="图片预览" onClick={() => setLightbox(null)}><button autoFocus className="modal-close" onClick={() => setLightbox(null)} aria-label="关闭预览"><X size={24}/></button><img className="lightbox-image" src={lightbox} alt="商品图片大图" onClick={e => e.stopPropagation()}/><a className="lightbox-download" href={`${lightbox}?download=1`} download onClick={e => e.stopPropagation()}><Download size={17}/> 下载原图</a></div>}
    {help && <div className="modal-backdrop" onClick={() => setHelp(false)}><div className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e => e.stopPropagation()}><button autoFocus className="icon-button" aria-label="关闭使用指南" onClick={() => setHelp(false)}><X size={20}/></button><span className="help-icon"><Aperture size={27}/></span><h2 id="help-title">从一张图，开始创作。</h2><p>上传清晰的商品照，选择画幅、场景和数量。你也可以在输入框补充想法，然后点击「生成图片」。</p><ul><li>手机大图会在浏览器内压缩到 3 MB 以内，HEIC 会先转为 JPG。</li><li>「两种都要」会同时发送两类场景需求；选 2–4 张更适合同时展示两类场景。</li><li>生成时可查看真实执行步骤；刷新页面后仍可恢复任务。</li><li>点击图片放大，点击「下载」保存原图。作品与记录保存在本机。</li></ul><button className="generate-button" onClick={() => setHelp(false)}>开始创作 <Sparkles size={16}/></button></div></div>}
  </div>;
}
