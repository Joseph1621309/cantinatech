import React, { useState } from 'react';
import { Coffee, CupSoda, UtensilsCrossed } from 'lucide-react';

interface ProductVisualProps {
  name: string;
  imageUrl?: string | null;
  categoryName?: string;
  className?: string;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({
  name,
  imageUrl,
  categoryName,
  className = 'w-full h-44',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#F5F2F1] ${className}`}>
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const lower = name.toLowerCase();
  const isDrink = lower.includes('refrigerante') || lower.includes('água') || lower.includes('agua') || lower.includes('suco');
  const isCoffee = lower.includes('café') || lower.includes('cafe');

  return (
    <div
      className={`relative overflow-hidden flex flex-col items-center justify-center bg-gradient-to-br from-[#FFF7F7] via-[#F7DDE1]/55 to-[#F5F2F1] border-b border-[#EBDCDC] ${className}`}
      role="img"
      aria-label={name}
    >
      {lower.includes('misto') ? (
        <svg viewBox="0 0 120 90" className="w-24 h-20" fill="none" aria-hidden="true">
          <rect x="20" y="24" width="80" height="44" rx="10" fill="#F2D2A9" stroke="#79364F" strokeWidth="2.5" />
          <path d="M24 44H96" stroke="#E5B75B" strokeWidth="7" strokeLinecap="round" />
          <path d="M26 50H94" stroke="#E98F9A" strokeWidth="5" strokeLinecap="round" />
          <line x1="34" y1="30" x2="86" y2="62" stroke="#79364F" strokeWidth="2" strokeDasharray="4 4" />
        </svg>
      ) : lower.includes('queijo') ? (
        <svg viewBox="0 0 120 90" className="w-24 h-20" fill="none" aria-hidden="true">
          <circle cx="44" cy="48" r="18" fill="#F2C97D" stroke="#79364F" strokeWidth="2.5" />
          <circle cx="72" cy="45" r="20" fill="#E5B75B" stroke="#79364F" strokeWidth="2.5" />
          <circle cx="58" cy="56" r="16" fill="#F7DC9C" stroke="#79364F" strokeWidth="2.5" />
        </svg>
      ) : lower.includes('refrigerante') ? (
        <svg viewBox="0 0 120 90" className="w-24 h-20" fill="none" aria-hidden="true">
          <rect x="42" y="16" width="36" height="58" rx="6" fill="#C96D83" stroke="#79364F" strokeWidth="2.5" />
          <rect x="42" y="34" width="36" height="18" fill="#FFF7F7" />
          <circle cx="60" cy="43" r="5" fill="#39877F" />
          <path d="M47 16V12H73V16" stroke="#79364F" strokeWidth="2.5" />
        </svg>
      ) : lower.includes('água') || lower.includes('agua') ? (
        <svg viewBox="0 0 120 90" className="w-24 h-20" fill="none" aria-hidden="true">
          <rect x="45" y="20" width="30" height="54" rx="8" fill="#EAF4F3" stroke="#39877F" strokeWidth="2.5" />
          <rect x="52" y="11" width="16" height="9" rx="2" fill="#39877F" />
          <path d="M46 42C53 39 67 45 74 42" stroke="#39877F" strokeWidth="2" />
        </svg>
      ) : (
        <div className="w-12 h-12 rounded-xl bg-white/90 border border-[#EBDCDC] flex items-center justify-center text-[#79364F]">
          {isCoffee ? (
            <Coffee className="w-6 h-6" />
          ) : isDrink ? (
            <CupSoda className="w-6 h-6" />
          ) : (
            <UtensilsCrossed className="w-6 h-6" />
          )}
        </div>
      )}
      <span className="mt-1 text-[11px] font-medium text-[#79364F]/80">{categoryName || 'CantinaTech'}</span>
    </div>
  );
};
