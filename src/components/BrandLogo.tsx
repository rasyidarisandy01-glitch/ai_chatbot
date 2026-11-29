'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { ProviderMode } from '@/types/chat';

interface BrandLogoProps {
  size?: 'sm' | 'lg';
  provider?: ProviderMode;
  className?: string;
}

export function BrandLogo({
  size = 'sm',
  provider = 'gemini',
  className = '',
}: BrandLogoProps) {
  const [imageError, setImageError] = useState(false);

  const isLarge = size === 'lg';

  const containerClasses = isLarge
    ? `flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border shadow-lg ${
        imageError
          ? provider === 'ollama'
            ? 'bg-gradient-to-br from-emerald-500/20 to-teal-600/20 border-emerald-500/30 text-emerald-400'
            : 'bg-gradient-to-br from-blue-500/20 to-indigo-600/20 border-blue-500/30 text-blue-400'
          : 'border-zinc-800/80 bg-[#18181b]'
      }`
    : `flex h-7 w-7 items-center justify-center overflow-hidden rounded-lg shadow-sm ${
        imageError
          ? 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white'
          : 'bg-[#18181b]'
      }`;

  return (
    <div className={`${containerClasses} ${className}`.trim()}>
      {!imageError ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/logo.png"
          alt="Nyx Logo"
          onError={() => setImageError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Sparkles className={isLarge ? 'h-7 w-7' : 'h-4 w-4'} />
      )}
    </div>
  );
}
