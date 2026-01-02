
import React, { useState, useMemo } from 'react';
import { BlogPost, SitemapState, AppConfig } from '../types';
import { fetchAndParseSitemap, fetchPageContent, runConcurrent, calculatePostPriority } from '../utils';
import Toastify from 'toastify-js';

interface SitemapScannerProps {
  onPostSelect: (post: BlogPost) => void;
  savedState: SitemapState;
  onPostUpdate?: (post: BlogPost) => void;
  onStateChange: (state: SitemapState) => void;
  config: AppConfig;
}

export const SitemapScanner: React.FC<SitemapScannerProps> = ({ onPostSelect, savedState, onStateChange, config }) => {
  const [sitemapUrl, setSitemapUrl] = useState(savedState.url || '');
  const [status, setStatus] = useState<'idle' | 'scanning' | 'auditing'>('idle');
  const [auditProgress, setAuditProgress] = useState(0);
  const [activeTab, setActiveTab] = useState<'all' | 'critical' | 'monetized'>('critical');

  const handleFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sitemapUrl) return;
    setStatus('scanning');
    try {
      const posts = await fetchAndParseSitemap(sitemapUrl, config);
      onStateChange({ url: sitemapUrl, posts, lastScanned: Date.now() });
      Toastify({ text: `Discovery Locked: ${posts.length} Entities Harvested`, style: { background: "#3b82f6" } }).showToast();
      runDeepAudit(posts);
    } catch (e: any) {
      if (e.message.includes("Configure WordPress Credentials")) {
          // Special enterprise handling for missing credentials during fallback
          Toastify({ 
              text: "PROTOCOL ALERT: Advanced Discovery requires WordPress Credentials. Open Settings ⚙️ to configure.", 
              duration: 8000, 
              style: { background: "#f59e0b", color: "#000", fontWeight: "bold" },
              close: true
          }).showToast();
      } else {
          Toastify({ text: `Protocol Error: ${e.message}`, duration: 6000, style: { background: "#ef4444" } }).showToast();
      }
      setStatus('idle');
    }
  };

  const runDeepAudit = async (posts: BlogPost[]) => {
    setStatus('auditing');
    setAuditProgress(0);
    const postMap = new Map(posts.map(p => [p.url, p]));
    
    // Initial quick audit
    posts.forEach(p => {
        const analysis = calculatePostPriority(p.title, '');
        postMap.set(p.url, { ...p, priority: analysis.priority, postType: analysis.type, monetizationStatus: analysis.status });
    });
    onStateChange({ ...savedState, posts: Array.from(postMap.values()) });

    const targets = Array.from(postMap.values());
    let processed = 0;
    
    // Enterprise-grade Concurrency: Process chunks of 10
    await runConcurrent(targets, 10, async (post) => {
        try {
            const page = await fetchPageContent(config, post.url);
            const analysis = calculatePostPriority(post.title, page.content);
            postMap.set(post.url, { 
                ...post, 
                content: page.content, 
                priority: analysis.priority, 
                monetizationStatus: analysis.status,
                postType: analysis.type
            });
            processed++;
            setAuditProgress(Math.floor((processed / targets.length) * 100));
            // Throttle state updates for performance
            if (processed % 15 === 0) onStateChange({ ...savedState, posts: Array.from(postMap.values()) });
        } catch(e) {}
    });
    
    onStateChange({ url: sitemapUrl, posts: Array.from(postMap.values()), lastScanned: Date.now() });
    setStatus('idle');
    setAuditProgress(0);
    Toastify({ text: "Sovereign Audit Complete", style: { background: "#10b981" } }).showToast();
  };

  const filtered = useMemo(() => {
    if (activeTab === 'critical') return savedState.posts.filter(p => p.priority === 'critical');
    if (activeTab === 'monetized') return savedState.posts.filter(p => p.monetizationStatus === 'monetized');
    return savedState.posts;
  }, [savedState.posts, activeTab]);

  return (
    <div className="flex h-full bg-dark-950 animate-fade-in">
      {/* Sidebar Control Hub */}
      <div className="w-80 bg-dark-900 border-r border-dark-800 p-10 hidden md:flex flex-col gap-10 shadow-3xl relative z-10">
          <div className="space-y-2">
              <h1 className="text-4xl font-black text-white tracking-tighter">Amz<span className="text-brand-500">Pilot</span></h1>
              <p className="text-[11px] font-black uppercase tracking-[6px] text-gray-600">Architect v70.1</p>
          </div>

          <div className="space-y-6">
              <div onClick={() => setActiveTab('critical')} className={`p-8 rounded-[40px] border-2 cursor-pointer transition-all duration-500 ${activeTab==='critical'?'bg-red-500/10 border-red-500 shadow-2xl shadow-red-500/20':'bg-dark-950 border-dark-800 hover:border-red-500/40'}`}>
                  <div className="text-[11px] text-red-400 uppercase font-black tracking-widest mb-2 text-center">Urgent Gaps</div>
                  <div className="text-5xl font-black text-white leading-none text-center">{savedState.posts.filter(p => p.priority === 'critical').length}</div>
              </div>
              <div onClick={() => setActiveTab('monetized')} className={`p-8 rounded-[40px] border-2 cursor-pointer transition-all duration-500 ${activeTab==='monetized'?'bg-green-500/10 border-green-500 shadow-2xl shadow-green-500/20':'bg-dark-950 border-dark-800 hover:border-green-500/40'}`}>
                  <div className="text-[11px] text-green-400 uppercase font-black tracking-widest mb-2 text-center">Monetized</div>
                  <div className="text-5xl font-black text-white leading-none text-center">{savedState.posts.filter(p => p.monetizationStatus === 'monetized').length}</div>
              </div>
          </div>

          <button onClick={() => runDeepAudit(savedState.posts)} className="mt-auto w-full bg-white text-dark-950 py-6 rounded-2xl text-[12px] font-black uppercase tracking-widest shadow-2xl hover:scale-105 active:scale-95 transition-all">
            {status === 'auditing' ? `Auditing ${auditProgress}%` : 'Re-Audit Assets'}
          </button>
      </div>

      <div className="flex-1 flex flex-col overflow-hidden relative z-0">
        <header className="p-10 border-b border-dark-800 bg-dark-900/40 backdrop-blur-3xl shadow-xl">
            <form onSubmit={handleFetch} className="flex gap-6 max-w-6xl mx-auto">
                <input 
                  type="text" 
                  value={sitemapUrl} 
                  onChange={e => setSitemapUrl(e.target.value)} 
                  placeholder="Domain or Sitemap (e.g. site.com)" 
                  className="flex-1 bg-dark-950 border border-dark-700 rounded-3xl px-8 py-6 text-white focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500 outline-none shadow-2xl transition-all font-medium text-lg placeholder-gray-600"
                />
                <button type="submit" disabled={status !== 'idle'} className="bg-brand-600 text-white font-black px-12 rounded-3xl uppercase tracking-[4px] text-[12px] shadow-3xl hover:bg-brand-500 hover:scale-105 transition-all disabled:opacity-50 min-w-[200px]">
                  {status === 'scanning' ? <i className="fa-solid fa-satellite-dish animate-bounce text-xl"></i> : status === 'auditing' ? <span className="flex items-center gap-2"><i className="fa-solid fa-sync fa-spin"></i> {auditProgress}%</span> : 'Discover'}
                </button>
            </form>
        </header>

        <div className="flex-1 overflow-y-auto p-12 space-y-8 pb-32">
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-12">
                  <h2 className="text-[14px] font-black uppercase tracking-[12px] text-gray-600">Intelligence Node Registry</h2>
                  <div className="flex bg-dark-900/50 p-1.5 rounded-full border border-dark-800">
                      {['all', 'critical', 'monetized'].map(t => (
                          <button key={t} onClick={() => setActiveTab(t as any)} className={`px-10 py-3 rounded-full text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === t ? 'bg-white text-dark-950 shadow-2xl' : 'text-gray-500 hover:text-white'}`}>{t}</button>
                      ))}
                  </div>
              </div>

              {filtered.length === 0 ? (
                <div className="py-40 text-center space-y-6 bg-dark-900/20 rounded-[64px] border-2 border-dashed border-dark-800">
                  <div className="text-6xl text-dark-800"><i className="fa-solid fa-radar"></i></div>
                  <p className="text-gray-600 font-black uppercase tracking-[10px]">No Content Detected</p>
                  <p className="text-xs text-gray-600 max-w-md mx-auto">Enter a valid domain or sitemap XML. If using a custom WordPress setup, ensure WP-REST API is enabled.</p>
                </div>
              ) : (
                <div className="space-y-6">
                  {filtered.map(post => (
                      <div key={post.id} className="bg-dark-900/80 border border-dark-800 rounded-[48px] p-10 flex items-center justify-between group hover:border-brand-500 hover:bg-dark-900 transition-all duration-500 shadow-2xl">
                          <div className="flex-1 min-w-0 pr-12">
                              <div className="flex items-center gap-4 mb-4">
                                  {post.priority === 'critical' && <span className="bg-red-500/10 text-red-500 text-[10px] font-black px-5 py-2 rounded-full border border-red-500/30 uppercase tracking-[2px]">High Priority Gaps</span>}
                                  {post.monetizationStatus === 'monetized' && <span className="bg-green-500/10 text-green-500 text-[10px] font-black px-5 py-2 rounded-full border border-green-500/30 uppercase tracking-[2px]">Revenue Active</span>}
                                  <span className="text-[10px] text-gray-600 font-black uppercase tracking-widest">{post.postType}</span>
                              </div>
                              <h3 className="text-3xl font-black text-white truncate tracking-tighter group-hover:text-brand-400 transition-all">{post.title}</h3>
                              <a 
                                href={post.url} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-[12px] font-mono text-gray-500 hover:text-brand-400 truncate mt-3 block w-fit transition-all border-b border-transparent hover:border-brand-500/30 pb-0.5"
                              >
                                {post.url}
                              </a>
                          </div>
                          <button onClick={() => onPostSelect(post)} className="bg-white text-dark-950 font-black px-14 py-6 rounded-[28px] uppercase tracking-[4px] text-[12px] shadow-3xl hover:bg-brand-500 hover:text-white hover:scale-105 active:scale-95 transition-all">Edit Post</button>
                      </div>
                  ))}
                </div>
              )}
            </div>
        </div>
      </div>
    </div>
  );
};
