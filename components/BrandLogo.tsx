'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Wallet } from 'lucide-react';
import logoEmblem from '@/src/assets/images/logo_meu_dinheiro_1798429527188.jpg';

interface BrandLogoProps {
  size?: 'sm' | 'md';
}

export default function BrandLogo({ size = 'md' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const iconBoxSize =
    size === 'sm' ? 'h-7 w-7 sm:h-8 sm:w-8 rounded-lg' : 'h-9 w-9 rounded-xl';
  const textSize = size === 'sm' ? 'text-sm sm:text-base' : 'text-base sm:text-lg';

  return (
    <span
      className={`inline-flex items-center ${
        size === 'sm' ? 'gap-2' : 'gap-2.5'
      } whitespace-nowrap shrink-0 select-none`}
    >
      <span
        className={`relative inline-flex ${iconBoxSize} items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-800 to-emerald-950 ring-1 ring-emerald-500/30 shadow-xs shrink-0`}
      >
        {!imgError ? (
          <Image
            src={logoEmblem}
            alt="Meu Dinheiro 2.1"
            width={40}
            height={40}
            priority
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover scale-[1.28]"
          />
        ) : (
          <Wallet className="h-4.5 w-4.5 text-emerald-300" aria-hidden="true" />
        )}
      </span>
      <span
        className={`${textSize} font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap`}
      >
        Meu{' '}
        <span className="text-emerald-600 dark:text-emerald-400">Dinheiro</span>{' '}
        <span className="font-mono text-[0.82em] font-semibold text-slate-500 dark:text-slate-400">
          2.1
        </span>
      </span>
    </span>
  );
}
