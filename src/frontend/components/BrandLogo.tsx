import React from 'react';

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg'; showWordmark?: boolean }> = ({
  size = 'md',
  showWordmark = true,
}) => {
  const iconSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg className={iconSize} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#F7DDE1" />
        <path
          d="M18 22C18 19.7909 19.7909 18 22 18H40C42.2091 18 44 19.7909 44 22V29C44 36.1797 38.1797 42 31 42C23.8203 42 18 36.1797 18 29V22Z"
          fill="#E98F9A"
        />
        <path
          d="M44 24H47.5C50.5376 24 53 26.4624 53 29.5V30.5C53 33.5376 50.5376 36 47.5 36H44"
          stroke="#79364F"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path d="M16 48H48" stroke="#79364F" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="31" cy="29" r="4.5" fill="#FFF7F7" />
        <circle cx="31" cy="29" r="2" fill="#39877F" />
      </svg>
      {showWordmark && (
        <span className={`font-display font-bold tracking-tight text-[#79364F] whitespace-nowrap ${textSize}`}>
          Cantina<span className="text-[#C96D83]">Tech</span>
        </span>
      )}
    </div>
  );
};
