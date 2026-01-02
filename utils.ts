
import { ProductDetails, AppConfig, BlogPost, FAQItem, PostPriority, PostType, DeploymentMode, ComparisonData } from './types';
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
        const authHeader = config.wpUser ? { 'Authorization': `Basic ${auth}` } : {};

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

    // SOTA Table Generator
    const cols = sortedProducts.length;
    const colClass = cols === 3 ? 'grid-cols-3' : cols === 2 ? 'grid-cols-2' : 'grid-cols-1';

    return `<!-- wp:html -->
<style>
.comp-table-v1 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 4rem 0; border: 1px solid #f1f5f9; border-radius: 24px; overflow: hidden; background: #fff; box-shadow: 0 20px 50px -10px rgba(0,0,0,0.05); }
.comp-header { background: #0f172a; padding: 20px; text-align: center; color: #fff; font-size: 14px; font-weight: 900; letter-spacing: 2px; text-transform: uppercase; }
.comp-grid { display: grid; gap: 1px; background: #f1f5f9; }
.comp-col { background: #fff; padding: 30px 20px; display: flex; flex-direction: column; align-items: center; text-align: center; position: relative; }
.comp-img { height: 160px; width: auto; object-fit: contain; margin-bottom: 20px; filter: drop-shadow(0 10px 20px rgba(0,0,0,0.1)); transition: transform 0.3s ease; }
.comp-col:hover .comp-img { transform: scale(1.05); }
.comp-title { font-size: 16px; font-weight: 800; color: #0f172a; line-height: 1.3; margin-bottom: 10px; height: 42px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.comp-badge { position: absolute; top: 0; left: 50%; transform: translate(-50%, -50%); background: #3b82f6; color: #fff; padding: 5px 15px; border-radius: 20px; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; box-shadow: 0 4px 10px rgba(59,130,246,0.3); white-space: nowrap; }
.comp-spec-row { display: grid; gap: 1px; background: #f1f5f9; border-top: 1px solid #f1f5f9; }
.comp-spec-cell { background: #fff; padding: 15px; text-align: center; font-size: 13px; color: #64748b; font-weight: 500; display: flex; align-items: center; justify-content: center; flex-direction: column; }
.comp-spec-label { font-size: 9px; font-weight: 900; color: #94a3b8; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 1px; }
.comp-price { font-size: 24px; font-weight: 900; color: #0f172a; margin: 15px 0; letter-spacing: -1px; }
.comp-btn { background: #0f172a; color: #fff !important; text-decoration: none !important; padding: 12px 24px; border-radius: 12px; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; transition: all 0.3s ease; display: inline-block; width: 100%; max-width: 180px; }
.comp-btn:hover { background: #3b82f6; transform: translateY(-2px); box-shadow: 0 10px 20px -5px rgba(59,130,246,0.4); }

@media (min-width: 768px) {
  .comp-grid { grid-template-columns: repeat(${cols}, 1fr); }
  .comp-spec-row { grid-template-columns: repeat(${cols}, 1fr); }
}
@media (max-width: 767px) {
  .comp-grid, .comp-spec-row { display: flex; flex-direction: column; }
  .comp-col { border-bottom: 8px solid #f8fafc; }
  .comp-spec-row { display: none; } /* Hide detailed specs on mobile to save space, show basic only */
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
            <div style="color:#fbbf24; font-size:14px; margin-bottom:5px;">${'★'.repeat(Math.round(p.rating))}</div>
            
            <!-- Mobile Specs (Visible only on mobile layout structure if needed, simplified here) -->
            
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
  const stars = '★'.repeat(Math.floor(product.rating || 5)) + '☆'.repeat(5 - Math.floor(product.rating || 5));
  
  if (mode === 'TACTICAL_LINK') {
      return `<!-- wp:html -->
<style>
  .tact-v70 { margin: 4rem auto; max-width: 900px; border: 1px solid #f1f5f9; border-radius: 32px; overflow: hidden; background: #fff; box-shadow: 0 40px 100px -20px rgba(0,0,0,0.08); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; transition: all 0.5s cubic-bezier(0.19, 1, 0.22, 1); position: relative; }
  .tact-v70:hover { transform: translateY(-8px); box-shadow: 0 60px 120px -30px rgba(0,0,0,0.12); }
  .tact-grid { display: flex; flex-direction: column; }
  .tact-visual { padding: 40px; background: #fcfdfe; display: flex; align-items: center; justify-content: center; position: relative; border-bottom: 1px solid #f8fafc; }
  .tact-badge { position: absolute; top: 20px; left: 20px; background: #0f172a; color: #fff; padding: 6px 14px; border-radius: 50px; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 2.5px; z-index: 5; box-shadow: 0 10px 20px rgba(0,0,0,0.1); }
  .tact-img { max-height: 180px; width: auto; object-fit: contain; filter: drop-shadow(0 25px 45px rgba(0,0,0,0.12)); transition: transform 0.6s ease; }
  .tact-v70:hover .tact-img { transform: scale(1.05); }
  .tact-content { padding: 45px; background: #fff; flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .tact-stars { color: #fbbf24; font-size: 22px; margin-bottom: 15px; letter-spacing: 2px; }
  .tact-title { font-size: 32px; font-weight: 950; color: #0f172a; line-height: 1.1; margin: 0 0 12px 0; letter-spacing: -1.5px; }
  .tact-sub { font-size: 10px; font-weight: 900; color: #64748b; text-transform: uppercase; letter-spacing: 5px; margin-bottom: 35px; }
  .tact-footer { display: flex; flex-direction: column; gap: 25px; padding-top: 35px; border-top: 1px solid #f1f5f9; align-items: center; text-align: center; }
  .tact-price { font-size: 48px; font-weight: 1000; color: #0f172a; letter-spacing: -3px; line-height: 1; }
  .tact-btn { width: 100%; background: #0f172a; color: #fff !important; padding: 24px 40px; border-radius: 20px; text-decoration: none !important; font-weight: 900; font-size: 20px; text-align: center; box-shadow: 0 25px 50px -12px rgba(15,23,42,0.3); transition: all 0.4s cubic-bezier(0.19, 1, 0.22, 1); display: flex; align-items: center; justify-content: center; gap: 14px; }
  .tact-btn:hover { background: #3b82f6; transform: scale(1.02); box-shadow: 0 30px 60px -12px rgba(59,130,246,0.4); }
  
  @media (min-width: 768px) {
    .tact-grid { flex-direction: row; }
    .tact-visual { width: 300px; border-bottom: 0; border-right: 1px solid #f1f5f9; padding: 50px; }
    .tact-content { padding: 60px 80px; }
    .tact-title { font-size: 42px; }
    .tact-footer { flex-direction: row; justify-content: space-between; padding-top: 40px; text-align: left; }
    .tact-btn { width: auto; padding: 28px 70px; border-radius: 24px; }
    .tact-price { font-size: 64px; }
  }
</style>
<div class="tact-v70">
    <div class="tact-grid">
        <div class="tact-visual">
            <div class="tact-badge">Authority Choice</div>
            <a href="${link}" target="_blank" rel="nofollow sponsored"><img src="${product.imageUrl}" class="tact-img" /></a>
        </div>
        <div class="tact-content">
            <div class="tact-stars">${stars}</div>
            <h2 class="tact-title">${product.title}</h2>
            <div class="tact-sub">Autonomous ${product.brand} Intelligence Profile</div>
            <div class="tact-footer">
                <div>
                    <div style="font-size:10px; font-weight:900; color:#94a3b8; text-transform:uppercase; letter-spacing:4px; margin-bottom:6px;">Market Valuation</div>
                    <div class="tact-price">${product.price}</div>
                </div>
                <a href="${link}" target="_blank" rel="nofollow sponsored" class="tact-btn">
                    Secure Best Deal 
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </a>
            </div>
        </div>
    </div>
</div>
<!-- /wp:html -->`;
  }

  // ELITE_BENTO Mode (Default)
  const claimsHtml = (product.evidenceClaims || [])
    .map(c => `<div style="display:flex;align-items:center;gap:10px;background:#fff;padding:12px 18px;border-radius:16px;border:1px solid #f1f5f9;box-shadow:0 4px 6px rgba(0,0,0,0.02);"><span style="color:#10b981;font-weight:900;font-size:16px;">✓</span><span style="font-size:10px;font-weight:900;color:#1e293b;text-transform:uppercase;letter-spacing:1px;">${c}</span></div>`)
    .join('');

  const faqHtml = (product.faqs || [])
    .map(faq => `
        <div style="background:#fff;border:1px solid #f1f5f9;padding:25px;border-radius:24px;margin-bottom:15px;box-shadow:0 6px 15px rgba(0,0,0,0.01);">
            <div style="display:flex;align-items:flex-start;gap:15px;margin-bottom:12px;">
                <div style="background:#0f172a;color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;flex-shrink:0;">Q</div>
                <div style="font-weight:900;font-size:17px;color:#0f172a;line-height:1.2;letter-spacing:-0.02em;">${faq.question}</div>
            </div>
            <div style="padding-left:43px;color:#475569;font-size:16px;line-height:1.6;font-weight:450;">${faq.answer}</div>
        </div>
    `).join('');

  const entitiesHtml = (product.entities || [])
    .map(e => `<span style="font-size:9px;font-weight:900;color:#94a3b8;text-transform:uppercase;letter-spacing:2px;margin:0 10px;">• ${e}</span>`)
    .join('');

  return `<!-- wp:html -->
<style>
  .auth-v60 { margin: 4rem auto; max-width: 1050px; border: 1px solid #f1f5f9; border-radius: 40px; overflow: hidden; background: #fff; box-shadow: 0 50px 100px -20px rgba(0,0,0,0.1); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  .auth-grid { display: flex; flex-direction: column; }
  .auth-visual { padding: 40px; background: #fcfdfe; display: flex; align-items: center; justify-content: center; position: relative; border-bottom: 1px solid #f8fafc; }
  .auth-badge { position: absolute; top: 20px; left: 20px; background: #0f172a; color: #fff; padding: 6px 15px; border-radius: 50px; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 2px; z-index: 5; }
  .auth-img { max-height: 280px; width: auto; object-fit: contain; filter: drop-shadow(0 20px 40px rgba(0,0,0,0.08)); }
  .auth-content { padding: 30px; background: #fff; display: flex; flex-direction: column; justify-content: center; }
  .auth-stars { color: #fbbf24; font-size: 20px; }
  .auth-title { font-size: 28px; font-weight: 900; color: #0f172a; line-height: 1.1; margin: 20px 0; letter-spacing: -1px; }
  .auth-verdict-box { background: #f8fafc; border: 1px solid #f1f5f9; padding: 25px; border-radius: 24px; margin-bottom: 30px; position: relative; }
  .auth-verdict-text { font-size: 17px; line-height: 1.5; color: #1e293b; font-weight: 500; font-style: italic; margin:0; }
  .auth-cta-row { display: flex; flex-direction: column; gap: 20px; padding-top: 30px; border-top: 1px solid #f8fafc; }
  .auth-price { font-size: 40px; font-weight: 950; color: #0f172a; letter-spacing: -2px; line-height: 1; }
  .auth-btn { background: #0f172a; color: #fff !important; padding: 20px; border-radius: 18px; text-decoration: none; font-weight: 900; font-size: 18px; text-align: center; box-shadow: 0 20px 40px -10px rgba(15,23,42,0.3); }
  .auth-hub { padding: 40px 20px; background: #fcfdfe; border-top: 1px solid #f1f5f9; text-align: center; }
  
  @media (min-width: 768px) {
    .auth-v60 { border-radius: 56px; }
    .auth-grid { flex-direction: row; }
    .auth-visual { width: 50%; padding: 80px; border-bottom: 0; border-right: 1px solid #f8fafc; }
    .auth-content { width: 50%; padding: 60px; }
    .auth-img { max-height: 400px; }
    .auth-title { font-size: 42px; }
    .auth-cta-row { flex-direction: row; justify-content: space-between; align-items: center; }
    .auth-hub { padding: 80px; }
    .auth-price { font-size: 56px; }
    .auth-btn { width: auto; padding: 24px 50px; }
  }
</style>
<div class="auth-v60">
    <div class="auth-grid">
        <div class="auth-visual">
            <div class="auth-badge">Official ${product.brand}</div>
            <a href="${link}" target="_blank" rel="nofollow sponsored"><img src="${product.imageUrl}" class="auth-img" /></a>
        </div>
        <div class="auth-content">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:8px;"><span class="auth-stars">${stars}</span></div>
                <div style="background:#f0f9ff;color:#0ea5e9;font-size:9px;font-weight:900;padding:5px 12px;border-radius:50px;text-transform:uppercase;border:1px solid #e0f2fe;">${product.category}</div>
            </div>
            <h2 class="auth-title">${product.title}</h2>
            <div class="auth-verdict-box">
                <p class="auth-verdict-text">"${product.verdict}"</p>
                <div style="position:absolute;top:-8px;left:20px;background:#0f172a;color:#fff;padding:3px 10px;font-size:8px;font-weight:900;border-radius:4px;text-transform:uppercase;letter-spacing:1px;">Expert Verdict</div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:30px;">${claimsHtml}</div>
            <div class="auth-cta-row">
                <div>
                    <div style="font-size:10px;font-weight:900;color:#94a3b8;text-transform:uppercase;letter-spacing:2px;margin-bottom:4px;">Market Value</div>
                    <div class="auth-price">${product.price}</div>
                </div>
                <a href="${link}" target="_blank" rel="nofollow sponsored" class="auth-btn">Check Price →</a>
            </div>
        </div>
    </div>
    <div class="auth-hub">
        <div style="margin-bottom:40px;">
            <div style="font-size:10px;font-weight:900;color:#94a3b8;text-transform:uppercase;letter-spacing:5px;margin-bottom:10px;">AEO Intelligence Protocol</div>
            <h3 style="font-size:26px;font-weight:900;color:#0f172a;margin:0;">Expert Technical Q&A</h3>
        </div>
        <div style="max-width:800px;margin:0 auto;text-align:left;">${faqHtml}</div>
        <div style="margin-top:40px;padding-top:20px;border-t border-dashed #e2e8f0;display:flex;justify-content:center;flex-wrap:wrap;">${entitiesHtml}</div>
    </div>
</div>
<!-- /wp:html -->`;
};

export const analyzeContentAndFindProduct = async (title: string, htmlContent: string, config: AppConfig): Promise<{ detectedProducts: ProductDetails[]; product: ProductDetails | null; comparison?: ComparisonData }> => {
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
    const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `SYSTEM: Authority Architect v70.0. 
        CRITICAL TASK: Extract highly relevant Amazon products mentioned in the text.
        LIMIT: Return MAX 10 products. Only the most confident matches.
        
        IF THIS IS A REVIEW OR COMPARISON ARTICLE:
        Identify the top 2-3 products for a comparison table. Extract technical specs (e.g. Weight, Battery, Power) that are comparable.
        
        Input: "${title}"
        Context: ${context}`,
        config: { 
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
                                specs: { type: Type.OBJECT, additionalProperties: { type: Type.STRING } }, // Flexible specs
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
    
    const data = JSON.parse(response.text || '{"products":[]}');
    
    // EFFICIENCY LIMIT: Slice to top 10 before processing
    const productsToProcess = (data.products || []).slice(0, 10);

    const processed = await Promise.all(productsToProcess.map(async (d: any) => {
        const amz = await searchAmazonProduct(d.productName, config.serpApiKey || '');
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
            specs: d.specs || {},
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
        return (match.includes('auth-v60') || match.includes('tact-v70') || match.includes('comp-table-v1')) ? '' : match;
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
        const sUrl = `https://corsproxy.io/?${encodeURIComponent(`https://serpapi.com/search.json?engine=amazon&k=${encodeURIComponent(query)}&api_key=${apiKey}`)}`;
        const sRes = await fetch(sUrl, { signal: AbortSignal.timeout(10000) });
        const sData = await sRes.json();
        const first = sData.organic_results?.find((r: any) => r.asin) || sData.organic_results?.[0];
        if (!first?.asin) return { title: query };

        const dUrl = `https://corsproxy.io/?${encodeURIComponent(`https://serpapi.com/search.json?engine=amazon_product&asin=${first.asin}&api_key=${apiKey}`)}`;
        const dRes = await fetch(dUrl, { signal: AbortSignal.timeout(10000) });
        const dData = await dRes.json();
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
    const hasAffiliate = /amazon\.com\/dp\/|amzn\.to\/|tag=|auth-v60|tact-v70/i.test(html);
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
