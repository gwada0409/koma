import React from 'react';

interface KomaLogoProps {
  variant?: 'badge' | 'mark' | 'full';
  className?: string;
}

export const KomaLogo: React.FC<KomaLogoProps> = ({ variant = 'mark', className = '' }) => {
  if (variant === 'badge') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        className={className || 'w-9 h-9'}
        role="img"
        aria-label="Koma"
      >
        <rect x="0" y="0" width="64" height="64" rx="15" ry="15" fill="#EAE4DC" />
        <g fill="none" stroke="#1C1917" strokeWidth="3.2" strokeLinecap="square" strokeLinejoin="miter">
          <path d="M11 21 V11 H21" />
          <path d="M43 11 H53 V21" />
          <path d="M11 43 V53 H21" />
          <path d="M43 53 H53 V43" />
        </g>
        <path
          fill="#1C1917"
          d="M22 19.5 H26.9 V44.5 H22 Z M26.9 30.8 L36 19.5 H41.8 L31.6 31.6 L42.3 44.5 H36.3 L28.3 34.6 L26.9 36.3 Z"
        />
      </svg>
    );
  }

  if (variant === 'full') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 360 190"
        className={className || 'w-44 h-auto'}
        role="img"
        aria-label="Koma Studio Booth"
      >
        <g
          transform="translate(148, 8)"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="square"
          strokeLinejoin="miter"
        >
          <path d="M8 20 V8 H20" />
          <path d="M44 8 H56 V20" />
          <path d="M8 44 V56 H20" />
          <path d="M44 56 H56 V44" />
          <path d="M22 20 V44 L41 20" strokeLinejoin="round" />
          <path d="M31.5 32 L41 44" strokeLinejoin="round" />
        </g>
        <text
          x="180"
          y="130"
          textAnchor="middle"
          fill="currentColor"
          fontFamily="Georgia, 'Iowan Old Style', 'Times New Roman', serif"
          fontSize="42"
          fontWeight="400"
          letterSpacing="14"
        >
          KOMA
        </text>
        <text
          x="180"
          y="158"
          textAnchor="middle"
          fill="currentColor"
          opacity="0.72"
          fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
          fontSize="11.5"
          fontWeight="400"
          letterSpacing="5"
        >
          STUDIO BOOTH
        </text>
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className || 'w-5 h-5'}
      role="img"
      aria-label="Koma"
    >
      <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="square" strokeLinejoin="miter">
        <path d="M8 20 V8 H20" />
        <path d="M44 8 H56 V20" />
        <path d="M8 44 V56 H20" />
        <path d="M44 56 H56 V44" />
        <path d="M22 20 V44 L41 20" strokeLinejoin="round" />
        <path d="M31.5 32 L41 44" strokeLinejoin="round" />
      </g>
    </svg>
  );
};
