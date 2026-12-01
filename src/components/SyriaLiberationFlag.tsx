import React from 'react';

interface SyriaLiberationFlagProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
}

const SIZE_MAP: Record<NonNullable<SyriaLiberationFlagProps['size']>, { width: number; height: number }> = {
  xs: { width: 16, height: 11 },
  sm: { width: 20, height: 14 },
  md: { width: 24, height: 16 },
  lg: { width: 32, height: 22 },
};

// Standard 5-pointed star polygon centered at (cx, cy) with outer radius r
function starPoints(cx: number, cy: number, outerR = 3.1, innerR = 1.22): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

export const SyriaLiberationFlag: React.FC<SyriaLiberationFlagProps> = ({
  size = 'sm',
  className = '',
  label = 'Syrian Liberation Flag',
}) => {
  const dims = SIZE_MAP[size] || SIZE_MAP.sm;

  return (
    <svg
      width={dims.width}
      height={dims.height}
      viewBox="0 0 36 24"
      role="img"
      aria-label={label}
      className={className}
      style={{
        display: 'inline-block',
        verticalAlign: '-0.16em',
        borderRadius: 3,
        boxShadow: '0 0 0 1px rgba(15, 23, 42, 0.22)',
        flexShrink: 0,
      }}
    >
      {/* Top green stripe */}
      <rect x="0" y="0" width="36" height="8" fill="#007A3D" />
      {/* Middle white stripe */}
      <rect x="0" y="8" width="36" height="8" fill="#FFFFFF" />
      {/* Bottom black stripe */}
      <rect x="0" y="16" width="36" height="8" fill="#000000" />
      {/* Three red 5-pointed stars centered horizontally */}
      <polygon points={starPoints(9.5, 12)} fill="#CE1126" />
      <polygon points={starPoints(18, 12)} fill="#CE1126" />
      <polygon points={starPoints(26.5, 12)} fill="#CE1126" />
    </svg>
  );
};
