
import React, { useState } from 'react';
import { ProductDetails, DeploymentMode } from '../types';

interface ProductBoxPreviewProps {
  product: ProductDetails;
  affiliateTag?: string;
  mode?: DeploymentMode;
}

export const ProductBoxPreview: React.FC<ProductBoxPreviewProps> = ({ 
  product, 
  affiliateTag = 'tag-20', 
  mode = 'ELITE_BENTO' 
}) => {
  const [imgError, setImgError] = useState(false);
  const stars = Math.round(product.rating || 5);
  const amazonLink = `https://www.amazon.com/dp/${product.asin || "B08N5M7S6K"}?tag=${affiliateTag}`;

  const imageSrc = imgError 
    ? `https://via.placeholder.com/800x800.png?text=${encodeURIComponent(product.brand || 'Product')}` 
    : (product.imageUrl || 'https://via.placeholder.com/800x800.png?text=Acquiring+Asset');

  // --- TACTICAL LINK (Slim, High-Impact Bar) ---
  if (mode === 'TACTICAL_LINK') {
    return (
      <div className="w-full max-w-[900px] mx-auto group my-8">
        <div className="relative bg-white border border-slate-200 rounded-[20px] p-4 md:p-6 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.05)] hover:shadow-[0_20px_50px_-10px_rgba(0,0,0,0.1)] hover:border-blue-400 transition-all duration-300 flex flex-col md:flex-row items-center gap-6 overflow-hidden">
          
          {/* Subtle Background Accent */}
          <div className="absolute top-0 left-0 w-1 h-full bg-blue-600"></div>
          
          {/* Image Thumbnail */}
          <div className="w-20 h-20 md:w-24 md:h-24 bg-slate-50 rounded-xl flex items-center justify-center flex-shrink-0 border border-slate-100 p-2">
            <img src={imageSrc} className="max-h-full max-w-full object-contain mix-blend-multiply" alt="Thumbnail" onError={() => setImgError(true)} />
          </div>

          {/* Info */}
          <div className="flex-1 text-center md:text-left min-w-0">
             <div className="flex items-center justify-center md:justify-start gap-2 mb-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 px-2 py-0.5 rounded">Top Pick</span>
                <span className="text-yellow-400 text-xs">{'★'.repeat(stars)}</span>
             </div>
             <h3 className="font-bold text-slate-900 text-lg md:text-xl leading-tight truncate w-full">{product.title}</h3>
             <p className="text-slate-500 text-xs mt-1 md:line-clamp-1 hidden md:block">{product.verdict || "Selected for high performance and reliability."}</p>
          </div>

          {/* Price & Action */}
          <div className="flex flex-col items-center gap-2 flex-shrink-0 w-full md:w-auto">
             <span className="text-2xl font-black text-slate-900">{product.price}</span>
             <a 
               href={amazonLink} 
               target="_blank" 
               rel="nofollow sponsored"
               className="w-full md:w-auto px-8 py-3 bg-slate-900 text-white text-xs font-black uppercase tracking-widest rounded-lg hover:bg-blue-600 hover:scale-105 active:scale-95 transition-all shadow-lg flex items-center justify-center gap-2"
             >
               View Deal <i className="fa-solid fa-arrow-right"></i>
             </a>
          </div>
        </div>
      </div>
    );
  }

  // --- ELITE BENTO (The Main SOTA Card) ---
  return (
    <div className="w-full max-w-[1000px] mx-auto my-12 font-sans antialiased group animate-fade-in">
      {/* Main Container */}
      <div className="bg-white rounded-[32px] md:rounded-[48px] border border-slate-200 shadow-[0_25px_50px_-12px_rgba(0,0,0,0.08)] overflow-hidden transition-all duration-500 hover:shadow-[0_35px_70px_-15px_rgba(0,0,0,0.12)] hover:border-slate-300 relative">
        
        {/* Floating "SOTA" Badge */}
        <div className="absolute top-0 right-0 z-20">
            <div className="bg-slate-900 text-white text-[10px] font-black uppercase tracking-[2px] py-2 px-6 rounded-bl-[24px]">
                Editor's Choice
            </div>
        </div>

        <div className="flex flex-col lg:flex-row items-stretch">
          
          {/* LEFT: Visual Theatre (40%) */}
          <div className="lg:w-[42%] bg-gradient-to-b from-slate-50 to-white border-b lg:border-b-0 lg:border-r border-slate-100 p-8 lg:p-12 flex flex-col items-center justify-center relative">
             <div className="absolute top-6 left-6 flex flex-col gap-2">
                 <div className="bg-white border border-slate-100 shadow-sm px-3 py-1.5 rounded-lg flex items-center gap-2">
                    <span className="text-yellow-400 text-sm">{'★'.repeat(stars)}</span>
                    <span className="text-[10px] font-bold text-slate-500 pt-0.5">({product.reviewCount || '2k+'})</span>
                 </div>
             </div>
             
             {/* Product Image with Hover Zoom */}
             <a href={amazonLink} target="_blank" rel="nofollow sponsored" className="relative group/img w-full flex items-center justify-center aspect-square lg:aspect-auto lg:h-[350px]">
                 <div className="absolute inset-0 bg-blue-500/5 rounded-full blur-[80px] scale-75 group-hover/img:scale-110 transition-transform duration-700"></div>
                 <img 
                    src={imageSrc} 
                    alt={product.title}
                    onError={() => setImgError(true)}
                    className="relative z-10 w-auto max-h-[250px] lg:max-h-[320px] object-contain drop-shadow-xl transition-transform duration-500 group-hover/img:scale-105 group-hover/img:-rotate-2"
                 />
             </a>
             
             <p className="mt-6 text-[10px] font-black uppercase tracking-[3px] text-slate-300">Official {product.brand || 'Brand'} Asset</p>
          </div>

          {/* RIGHT: Intelligence Core (60%) */}
          <div className="lg:w-[58%] p-8 lg:p-12 flex flex-col justify-center bg-white">
             
             {/* Header */}
             <div className="mb-6">
                <span className="inline-block bg-blue-50 text-blue-600 text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-md mb-3 border border-blue-100">
                    {product.category || "Premium Selection"}
                </span>
                <h2 className="text-2xl lg:text-4xl font-black text-slate-900 leading-[1.1] tracking-tight mb-4 group-hover:text-blue-600 transition-colors">
                    {product.title}
                </h2>
                
                {/* Verdict Block */}
                <div className="relative pl-5 border-l-4 border-slate-200 py-1">
                    <p className="text-sm lg:text-base font-medium text-slate-600 italic leading-relaxed">
                        "{product.verdict || "Engineered for superior performance. A masterclass in design and functionality that outperforms the competition."}"
                    </p>
                </div>
             </div>

             {/* Key Specs Grid */}
             <div className="grid grid-cols-2 gap-3 mb-8">
                {(product.evidenceClaims || ["High Durability", "Top Rated", "Fast Shipping", "Warranty"]).slice(0, 4).map((claim, idx) => (
                    <div key={idx} className="flex items-center gap-2.5">
                        <div className="w-5 h-5 rounded-full bg-green-50 flex items-center justify-center flex-shrink-0">
                            <i className="fa-solid fa-check text-[10px] text-green-600"></i>
                        </div>
                        <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">{claim}</span>
                    </div>
                ))}
             </div>

             {/* Action Zone */}
             <div className="mt-auto pt-8 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-6">
                 <div className="text-center sm:text-left">
                     <div className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-1">Current Price</div>
                     <div className="text-4xl lg:text-5xl font-black text-slate-900 tracking-tighter">{product.price}</div>
                 </div>
                 
                 <a 
                    href={amazonLink} 
                    target="_blank" 
                    rel="nofollow sponsored"
                    className="w-full sm:w-auto relative overflow-hidden bg-slate-900 text-white px-10 py-5 rounded-2xl text-sm font-black uppercase tracking-widest shadow-xl shadow-slate-900/20 hover:shadow-slate-900/40 hover:scale-105 active:scale-95 transition-all group/btn flex items-center justify-center gap-3"
                 >
                    <span className="relative z-10">Check Amazon</span>
                    <i className="fa-solid fa-arrow-right relative z-10 group-hover/btn:translate-x-1 transition-transform"></i>
                    {/* Shine Effect */}
                    <div className="absolute inset-0 -translate-x-full group-hover/btn:animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/20 to-transparent z-0"></div>
                 </a>
             </div>

          </div>
        </div>

        {/* Expansion: Technical Data (Accordion Style - Always Open for Preview) */}
        {product.faqs && product.faqs.length > 0 && (
            <div className="bg-slate-50 border-t border-slate-200 p-8 lg:px-12">
                <div className="flex items-center gap-3 mb-4">
                    <i className="fa-solid fa-microchip text-slate-400"></i>
                    <span className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Technical Analysis</span>
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                    {product.faqs.slice(0, 2).map((faq, i) => (
                        <div key={i} className="bg-white p-5 rounded-xl border border-slate-100 shadow-sm">
                            <h4 className="font-bold text-slate-900 text-xs mb-2 flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                {faq.question}
                            </h4>
                            <p className="text-xs text-slate-500 leading-relaxed pl-3.5 border-l border-slate-100">{faq.answer}</p>
                        </div>
                    ))}
                </div>
            </div>
        )}
      </div>
      
      {/* Footer Trust Signals */}
      <div className="mt-4 flex justify-center items-center gap-6 opacity-60 grayscale hover:grayscale-0 transition-all duration-500">
         <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5"><i className="fa-brands fa-amazon"></i> Secure Transaction</span>
         <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5"><i className="fa-solid fa-shield-halved"></i> Verified Asset</span>
      </div>
    </div>
  );
};
