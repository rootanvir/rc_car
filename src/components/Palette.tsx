import React, { useMemo, useState } from 'react';
import { PART_LIST, PartIcon, PHOTOS, partPhoto, type PartDef } from '../lib/parts';

const CATS = ['Power', 'Control', 'Driver', 'Load', 'Passive'] as const;

export default function Palette({ onAdd }: { onAdd: (type: string) => void }) {
  const [q, setQ] = useState('');
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return PART_LIST.filter((p) => !s || p.name.toLowerCase().includes(s) || p.desc.toLowerCase().includes(s));
  }, [q]);

  return (
    <aside className="palette">
      <div className="pal-head">
        <span className="eyebrow">Parts</span>
        <input
          className="pal-search"
          placeholder="Search…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search parts"
        />
      </div>
      <div className="pal-scroll">
        {CATS.map((cat) => {
          const list = items.filter((p) => p.cat === cat);
          if (!list.length) return null;
          return (
            <div key={cat} className="pal-group">
              <div className="pal-cat">{cat}</div>
              {list.map((p) => (
                <PaletteItem key={p.type} def={p} onAdd={onAdd} />
              ))}
            </div>
          );
        })}
        {!items.length && <div className="pal-empty">No part matches “{q}”.</div>}
      </div>
      <div className="pal-foot">
        Drag onto the bench, or click to drop it in the middle.
      </div>
    </aside>
  );
}

function PaletteItem({ def, onAdd }: { def: PartDef; onAdd: (t: string) => void }) {
  return (
    <button
      className="pal-item"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-rcpart', def.type);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={() => onAdd(def.type)}
      title={def.desc}
    >
      <span className="pal-ic">
        {PHOTOS.has(def.type)
          ? <img src={partPhoto(def.type)} alt="" loading="lazy" draggable={false} />
          : <PartIcon type={def.type} size={17} />}
      </span>
      <span className="pal-txt">
        <span className="pal-name">{def.name}</span>
        <span className="pal-sub">{def.desc.split('.')[0]}.</span>
      </span>
      <span className="pal-plus">+</span>
    </button>
  );
}
