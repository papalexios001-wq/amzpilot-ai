
import { ProductDetails, AppConfig, BlogPost, PostPriority, PostType, DeploymentMode, ComparisonData } from './types';
import { GoogleGenAI, Type } from '@google/genai';

// SOTA Intelligence Cache - Persistent across sessions
const CACHE_KEYS = {
  PRODUCTS: 'amzwp_cache_products_v3',
  ANALYSIS: 'amzwp_cache_analysis_v3'
};

export const IntelligenceCache = {
  getProducts: (): Record<string, ProductDetails> => {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEYS.PRODUCTS) || '{}');
    } catch (e) {
      return {};
    }
  },
  setProduct: (asin: string, data: ProductDetails) => {
    const cache = IntelligenceCache.getProducts();
    cache[asin] = data;
    localStorage.setItem(CACHE_KEYS.PRODUCTS, JSON.stringify(cache));
  },
  getAnalysis: (contentHash: string): { products: ProductDetails[], comparison?: ComparisonData } | null => {
    try {
      const cache = JSON.parse(localStorage.getItem(CACHE_KEYS.ANALYSIS) || '{}');
      return cache[contentHash] || null;
    } catch (e) {
      return null;
    }
  },
  setAnalysis: (contentHash: string, data: { products: ProductDetails[], comparison?: ComparisonData }) => {
    try {
      const cache = JSON.parse(localStorage.getItem(CACHE_KEYS.ANALYSIS) || '{}');
      cache[contentHash] = data;
      const keys = Object.keys(cache);
      if (keys.length > 100) delete cache[keys[0]];
      localStorage.setItem(CACHE_KEYS.ANALYSIS, JSON.stringify(cache));
    } catch (e) {}
  },
  clear: () => {
    localStorage.removeItem(CACHE_KEYS.PRODUCTS);
    localStorage.removeItem(CACHE_KEYS.ANALYSIS);
  }
};

export const SecureStorage = {
  encrypt: (text: string) => text ? btoa(text.split('').map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ (i % 255))).join('')) : '',
  decrypt: (cipher: string) => cipher ? atob(cipher).split('').map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ (i % 255))).join('') : ''
};

/**
 * Enterprise Proxy Orchestrator
 */
const fetchWithProxy = async (url: string, timeout = 15000): Promise<string> => {
    const cleanUrl = url.trim().replace(/^https?:\/\//i, 'https://');
    const proxies = [
        (u: string) => `https://corsproxy.io/?${encodeURIComponent(u)}`,
        (u: string) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`,
        (u: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
        (u: string) => `https://thingproxy.freeboard.io/fetch/${u}`
    ];
    
    let lastError = "";
    for (let i = 0; i < proxies.length; i++) {
        const proxyFn = proxies[i];
        try {
            const proxyUrl = proxyFn(cleanUrl);
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), timeout);
            
            const res = await fetch(proxyUrl, { 
                signal: controller.signal,
                headers: { 'Accept': 'application/xml, text/xml, application/json, */*' }
            });
            clearTimeout(id);

            if (!res.ok) {
                lastError = `HTTP ${res.status}`;
                await new Promise(r => setTimeout(r, 200 + Math.random() * 500));
                continue;
            }
            if (proxyUrl.includes('allorigins')) {
                const json = await res.json();
                return json.contents;
            }
            return await res.text();
        } catch (e: any) {
            lastError = e.message;
            console.warn(`Vector pivot ${i+1}/${proxies.length} failed: ${lastError}`);
        }
    }
    throw new Error(`Sovereign access failure: ${lastError || "All vectors blocked by host firewall"}`);
};

export const fetchRawPostContent = async (config: AppConfig, id: number, url: string): Promise<{ content: string; resolvedId: number }> => {
    const wpUrl = (config.wpUrl || "").replace(/\/$/, "");
    const auth = btoa(`${config.wpUser || ""}:${config.wpAppPassword || ""}`);
    const slug = (url || "").replace(/\/$/, '').split('/').pop() || "";
    
    // Attempt to fetch via WordPress API first (Direct then Proxy)
    if (config.wpUrl) {
        const apiUrl = `${wpUrl}/wp-json/wp/v2/posts?slug=${slug}&_fields=id,content,title`;
        const authHeader: HeadersInit = config.wpUser ? { 'Authorization': `Basic ${auth}` } : {};

        // 1. Direct API Attempt
        try {
            const res = await fetch(apiUrl, { 
                headers: authHeader, 
                signal: AbortSignal.timeout(10000) 
            });
            if (res.ok) {
                const data = await res.json();
                if (data && data.length > 0) return { content: data[0].content.rendered || "", resolvedId: data[0].id };
            }
        } catch (e) {
             console.warn("Direct API fetch failed, engaging proxy vector for ID resolution...");
        }

        // 2. Proxy API Attempt (To ensure we get the ID even if CORS blocks direct)
        try {
             const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(apiUrl)}`;
             const res = await fetch(proxyUrl, { 
                 headers: authHeader,
                 signal: AbortSignal.timeout(10000)
             });
             if (res.ok) {
                 const data = await res.json();
                 if (data && data.length > 0) return { content: data[0].content.rendered || "", resolvedId: data[0].id };
             }
        } catch(e) {
             console.warn("Proxy API fetch failed.", e);
        }
    }

    // 3. Fallback: HTML Scraping (We might lose the ID if not in metadata, but we get content)
    try {
        const html = await fetchWithProxy(url);
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        
        // Try to find ID in body class or link rel shortlink
        let scrapedId = id;
        try {
            // Try shortlink: <link rel="shortlink" href="http://example.com/?p=123">
            const shortlink = doc.querySelector('link[rel="shortlink"]');
            if (shortlink) {
                const href = shortlink.getAttribute('href');
                const match = href?.match(/[?&]p=(\d+)/);
                if (match && match[1]) scrapedId = parseInt(match[1]);
            } else {
                // Try body class: postid-123
                const bodyClass = doc.body.className;
                const match = bodyClass.match(/postid-(\d+)/);
                if (match && match[1]) scrapedId = parseInt(match[1]);
            }
        } catch(e) {}

        const selectors = ['.entry-content', 'article', 'main', '#content', '.post-content', '.post', '.content', '.entry-body'];
        let extractedContent = "";
        for (const sel of selectors) {
            const el = doc.querySelector(sel);
            if (el && el.innerHTML.length > extractedContent.length) extractedContent = el.innerHTML;
        }
        return { content: extractedContent || doc.body.innerHTML || "", resolvedId: scrapedId || 999 };
    } catch (e) { throw new Error("Content acquisition blocked: Target unreachable via all protocols."); }
};

export const fetchPageContent = async (config: AppConfig, url: string): Promise<{ id: number; title: string; content: string }> => {
    const result = await fetchRawPostContent(config, 0, url);
    return { id: result.resolvedId, title: "Post", content: result.content };
};

export const fetchAndParseSitemap = async (url: string, config: AppConfig): Promise<BlogPost[]> => {
    let targetUrl = url.trim();
    if (!targetUrl.startsWith('http')) targetUrl = `https://${targetUrl}`;

    // 1. Try WP API if configured
    if (config.wpUrl && config.wpUser && config.wpAppPassword && targetUrl.includes(config.wpUrl)) {
        try {
            const wpBase = config.wpUrl.replace(/\/$/, "");
            const auth = btoa(`${config.wpUser}:${config.wpAppPassword}`);
            const res = await fetch(`${wpBase}/wp-json/wp/v2/posts?per_page=50&_fields=id,link,title,status,type`, {
                headers: { 'Authorization': `Basic ${auth}` },
                signal: AbortSignal.timeout(10000)
            });
            
            if (res.ok) {
                const data = await res.json();
                return data.map((p: any) => ({
                    id: p.id,
                    title: p.title?.rendered || "Untitled",
                    url: p.link,
                    status: p.status === 'publish' ? 'publish' : 'draft',
                    content: '',
                    priority: 'medium',
                    postType: 'unknown',
                    monetizationStatus: 'analyzing'
                }));
            }
        } catch (e) {
            console.warn("WP API Direct Link Failed, switching to Sovereign Proxy", e);
        }
    }

    // 2. Fetch Sitemap Content
    let xml = "";
    try {
        const res = await fetch(targetUrl, { headers: { 'Accept': 'application/xml, text/xml' } });
        if (res.ok) {
             xml = await res.text();
        } else {
             throw new Error("Direct fetch failed");
        }
    } catch (e) {
        xml = await fetchWithProxy(targetUrl);
    }

    // 3. Parse XML
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");
    
    const parseError = doc.querySelector("parsererror");
    if (parseError) {
        throw new Error("Invalid Sitemap XML Format");
    }

    // Check for Sitemap Index
    const sitemaps = Array.from(doc.querySelectorAll("sitemap loc"));
    if (sitemaps.length > 0) {
        const subSitemap = sitemaps.find(n => (n.textContent || "").includes('post-sitemap'))?.textContent 
                        || sitemaps[0].textContent;
        if (subSitemap && subSitemap !== targetUrl) {
            return fetchAndParseSitemap(subSitemap, config);
        }
    }

    const locs = Array.from(doc.querySelectorAll("url loc"));
    if (locs.length === 0) {
        throw new Error("No URLs found in sitemap");
    }

    const posts: BlogPost[] = locs.map((locNode, idx) => {
        const u = locNode.textContent || "";
        if (!u) return null;
        if (u.match(/\.(jpg|png|gif|jpeg|pdf|css|js)$/i)) return null;

        let title = "Detected Asset";
        try {
            const slug = u.split('/').filter(s => s).pop();
            if (slug) {
                title = slug.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
            }
        } catch(e) {}

        return {
            id: Date.now() + idx, // Temp ID for React keys, must be resolved later
            title,
            url: u,
            status: 'publish',
            content: '',
            priority: 'medium',
            postType: 'unknown',
            monetizationStatus: 'analyzing'
        } as BlogPost;
    }).filter((p): p is BlogPost => p !== null);

    return posts;
};

export const generateComparisonTableHtml = (data: ComparisonData, products: ProductDetails[], affiliateTag: string): string => {
    const sortedProducts = data.productIds
        .map(id => products.find(p => p.id === id))
        .filter(Boolean) as ProductDetails[];
    
    if (sortedProducts.length === 0) return '';

    const finalTag = (affiliateTag || "tag-20").trim();
    const cols = sortedProducts.length;

    return `<!-- wp:html -->
<style>
.comp-table-v1 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 4rem 0; border: 1px solid #e2e8f0; border-radius: 24px; overflow: hidden; background: #fff; box-shadow: 0 20px 50px -10px rgba(0,0,0,0.05); }
.comp-header { background: #0f172a; padding: 20px; text-align: center; color: #fff; font-size: 14px; font-weight: 900; letter-spacing: 2px; text-transform: uppercase; }
.comp-grid { display: grid; gap: 1px; background: #f1f5f9; }
.comp-col { background: #fff; padding: 30px 20px; display: flex; flex-direction: column; align-items: center; text-align: center; position: relative; }
.comp-img { height: 160px; width: auto; object-fit: contain; margin-bottom: 20px; filter: drop-shadow(0 10px 20px rgba(0,0,0,0.1)); transition: transform 0.3s ease; }
.comp-col:hover .comp-img { transform: scale(1.05); }
.comp-title { font-size: 16px; font-weight: 800; color: #0f172a; line-height: 1.3; margin-bottom: 10px; height: 42px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.comp-badge { position: absolute; top: 0; left: 50%; transform: translate(-50%, -50%); background: #2563eb; color: #fff; padding: 5px 15px; border-radius: 20px; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; box-shadow: 0 4px 10px rgba(37,99,235,0.3); white-space: nowrap; }
.comp-spec-row { display: grid; gap: 1px; background: #f1f5f9; border-top: 1px solid #f1f5f9; }
.comp-spec-cell { background: #fff; padding: 15px; text-align: center; font-size: 13px; color: #64748b; font-weight: 500; display: flex; align-items: center; justify-content: center; flex-direction: column; }
.comp-spec-label { font-size: 9px; font-weight: 900; color: #94a3b8; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 1px; }
.comp-price { font-size: 24px; font-weight: 900; color: #0f172a; margin: 15px 0; letter-spacing: -1px; }
.comp-btn { background: #0f172a; color: #fff !important; text-decoration: none !important; padding: 12px 24px; border-radius: 12px; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; transition: all 0.3s ease; display: inline-block; width: 100%; max-width: 180px; }
.comp-btn:hover { background: #2563eb; transform: translateY(-2px); box-shadow: 0 10px 20px -5px rgba(37,99,235,0.4); }

@media (min-width: 768px) {
  .comp-grid { grid-template-columns: repeat(${cols}, 1fr); }
  .comp-spec-row { grid-template-columns: repeat(${cols}, 1fr); }
}
@media (max-width: 767px) {
  .comp-grid, .comp-spec-row { display: flex; flex-direction: column; }
  .comp-col { border-bottom: 8px solid #f8fafc; }
  .comp-spec-row { display: none; }
}
</style>
<div class="comp-table-v1">
    <div class="comp-header">${data.title}</div>
    <div class="comp-grid">
        ${sortedProducts.map((p, idx) => `
        <div class="comp-col">
            ${idx === 0 ? '<div class="comp-badge">Top Pick</div>' : ''}
            <a href="https://www.amazon.com/dp/${p.asin}?tag=${finalTag}" target="_blank" rel="nofollow sponsored">
                <img src="${p.imageUrl}" class="comp-img" alt="${p.title}" />
            </a>
            <div class="comp-title">${p.title}</div>
            <div style="color:#f59e0b; font-size:14px; margin-bottom:5px;">${'★'.repeat(Math.round(p.rating))}</div>
            <div class="comp-price">${p.price}</div>
            <a href="https://www.amazon.com/dp/${p.asin}?tag=${finalTag}" target="_blank" rel="nofollow sponsored" class="comp-btn">Check Price</a>
        </div>
        `).join('')}
    </div>
    ${data.specs.map(specKey => `
    <div class="comp-spec-row">
        ${sortedProducts.map(p => `
        <div class="comp-spec-cell">
            <span class="comp-spec-label">${specKey}</span>
            <span style="color:#0f172a; font-weight:700;">${p.specs?.[specKey] || '-'}</span>
        </div>
        `).join('')}
    </div>
    `).join('')}
</div>
<!-- /wp:html -->`;
};

export const generateProductBoxHtml = (product: ProductDetails, affiliateTag: string, mode: DeploymentMode = 'ELITE_BENTO'): string => {
  const finalTag = (affiliateTag || "tag-20").trim();
  const asin = (product.asin || "").trim();
  const link = `https://www.amazon.com/dp/${asin}?tag=${finalTag}`;
  const stars = Math.round(product.rating || 5);
  const starsStr = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  
  // --- TACTICAL LINK (Slim SOTA Version) ---
  if (mode === 'TACTICAL_LINK') {
      return `<!-- wp:html -->
<style>
.t-link-box { margin: 2rem 0; border: 1px solid #e2e8f0; border-radius: 16px; background: #fff; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); transition: all 0.3s ease; display: flex; align-items: center; overflow: hidden; padding: 16px; font-family: -apple-system, system-ui, sans-serif; position: relative; }
.t-link-box:hover { transform: translateY(-2px); box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1); border-color: #3b82f6; }
.t-bar { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: #2563eb; }
.t-img-wrap { width: 80px; height: 80px; background: #f8fafc; border-radius: 12px; display: flex; align-items: center; justify-content: center; border: 1px solid #f1f5f9; flex-shrink: 0; padding: 5px; margin-right: 20px; }
.t-img { max-width: 100%; max-height: 100%; object-fit: contain; mix-blend-mode: multiply; }
.t-content { flex: 1; min-width: 0; margin-right: 20px; }
.t-badge { display: inline-block; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; color: #2563eb; background: #eff6ff; padding: 2px 6px; border-radius: 4px; margin-bottom: 4px; }
.t-title { font-size: 16px; font-weight: 800; color: #0f172a; line-height: 1.25; margin: 0 0 4px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-desc { font-size: 13px; color: #64748b; margin: 0; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.t-action { flex-shrink: 0; text-align: right; }
.t-price { display: block; font-size: 20px; font-weight: 900; color: #0f172a; margin-bottom: 4px; }
.t-btn { display: inline-block; background: #0f172a; color: #fff !important; padding: 10px 24px; border-radius: 8px; text-decoration: none !important; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; transition: background 0.2s; }
.t-btn:hover { background: #2563eb; }

@media (max-width: 640px) {
  .t-link-box { flex-direction: column; text-align: center; padding: 24px; }
  .t-bar { width: 100%; height: 4px; bottom: auto; }
  .t-img-wrap { margin: 0 0 16px 0; width: 100px; height: 100px; }
  .t-content { margin: 0 0 16px 0; }
  .t-title { white-space: normal; }
  .t-desc { display: none; }
  .t-action { width: 100%; }
  .t-btn { display: block; width: 100%; }
}
</style>
<div class="t-link-box">
  <div class="t-bar"></div>
  <div class="t-img-wrap">
     <img src="${product.imageUrl}" alt="${product.title}" class="t-img" />
  </div>
  <div class="t-content">
     <div class="t-badge">Top Pick</div>
     <h3 class="t-title">${product.title}</h3>
     <p class="t-desc">${product.verdict || "Expert choice for high performance."}</p>
  </div>
  <div class="t-action">
     <span class="t-price">${product.price}</span>
     <a href="${link}" target="_blank" rel="nofollow sponsored" class="t-btn">View Deal &rarr;</a>
  </div>
</div>
<!-- /wp:html -->`;
  }

  // --- ELITE BENTO (Enterprise SOTA) ---
  const claimsHtml = (product.evidenceClaims || ["Premium Quality", "Top Rated"])
    .slice(0, 4)
    .map(c => `<div class="s-claim"><svg class="s-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg> <span>${c}</span></div>`)
    .join('');

  const faqHtml = (product.faqs || []).slice(0, 2).map(f => `
    <div class="s-faq">
      <div class="s-faq-q"><span class="s-dot"></span>${f.question}</div>
      <div class="s-faq-a">${f.answer}</div>
    </div>
  `).join('');

  return `<!-- wp:html -->
<style>
/* SOTA Box Styles - Enterprise v3 */
.s-box { 
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; 
  background: #fff; 
  border: 1px solid #e2e8f0; 
  border-radius: 24px; 
  overflow: hidden; 
  margin: 3rem auto; 
  max-width: 950px; 
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.05), 0 10px 10px -5px rgba(0, 0, 0, 0.02);
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}
.s-box:hover { transform: translateY(-4px); box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.15); border-color: #cbd5e1; }
.s-grid { display: flex; flex-direction: column; }
.s-visual { background: linear-gradient(180deg, #f8fafc 0%, #fff 100%); padding: 40px; border-bottom: 1px solid #f1f5f9; position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.s-badge { position: absolute; top: 0; right: 0; background: #0f172a; color: #fff; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; padding: 8px 20px; border-bottom-left-radius: 16px; z-index: 10; }
.s-img-link { display: block; width: 100%; text-align: center; margin: 20px 0; }
.s-img { max-width: 100%; height: auto; max-height: 280px; object-fit: contain; filter: drop-shadow(0 15px 25px rgba(0,0,0,0.1)); transition: transform 0.4s ease; }
.s-box:hover .s-img { transform: scale(1.05) rotate(-1deg); }
.s-meta { color: #64748b; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; margin-top: 10px; }
.s-content { padding: 40px; background: #fff; display: flex; flex-direction: column; justify-content: center; }
.s-cat { display: inline-block; background: #eff6ff; color: #2563eb; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; padding: 4px 10px; border-radius: 6px; margin-bottom: 12px; }
.s-title { font-size: 28px; line-height: 1.2; font-weight: 800; color: #0f172a; margin: 0 0 16px 0; letter-spacing: -0.5px; }
.s-verdict { border-left: 4px solid #e2e8f0; padding-left: 20px; margin-bottom: 24px; font-size: 15px; color: #475569; font-style: italic; line-height: 1.6; }
.s-claims { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 32px; }
.s-claim { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: #334155; text-transform: uppercase; letter-spacing: 0.5px; }
.s-icon { width: 14px; height: 14px; color: #16a34a; flex-shrink: 0; }
.s-action { border-top: 1px solid #f1f5f9; padding-top: 24px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 20px; }
.s-price-grp { text-align: left; }
.s-lbl { font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px; display: block; margin-bottom: 4px; }
.s-price { font-size: 32px; font-weight: 900; color: #0f172a; line-height: 1; letter-spacing: -1px; }
.s-btn { background: #0f172a; color: #fff !important; text-decoration: none !important; padding: 18px 36px; border-radius: 14px; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; transition: all 0.2s ease; display: inline-flex; align-items: center; gap: 10px; box-shadow: 0 10px 20px -10px rgba(15, 23, 42, 0.5); }
.s-btn:hover { background: #2563eb; transform: translateY(-2px); box-shadow: 0 15px 30px -10px rgba(37, 99, 235, 0.5); }
.s-arrow { width: 16px; height: 16px; fill: currentColor; }
.s-extras { background: #f8fafc; padding: 24px 40px; border-top: 1px solid #e2e8f0; }
.s-extra-head { font-size: 10px; font-weight: 900; color: #94a3b8; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 16px; display: flex; align-items: center; gap: 8px; }
.s-faq-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.s-faq { background: #fff; border: 1px solid #e2e8f0; padding: 16px; border-radius: 12px; }
.s-faq-q { font-size: 12px; font-weight: 800; color: #1e293b; margin-bottom: 6px; display: flex; align-items: center; gap: 6px; }
.s-dot { width: 6px; height: 6px; background: #3b82f6; border-radius: 50%; display: inline-block; }
.s-faq-a { font-size: 12px; color: #64748b; line-height: 1.5; }

/* Desktop */
@media (min-width: 768px) {
  .s-grid { flex-direction: row; }
  .s-visual { width: 40%; border-bottom: 0; border-right: 1px solid #f1f5f9; padding: 50px; }
  .s-content { width: 60%; padding: 50px; }
  .s-title { font-size: 36px; }
  .s-price { font-size: 42px; }
}
/* Mobile Optimize */
@media (max-width: 767px) {
  .s-box { border-radius: 16px; margin: 2rem 0; }
  .s-badge { font-size: 9px; padding: 6px 12px; }
  .s-visual { padding: 30px; }
  .s-img { max-height: 200px; }
  .s-content { padding: 24px; }
  .s-title { font-size: 24px; }
  .s-claims { grid-template-columns: 1fr; }
  .s-action { flex-direction: column; text-align: center; }
  .s-price-grp { width: 100%; text-align: center; margin-bottom: 10px; }
  .s-btn { width: 100%; justify-content: center; padding: 20px; }
  .s-extras { padding: 24px; }
  .s-faq-grid { grid-template-columns: 1fr; }
}
</style>

<div class="s-box">
  <div class="s-badge">Editor's Choice</div>
  <div class="s-grid">
    <div class="s-visual">
       <div style="position: absolute; top: 20px; left: 20px; display: flex; gap: 5px; align-items: center; background: #fff; border: 1px solid #f1f5f9; padding: 4px 8px; border-radius: 6px;">
          <span style="color: #f59e0b; font-size: 12px;">${starsStr}</span>
          <span style="font-size: 9px; font-weight: 700; color: #64748b;">(${product.reviewCount}+)</span>
       </div>
       <a href="${link}" target="_blank" rel="nofollow sponsored" class="s-img-link">
          <img src="${product.imageUrl}" alt="${product.title}" class="s-img" />
       </a>
       <div class="s-meta">Official ${product.brand} Asset</div>
    </div>
    <div class="s-content">
       <div><span class="s-cat">${product.category || "Top Rated"}</span></div>
       <h2 class="s-title">${product.title}</h2>
       <div class="s-verdict">"${product.verdict || "Designed for maximum performance."}"</div>
       
       <div class="s-claims">${claimsHtml}</div>
       
       <div class="s-action">
          <div class="s-price-grp">
             <span class="s-lbl">Market Price</span>
             <span class="s-price">${product.price}</span>
          </div>
          <a href="${link}" target="_blank" rel="nofollow sponsored" class="s-btn">
             Check Price <svg class="s-arrow" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </a>
       </div>
    </div>
  </div>
  ${product.faqs && product.faqs.length > 0 ? `
  <div class="s-extras">
     <div class="s-extra-head"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg> Technical Intelligence</div>
     <div class="s-faq-grid">${faqHtml}</div>
  </div>` : ''}
</div>
<!-- /wp:html -->`;
};

// Enterprise JSON Sanitizer to prevent parse errors from AI Markdown pollution
const cleanAndParseJSON = (text: string) => {
    try {
        return JSON.parse(text);
    } catch (e) {
        // Aggressively strip markdown code blocks
        const clean = text.replace(/```json\s*|\s*```/g, "").trim();
        try {
            return JSON.parse(clean);
        } catch (e2) {
            console.error("Malformed JSON payload:", text);
            throw new Error("AI Response Malformed: Unable to parse monetization nodes.");
        }
    }
};

export const analyzeContentAndFindProduct = async (title: string, htmlContent: string, config: AppConfig): Promise<{ detectedProducts: ProductDetails[]; product: ProductDetails | null; comparison?: ComparisonData }> => {
    if (!process.env.API_KEY) throw new Error("API Key Missing. Please check your deployment environment variables.");

    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const contentHash = `v3_${title}_${htmlContent.length}`;
    const cachedResults = IntelligenceCache.getAnalysis(contentHash);
    
    // Check Cache first
    if (cachedResults) return { 
        detectedProducts: cachedResults.products, 
        product: cachedResults.products[0] || null, 
        comparison: cachedResults.comparison 
    };

    const context = (htmlContent || "").replace(/<[^>]*>/g, ' ').substring(0, 18000);
    const selectedModel = config.aiModel || 'gemini-3-flash-preview';

    let retryCount = 0;
    const maxRetries = 2;
    let responseText = "";

    // Enterprise Retry Logic with Exponential Backoff
    while (retryCount <= maxRetries) {
        try {
            const response = await ai.models.generateContent({
                model: selectedModel,
                // SOTA Architecture: Use explicit user role structure and systemInstruction field
                contents: [
                    {
                        role: 'user',
                        parts: [
                            { text: `Input: "${title}"\nContext: ${context}` }
                        ]
                    }
                ],
                config: { 
                    systemInstruction: `SYSTEM: Authority Architect v70.0. 
                    CRITICAL TASK: Extract highly relevant Amazon products mentioned in the text.
                    LIMIT: Return MAX 10 products. Only the most confident matches.
                    
                    IF THIS IS A REVIEW OR COMPARISON ARTICLE:
                    Identify the top 2-3 products for a comparison table. Extract technical specs (e.g. Weight, Battery, Power) that are comparable.`,
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            products: {
                                type: Type.ARRAY,
                                items: {
                                    type: Type.OBJECT,
                                    properties: {
                                        productName: { type: Type.STRING },
                                        brand: { type: Type.STRING },
                                        category: { type: Type.STRING },
                                        verdict: { type: Type.STRING },
                                        evidenceClaims: { type: Type.ARRAY, items: { type: Type.STRING } },
                                        entities: { type: Type.ARRAY, items: { type: Type.STRING } },
                                        // Changed 'specs' to ARRAY of Key-Value to avoid Map/Object strictness issues in Gemini Schema validation
                                        specs: { 
                                            type: Type.ARRAY,
                                            items: {
                                                type: Type.OBJECT,
                                                properties: {
                                                    name: { type: Type.STRING },
                                                    value: { type: Type.STRING }
                                                }
                                            }
                                        },
                                        faqs: { 
                                            type: Type.ARRAY, 
                                            items: { 
                                                type: Type.OBJECT, 
                                                properties: { 
                                                    question: { type: Type.STRING }, 
                                                    answer: { type: Type.STRING } 
                                                } 
                                            } 
                                        }
                                    }
                                }
                            },
                            comparison: {
                                type: Type.OBJECT,
                                properties: {
                                    title: { type: Type.STRING, description: "e.g. Top 3 Gaming Laptops Showdown" },
                                    productNames: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Exact names from the products array" },
                                    specs: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Keys of specs to compare, e.g. 'Weight', 'CPU'" }
                                }
                            }
                        }
                    }
                }
            });
            
            if (response.text) {
                responseText = response.text;
                break;
            } else {
                throw new Error("Empty response from AI Model");
            }
        } catch (e: any) {
            retryCount++;
            console.warn(`AI Generation Attempt ${retryCount} failed:`, e);
            if (retryCount > maxRetries) throw new Error(`AI Model Failure: ${e.message || "Timeout/Quota Exceeded"}`);
            // Wait 1s, then 2s
            await new Promise(r => setTimeout(r, retryCount * 1000));
        }
    }
    
    const data = cleanAndParseJSON(responseText);
    
    // EFFICIENCY LIMIT: Slice to top 10 before processing
    const productsToProcess = (data.products || []).slice(0, 10);

    const processed = await Promise.all(productsToProcess.map(async (d: any) => {
        const amz = await searchAmazonProduct(d.productName, config.serpApiKey || '');
        
        // Convert array specs back to object map for internal logic if needed, or keep as is.
        // For compatibility with existing types, we construct a simple map.
        const specMap: Record<string, string> = {};
        if (d.specs && Array.isArray(d.specs)) {
            d.specs.forEach((s: any) => {
                if(s.name && s.value) specMap[s.name] = s.value;
            });
        }

        return {
            id: Math.random().toString(36).substr(2, 9),
            asin: amz.asin || "",
            title: (amz.title || d.productName).substring(0, 80),
            brand: amz.brand || d.brand || "Selection",
            category: d.category || "Performance Pick",
            price: amz.price || "Check Price",
            imageUrl: amz.imageUrl || 'https://via.placeholder.com/800x800.png?text=Image+Acquisition+In+Progress',
            rating: amz.rating || 4.9,
            reviewCount: amz.reviewCount || 1000,
            prime: amz.prime || true,
            verdict: d.verdict,
            evidenceClaims: d.evidenceClaims,
            faqs: d.faqs,
            entities: d.entities,
            specs: specMap, // Use the converted map
            insertionIndex: -1,
            deploymentMode: 'ELITE_BENTO'
        } as ProductDetails;
    }));

    // Post-Process Comparison Data to use IDs
    let comparisonData: ComparisonData | undefined = undefined;
    if (data.comparison && data.comparison.productNames && data.comparison.productNames.length > 1) {
        const ids = data.comparison.productNames.map((name: string) => {
            const p = processed.find(p => p.title.includes(name) || name.includes(p.title) || p.title === name);
            return p ? p.id : null;
        }).filter(Boolean) as string[];
        
        if (ids.length >= 2) {
            comparisonData = {
                title: data.comparison.title || "Verdict Comparison",
                productIds: ids.slice(0, 3), // Max 3 for table
                specs: data.comparison.specs || []
            };
        }
    }

    IntelligenceCache.setAnalysis(contentHash, { products: processed, comparison: comparisonData });
    return { detectedProducts: processed, product: processed[0] || null, comparison: comparisonData };
};

export const splitContentIntoBlocks = (html: string): string[] => {
    if (!html) return [];
    const parts = html.split(/(<!-- \/?wp:.*? -->)/g).filter(p => p !== undefined && p !== "");
    const blocks: string[] = [];
    let current = "";
    for (const part of parts) {
        if (part.startsWith('<!-- wp:')) {
            if (current.trim()) blocks.push(current);
            current = part;
        } else if (part.startsWith('<!-- /wp:')) {
            current += part;
            blocks.push(current);
            current = "";
        } else {
            current += part;
        }
    }
    if (current.trim()) blocks.push(current);
    if (blocks.length < 2) return html.split(/<\/p>|(?=<h[1-6]>)/i).filter(Boolean).map(s => s.trim().endsWith('</p>') ? s : s + '</p>');
    return blocks;
};

export const insertIntoContent = (html: string, products: ProductDetails[], config: AppConfig): string => {
    let clean = (html || "").replace(/<!-- wp:html -->[\s\S]*?<!-- \/wp:html -->/g, (match) => {
        return (match.includes('auth-v60') || match.includes('tact-v70') || match.includes('comp-table-v1') || match.includes('s-box') || match.includes('t-link-box')) ? '' : match;
    });
    const blocks = splitContentIntoBlocks(clean);
    const output = [...blocks];
    const sorted = [...products].filter(p => p.insertionIndex !== -1).sort((a, b) => b.insertionIndex - a.insertionIndex);
    for (const p of sorted) {
        const box = generateProductBoxHtml(p, config.amazonTag, p.deploymentMode);
        output.splice(Math.min(p.insertionIndex, output.length), 0, box);
    }
    return output.join('\n\n');
};

export const searchAmazonProduct = async (query: string, apiKey: string): Promise<Partial<ProductDetails>> => {
    if (!apiKey) return { title: query, price: "Check Pricing" };
    
    // SMART API USAGE: Check Cache First
    const productsCache = IntelligenceCache.getProducts();
    const existing = Object.values(productsCache).find(p => p.title.toLowerCase().includes(query.toLowerCase()) || query.toLowerCase().includes(p.title.toLowerCase()));
    if (existing && existing.imageUrl && !existing.imageUrl.includes('placeholder')) return existing;

    try {
        // Robust SOTA Architecture: Use fetchWithProxy to rotate through all available proxies (CorsProxy, AllOrigins, etc.)
        // This prevents a single proxy failure from crashing the product lookup.
        const serpApiUrl = `https://serpapi.com/search.json?engine=amazon&k=${encodeURIComponent(query)}&api_key=${apiKey}`;
        const sResText = await fetchWithProxy(serpApiUrl);
        const sData = JSON.parse(sResText);

        const first = sData.organic_results?.find((r: any) => r.asin) || sData.organic_results?.[0];
        if (!first?.asin) return { title: query };

        const productApiUrl = `https://serpapi.com/search.json?engine=amazon_product&asin=${first.asin}&api_key=${apiKey}`;
        const dResText = await fetchWithProxy(productApiUrl);
        const dData = JSON.parse(dResText);
        
        const p = dData.product_results || {};
        
        let finalImage = "";
        if (p.images && Array.isArray(p.images) && p.images.length > 0) {
            finalImage = typeof p.images[0] === 'string' ? p.images[0] : p.images[0].link;
        } else if (p.images_flat && p.images_flat.length > 0) {
            finalImage = p.images_flat[0];
        } else if (p.main_image && p.main_image.link) {
            finalImage = p.main_image.link;
        } else {
            finalImage = first.thumbnail || "";
        }

        if (finalImage) finalImage = finalImage.replace(/\._AC_.*_\./, '._AC_SL1500_.');

        const result: Partial<ProductDetails> = {
            asin: p.asin || first.asin,
            title: p.title || first.title,
            brand: p.brand || "",
            price: p.price || first.price || "Check Price",
            imageUrl: finalImage,
            rating: p.rating || first.rating || 4.9,
            reviewCount: p.reviews_count || first.reviews_count || 1000,
            prime: p.prime || first.prime || false
        };

        if (result.asin) IntelligenceCache.setProduct(result.asin, result as ProductDetails);
        return result;
    } catch (e) { 
        console.warn(`SERP Lookup failed for ${query}`, e);
        return { title: query, price: "Check Price" }; 
    }
};

export const pushToWordPress = async (config: AppConfig, postId: number, content: string): Promise<string> => {
    const url = (config.wpUrl || "").replace(/\/$/, "");
    const auth = btoa(`${config.wpUser || ""}:${config.wpAppPassword || ""}`);
    const endpoint = `${url}/wp-json/wp/v2/posts/${postId}`;
    
    const headers = { 
        'Content-Type': 'application/json', 
        'Authorization': `Basic ${auth}`,
        'User-Agent': 'AmzPilot/70.0'
    };
    
    const body = JSON.stringify({ content });

    const attemptFetch = async (targetUrl: string, useProxy = false) => {
        const response = await fetch(targetUrl, {
            method: 'POST',
            headers,
            body,
            signal: AbortSignal.timeout(20000)
        });

        if (!response.ok) {
            const errorJson = await response.json().catch(() => null);
            const errorMessage = errorJson?.message || errorJson?.code || response.statusText;
            throw new Error(`${useProxy ? 'Proxy' : 'Direct'} Error [${response.status}]: ${errorMessage}`);
        }
        return response.json();
    };

    try {
        // 1. Direct Vector
        const data = await attemptFetch(endpoint);
        return data.link || `${url}/?p=${postId}`;
    } catch (e: any) {
        console.warn(`Direct vector failed: ${e.message}. Engaging Sovereign Proxy protocols.`);
        
        // 2. Sovereign Proxy Vector (Bypasses CORS/Mixed Content)
        try {
            const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(endpoint)}`;
            const data = await attemptFetch(proxyUrl, true);
            return data.link || `${url}/?p=${postId}`;
        } catch (proxyError: any) {
            throw new Error(`Upload Failed. Direct: ${e.message}. Proxy: ${proxyError.message}`);
        }
    }
};

export const calculatePostPriority = (title: string, html: string): { priority: PostPriority; type: PostType; status: BlogPost['monetizationStatus'] } => {
    const t = (title || "").toLowerCase();
    const hasAffiliate = /amazon\.com\/dp\/|amzn\.to\/|tag=|auth-v60|tact-v70|s-box|t-link-box/i.test(html);
    let type: PostType = 'info';
    if (t.includes('review') || t.includes(' vs ') || t.includes('compare')) type = 'review';
    else if (t.includes('best ') || t.includes('top ')) type = 'listicle';
    let priority: PostPriority = 'low';
    if (type === 'review' || type === 'listicle') priority = hasAffiliate ? 'medium' : 'critical';
    return { priority, type, status: hasAffiliate ? 'monetized' : 'opportunity' };
};

export const testConnection = async (config: AppConfig) => {
    const wpUrl = (config.wpUrl || "").replace(/\/$/, "");
    const auth = btoa(`${config.wpUser || ""}:${config.wpAppPassword || ""}`);
    const headers = { 'Authorization': `Basic ${auth}` };
    const endpoint = `${wpUrl}/wp-json/wp/v2/users/me`;

    const tryFetch = async (url: string) => {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(res.statusText);
        return res;
    };

    try {
        await tryFetch(endpoint);
        return { success: true, message: "Protocol Handshake Success!" };
    } catch (e) {
        // Retry with proxy
        try {
             const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(endpoint)}`;
             await tryFetch(proxyUrl);
             return { success: true, message: "Handshake Success (via Proxy)" };
        } catch (proxyE) {
             return { success: false, message: "Host Connection Blocked (Check CORS/Auth)" };
        }
    }
};

export const runConcurrent = async <T>(items: T[], limit: number, fn: (item: T) => Promise<void>) => {
    const queue = [...items];
    const workers = Array(Math.min(limit, items.length)).fill(null).map(async () => {
        while (queue.length > 0) {
            const item = queue.shift();
            if (item) await fn(item).catch(() => {});
        }
    });
    await Promise.all(workers);
};
