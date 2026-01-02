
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
  const stars = '★'.repeat(Math.floor(product.rating || 5)) + '☆'.repeat(5 - Math.floor(product.rating || 5));
  const amazonLink = `https://www.amazon.com/dp/${product.asin || "B08N5M7S6K"}?tag=${affiliateTag}`;

  const imageSrc = imgError 
    ? `https://via.placeholder.com/800x800.png?text=${encodeURIComponent(product.brand || 'Product')}` 
    : (product.imageUrl || 'https://via.placeholder.com/800x800.png?text=Acquiring+Asset');

  if (mode === 'TACTICAL_LINK') {
    return (
      <div className="w-full max-w-[950px] mx-auto bg-white border border-slate-100 rounded-[24px] md:rounded-[56px] shadow-[0_30px_70px_-15px_rgba(0,0,0,0.06)] overflow-hidden font-sans group/tactical transition-all duration-700 hover:shadow-[0_60px_120px_-30px_rgba(0,0,0,0.12)] hover:scale-[1.01]">
        <div className="flex flex-col md:flex-row items-stretch">
          
          {/* SOTA Intelligence Visuals */}
          <div className="md:w-[320px] bg-[#f8fafc] p-8 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-slate-50 relative overflow-hidden group/img-wrapper">
            <div className="absolute top-6 left-6 bg-slate-950 text-white px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-[3px] z-10 shadow-xl">
              Authority Selection
            </div>
            
            {/* SOTA Background Depth */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[160%] h-[160%] bg-blue-100/30 rounded-full blur-[100px] opacity-40 group-hover/tactical:opacity-60 transition-opacity"></div>
            
            <a href={amazonLink} target="_blank" rel="nofollow sponsored" className="block relative z-10 transition-transform duration-1000 group-hover/tactical:scale-105">
              <img 
                src={imageSrc} 
                alt={product.title} 
                onError={() => setImgError(true)}
                className="max-h-[220px] md:max-h-[260px] w-auto object-contain drop-shadow-[0_35px_60px_rgba(0,0,0,0.18)]" 
              />
            </a>
          </div>

          {/* Master Content Framework */}
          <div className="flex-1 p-10 md:p-16 flex flex-col justify-center bg-white relative">
            <div className="flex flex-wrap items-center gap-6 mb-6">
              <div className="flex items-center gap-2">
                <span className="text-yellow-400 text-xl md:text-3xl leading-none">{stars}</span>
                <span className="text-slate-400 text-[11px] font-black uppercase tracking-[4px] pt-1.5">({product.reviewCount || 1000}+ Verified)</span>
              </div>
              <span className="bg-blue-50 text-blue-600 text-[10px] font-black px-4 py-1.5 rounded-full border border-blue-100 uppercase tracking-widest shadow-sm">Autonomous ${product.brand || 'Selection'} Protocol</span>
            </div>
            
            <h3 className="text-3xl md:text-5xl font-black text-slate-950 leading-[1] tracking-tighter group-hover/tactical:text-blue-600 transition-colors mb-6 md:mb-8">
              {product.title}
            </h3>
            
            <div className="flex flex-col sm:flex-row items-center justify-between gap-10 pt-10 border-t border-slate-50">
              <div className="flex flex-col items-center sm:items-start">
                <span className="text-[11px] font-black text-slate-400 uppercase tracking-[6px] mb-2">Market Valuation</span>
                <span className="text-5xl md:text-7xl font-black text-slate-950 tracking-tighter leading-none">{product.price}</span>
              </div>
              
              <a 
                href={amazonLink} 
                target="_blank" 
                rel="nofollow sponsored" 
                className="w-full sm:w-auto bg-slate-950 text-white px-12 py-6 md:px-16 md:py-8 rounded-[24px] md:rounded-[32px] font-black text-lg md:text-2xl shadow-3xl shadow-slate-900/40 flex items-center justify-center gap-5 hover:bg-blue-600 transition-all active:scale-95 group/btn"
              >
                Secure Exclusive Deal <i className="fa-solid fa-chevron-right text-base group-hover/btn:translate-x-1 transition-transform"></i>
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1050px] mx-auto bg-white border border-slate-100 rounded-[32px] md:rounded-[56px] shadow-[0_40px_100px_-20px_rgba(0,0,0,0.08)] overflow-hidden font-sans group/box animate-fade-in transition-all duration-700 hover:shadow-[0_80px_150px_-40px_rgba(0,0,0,0.12)]">
      <div className="flex flex-col lg:flex-row">
        
        {/* Visual Showcase */}
        <div className="bg-[#fcfdfe] p-8 sm:p-12 lg:p-24 flex items-center justify-center relative border-b lg:border-b-0 lg:border-r border-slate-50 min-h-[300px] lg:min-h-full lg:w-1/2">
          <div className="absolute top-6 left-6 md:top-10 md:left-10 bg-slate-900 text-white px-4 py-1.5 md:px-5 md:py-2 rounded-full text-[9px] md:text-[10px] font-black uppercase tracking-[2px] md:tracking-[3px] shadow-2xl z-20">
            Official {product.brand || "Selection"}
          </div>
          <a href={amazonLink} target="_blank" rel="nofollow sponsored" className="relative z-10 block transition-transform duration-700 group-hover/box:scale-105">
            <img 
              src={imageSrc} 
              alt={product.title} 
              onError={() => setImgError(true)}
              className="max-h-[250px] sm:max-h-[350px] lg:max-h-[450px] w-auto object-contain drop-shadow-2xl"
              style={{ animation: 'sotaFloatV45 6s ease-in-out infinite' }}
            />
          </a>
        </div>

        {/* Content & Authority */}
        <div className="p-6 sm:p-10 lg:p-16 flex flex-col justify-center bg-white lg:w-1/2">
          <div className="flex flex-wrap justify-between items-center gap-4 mb-6 md:mb-10">
            <div className="flex items-center gap-2 md:gap-3">
              <span className="text-yellow-400 text-xl md:text-3xl">{stars}</span>
              <span className="text-slate-400 text-[10px] md:text-xs font-bold">({product.reviewCount}+ Reviews)</span>
            </div>
            <span className="bg-blue-50 text-blue-600 text-[9px] md:text-[10px] font-black px-3 py-1 md:px-4 md:py-1.5 rounded-full border border-blue-100 uppercase tracking-widest">{product.category}</span>
          </div>

          <h3 className="text-2xl sm:text-3xl lg:text-5xl font-black text-slate-950 leading-[1.1] md:leading-[0.95] mb-6 md:mb-8 tracking-tighter group-hover/box:text-blue-600 transition-colors">
            {product.title}
          </h3>

          <div className="bg-slate-50 border border-slate-100 p-6 sm:p-8 lg:p-10 rounded-[24px] md:rounded-[32px] mb-8 md:mb-10 relative">
            <p className="text-base sm:text-lg lg:text-2xl font-medium text-slate-800 leading-relaxed italic pr-2 sm:pr-6">
              "{product.verdict || "Engineered for elite 2025 performance standards."}"
            </p>
            <div className="absolute -bottom-2 md:bottom-[-10px] right-4 md:right-8 bg-slate-950 text-white px-3 py-1 text-[8px] md:text-[9px] font-black uppercase tracking-widest rounded shadow-lg">Verified Verdict</div>
          </div>

          <div className="flex flex-wrap gap-2 md:gap-3 mb-10 md:mb-12">
            {(product.evidenceClaims || ["Premium Build", "High Fidelity"]).map((c, i) => (
              <div key={i} className="flex items-center gap-2 bg-white border border-slate-100 px-3 py-2 md:px-5 md:py-3 rounded-xl md:rounded-2xl shadow-sm">
                <span className="text-green-500 font-black text-xs md:text-base">✓</span>
                <span className="text-[9px] md:text-[10px] font-black text-slate-800 uppercase tracking-widest">{c}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-center gap-6 pt-8 md:pt-10 border-t border-slate-50">
            <div className="text-center sm:text-left">
              <span className="text-[10px] md:text-[11px] font-black text-slate-400 uppercase tracking-[3px] md:tracking-[4px] block mb-1">Market Value</span>
              <span className="text-4xl md:text-6xl font-black text-slate-950 tracking-tighter">{product.price}</span>
            </div>
            <a 
              href={amazonLink} 
              target="_blank" 
              rel="nofollow sponsored" 
              className="w-full sm:w-auto bg-slate-950 text-white px-8 py-4 md:px-12 md:py-7 rounded-xl md:rounded-[24px] font-black text-lg md:text-xl shadow-2xl flex items-center justify-center gap-4 hover:scale-105 transition-all duration-500 group/btn"
            >
              Verify Price →
            </a>
          </div>
        </div>

        {/* Knowledge Hub */}
        <div className="w-full bg-[#fcfdfe] p-6 sm:p-12 lg:p-24 border-t border-slate-50">
           <div className="text-center mb-10 md:mb-16">
              <span className="text-[10px] md:text-[11px] font-black text-slate-400 uppercase tracking-[4px] md:tracking-[8px] mb-3 md:mb-4 block">AEO Intelligence Hub</span>
              <h4 className="text-xl md:text-3xl font-black text-slate-950 tracking-tight">Expert Technical Insights</h4>
           </div>
           <div className="max-w-4xl mx-auto space-y-4 md:space-y-6">
              {(product.faqs || [
                { question: "Performance?", answer: "Exceeds all 2025 benchmarks." },
                { question: "Build Quality?", answer: "Industrial grade durability." }
              ]).map((faq, idx) => (
                <div key={idx} className="bg-white border border-slate-100 p-6 md:p-10 rounded-[20px] md:rounded-[32px] shadow-sm flex flex-col gap-3 md:gap-4 group/faq hover:border-blue-300 transition-all">
                  <div className="flex items-start md:items-center gap-3 md:gap-5">
                    <span className="bg-slate-950 text-white w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center font-black text-sm md:text-lg flex-shrink-0">Q</span>
                    <span className="font-black text-base md:text-xl text-slate-950 tracking-tight leading-tight">{faq.question}</span>
                  </div>
                  <div className="pl-11 md:pl-16 text-slate-600 text-sm md:text-lg leading-relaxed font-normal">
                    {faq.answer}
                  </div>
                </div>
              ))}
           </div>
           
           <div className="mt-12 md:mt-20 pt-8 md:pt-10 border-t border-dashed border-slate-200 text-center flex justify-center flex-wrap gap-4 md:gap-8">
              {(product.entities || ["SOTA", "Luxury"]).map((e, idx) => (
                <span key={idx} className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-[2px] md:tracking-[3px]">• {e}</span>
              ))}
           </div>
        </div>
      </div>
      <style>{`
        @keyframes sotaFloatV45 { 0%, 100% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-10px) rotate(1deg); } }
        @media (min-width: 1024px) {
           @keyframes sotaFloatV45 { 0%, 100% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-20px) rotate(2deg); } }
        }
      `}</style>
    </div>
  );
};
