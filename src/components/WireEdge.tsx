import React from 'react';
import { BaseEdge, getSmoothStepPath, type EdgeProps } from '@xyflow/react';

export function wireColor(v: number): string {
  const a = Math.abs(v);
  if (a < 0.4) return '#3b4d60';
  if (a < 4.3) return '#4fd67e';
  if (a < 5.7) return '#f5b544';
  if (a < 9.5) return '#ff9d5c';
  return '#ff6b6b';
}

function WireEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps) {
  const [path] = getSmoothStepPath({
    sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 16,
  });
  const v = (data as any)?.v ?? 0;
  const i = Math.abs((data as any)?.i ?? 0);
  const color = wireColor(v);
  const active = i > 0.004;
  const dur = Math.max(0.4, 2.4 / (0.25 + Math.log10(1 + i * 24)));

  return (
    <>
      <path d={path} fill="none" stroke={color} strokeWidth={selected ? 9 : 7} strokeOpacity={active ? 0.16 : 0.07} strokeLinecap="round" />
      <BaseEdge
        id={id}
        path={path}
        style={{ stroke: color, strokeWidth: selected ? 2.8 : 2.2, strokeDasharray: active ? undefined : '1 0' }}
      />
      {active && (
        <path
          d={path}
          fill="none"
          stroke="rgba(255,255,255,.85)"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeDasharray="2 16"
          className="wire-flow"
          style={{ animationDuration: dur.toFixed(2) + 's', opacity: Math.min(0.95, 0.35 + i * 0.2) }}
        />
      )}
    </>
  );
}

export default React.memo(WireEdge);
