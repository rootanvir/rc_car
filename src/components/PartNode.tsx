import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { PARTS, PIN_COLOR, PHOTOS, partPhoto, pinPoint, pinLabelStyle, PartIcon } from '../lib/parts';

const BADGE: Record<string, (p: any) => string> = {
  battery: (p) => (p.cells ?? 3) + 'S',
  fuse: (p) => (p.amps ?? 5) + ' A',
  switch: (p) => (p.closed ? 'ON' : 'OFF'),
  buck: (p) => Number(p.vout ?? 5).toFixed(p.vout % 1 ? 1 : 0) + ' V',
  l298n: (p) => (p.pwm ?? 100) + '%',
  rail: (p) => p.label ?? '',
  cap: (p) => (p.uf >= 1 ? p.uf + ' µF' : p.uf * 1000 + ' nF'),
  bms: (p) => (p.amps ?? 20) + ' A',
};

function PartNode({ id, data, selected }: NodeProps) {
  const def = PARTS[(data as any).type];
  if (!def) return null;
  const props = (data as any).props || {};
  const sim = (data as any).sim as { text: string; status: string } | undefined;
  const connected: Record<string, boolean> = (data as any).connected || {};
  const badge = BADGE[def.type]?.(props) ?? '';

  if (def.type === 'rail') {
    return (
      <div className={'part rail' + (selected ? ' sel' : '') + ' st-' + (sim?.status || 'off')} style={{ width: def.w, height: def.h }}>
        <span className="rail-lbl">{props.label || 'BUS'}</span>
        <span className="rail-v">{sim?.text}</span>
        {def.pins.map((pin) => {
          const p = pinPoint(def, pin);
          return (
            <Handle
              key={pin.id}
              id={pin.id}
              type="source"
              position={pin.side === 't' ? Position.Top : Position.Bottom}
              className={'pin-h' + (connected[pin.id] ? ' conn' : '')}
              style={{ left: p.x, top: p.y, transform: 'translate(-50%, -50%)', background: PIN_COLOR[pin.kind] }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={'part' + (selected ? ' sel' : '') + ' st-' + (sim?.status || 'off')}
      style={{ width: def.w, height: def.h }}
    >
      <div className="part-hd">
        <span className="led" />
        <span className="part-ic"><PartIcon type={def.type} size={15} /></span>
        <span className="part-name">{def.name}</span>
        {badge && <span className="part-badge">{badge}</span>}
      </div>

      <div className="part-art"><PartIcon type={def.type} size={def.h > 160 ? 46 : 30} /></div>

      {PHOTOS.has(def.type) && (
        <div
          className="part-photo"
          style={{
            paddingLeft: def.pins.some((p) => p.side === 'l') ? 30 : 8,
            paddingRight: def.pins.some((p) => p.side === 'r') ? 30 : 8,
          }}
        >
          <img
            src={partPhoto(def.type)}
            alt=""
            draggable={false}
            loading="lazy"
            style={{ maxWidth: def.h > 180 ? 116 : 92 }}
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
        </div>
      )}

      {sim?.text && <div className="part-read">{sim.text}</div>}

      {def.type === 'switch' && (
        <button
          className={'sw-btn nodrag' + (props.closed ? ' on' : '')}
          onClick={(e) => { e.stopPropagation(); (data as any).onToggle?.(id); }}
          title={props.closed ? 'Open the switch' : 'Close the switch'}
        >
          {props.closed ? 'ON' : 'OFF'}
        </button>
      )}

      {def.pins.map((pin) => {
        const p = pinPoint(def, pin);
        const st = pinLabelStyle(def, pin);
        return (
          <React.Fragment key={pin.id}>
            <span className={'pin-lbl k-' + pin.kind} style={st}>{pin.label}</span>
            <Handle
              id={pin.id}
              type="source"
              position={pin.side === 'l' ? Position.Left : pin.side === 'r' ? Position.Right : pin.side === 't' ? Position.Top : Position.Bottom}
              className={'pin-h' + (connected[pin.id] ? ' conn' : '')}
              style={{ left: p.x, top: p.y, transform: 'translate(-50%, -50%)', background: PIN_COLOR[pin.kind] }}
              title={pin.label + (pin.hint ? ' — ' + pin.hint : '')}
            />
          </React.Fragment>
        );
      })}
    </div>
  );
}

export default React.memo(PartNode);
