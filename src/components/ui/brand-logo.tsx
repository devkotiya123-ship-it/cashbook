import * as React from 'react';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 rounded-xl',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
};

export function BrandLogo({ className, size = 'md' }: BrandLogoProps) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden shadow-xs',
        SIZE_CLASSES[size],
        className
      )}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="cashbook-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#312e81" />
          </linearGradient>
          <linearGradient id="cashbook-accent" x1="18" y1="12" x2="48" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#cashbook-bg)" />
        {/* Ledger / Card peek behind wallet */}
        <path
          d="M17 20C17 16.6863 19.6863 14 23 14H43C45.7614 14 48 16.2386 48 19V22H17V20Z"
          fill="url(#cashbook-accent)"
        />
        {/* Crisp White Cashbook Wallet Body */}
        <rect x="13" y="20" width="38" height="30" rx="7" fill="#ffffff" />
        {/* Emerald Clasp */}
        <rect x="41" y="30" width="12" height="10" rx="5" fill="#10b981" />
        <circle cx="46" cy="35" r="2.2" fill="#ffffff" />
        {/* Bold Deep Indigo Rupee Mark */}
        <path
          d="M22 28.5H34M22 33.5H33M22 28.5C27.5 28.5 29.8 30.2 29.8 33.5C29.8 36.8 27 38.6 22 38.6L30.8 45.2"
          stroke="#312e81"
          strokeWidth="3.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
