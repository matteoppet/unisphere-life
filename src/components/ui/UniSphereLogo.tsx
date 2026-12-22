import React from "react";

export const UNISPHERE_QUOTE = "Track courses, exams, and study sessions.";

interface GridCell {
  key: string;
  x: number;
  y: number;
  fill: string;
}

function resolveGridCellColor(row: number, col: number): string {
  if (row === 1 && col === 4) return "#39d353";
  if (row === 2 && col >= 2 && col <= 6) return "#39d353";
  if (row === 3) return "#39d353";
  if (row === 4 && col >= 2 && col <= 6) return "#26a641";
  if ((row === 5 || row === 6) && col >= 2 && col <= 6) return "#006d32";
  if ((row === 5 || row === 6 || row === 7) && col === 8) return "#9be9a8";
  return (row + col) % 2 === 0 ? "#161b22" : "#1c2330";
}

const GRID_CELLS: readonly GridCell[] = Array.from({ length: 81 }, (_, idx) => {
  const row = Math.floor(idx / 9);
  const col = idx % 9;
  return {
    key: `${row}-${col}`,
    x: Number((12 + col * 9.55).toFixed(2)),
    y: Number((12 + row * 9.55).toFixed(2)),
    fill: resolveGridCellColor(row, col),
  };
});

export interface UniSphereLogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Renders the 9x9 contribution-grid graduation cap mark on a transparent outer canvas.
 */
export function UniSphereLogoMark({
  size = 24,
  className,
}: UniSphereLogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 108 108"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="0.75"
        y="0.75"
        width="106.5"
        height="106.5"
        rx="23.25"
        fill="#0d1117"
        stroke="#21262d"
        strokeWidth="1.5"
      />
      {GRID_CELLS.map((cell) => (
        <rect
          key={cell.key}
          x={cell.x}
          y={cell.y}
          width="7.6"
          height="7.6"
          rx="1.8"
          fill={cell.fill}
        />
      ))}
    </svg>
  );
}
