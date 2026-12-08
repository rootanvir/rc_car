import React from 'react';
import { PARTS, PIN_COLOR, PHOTOS, partPhoto, PartIcon } from '../lib/parts';
import type { PartSim, SimResult } from '../lib/solver';

export default function Inspector({
  node, sim, pinV, onProp, onDelete, onClose,
}: {
  node: any | null;
  sim: SimResult;
  pinV: Record<string, number>;
  onProp: (key: string, val: any) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  if (!node) return <Summary sim={sim} />;
  const def = PARTS[node.data.type];
  const ps: PartSim | undefined = sim.parts[node.id];
  const props = node.data.props || {};

  return (
    <div className="insp">
      <div className="insp-hd">
        <span className="insp-ic">
          {PHOTOS.has(def.type)
            ? <img src={partPhoto(def.type)} alt="" draggable={false} />
            : <PartIcon type={def.type} size={18} />}
        </span>
        <div className="insp-title">
          <b>{def.name}</b>
          <span className={'dot st-' + (ps?.status || 'off')} />
        </div>
        <button className="icon-btn" onClick={onClose} title="Deselect">×</button>
      </div>

      <p className="insp-desc">{def.desc}</p>

      {def.props?.length ? (
        <div className="insp-props">
          {def.props.map((pr) => (
            <React.Fragment key={pr.key}>
              <label className="prop">
                <span>{pr.label}</span>
                {pr.kind === 'bool' ? (
                  <input
                    type="checkbox"
                    checked={!!props[pr.key]}
                    onChange={(e) => onProp(pr.key, e.target.checked)}
                  />
                ) : pr.kind === 'sel' ? (
                  <select value={props[pr.key]} onChange={(e) => onProp(pr.key, e.target.value)}>
                    {pr.options?.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                  </select>
                ) : (
                  <span className="prop-num">
                    <input
                      type="number"
                      value={props[pr.key]}
                      min={pr.min}
                      max={pr.max}
                      step={pr.step ?? 1}
                      onChange={(e) => {
                        const n = parseFloat(e.target.value);
                        if (!isNaN(n)) onProp(pr.key, Math.min(pr.max ?? 1e9, Math.max(pr.min ?? 0, n)));
                      }}
                    />
                    {pr.unit && <i>{pr.unit}</i>}
                  </span>
                )}
              </label>
              {pr.presets && (
                <div className="prop-chips">
                  {pr.presets.map((v) => (
                    <button
                      key={v}
                      className={Number(props[pr.key]) === v ? 'on' : ''}
                      onClick={() => onProp(pr.key, v)}
                    >
                      {v}{pr.key === 'cells' ? 'S' : pr.unit ? ' ' + pr.unit : ''}
                    </button>
                  ))}
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      ) : null}

      {def.type === 'battery' && (
        <p className={'insp-note' + (props.cells === 4 ? ' warn' : '')}>
          {props.cells}S pack = {(props.cells * 4.2).toFixed(1)} V full,{' '}
          {(props.cells * 3.7).toFixed(1)} V nominal, ~{(props.cells * 3).toFixed(1)} V empty.
          {props.cells === 4 ? ' 4S is the maximum the L298N and the bucks should see — the 6 V motors still need their own buck.' : ''}
        </p>
      )}

      <div className="insp-sec">Live pins</div>
      <div className="pins">
        {def.pins.map((pin) => {
          const v = pinV[node.id + '|' + pin.id] ?? 0;
          const isRail = def.type === 'rail';
          return (
            <div className="pin-row" key={pin.id}>
              <span className="pin-dot" style={{ background: PIN_COLOR[pin.kind] }} />
              <span className="pin-nm">{pin.label}</span>
              <span className={'pin-v' + (Math.abs(v) > 0.4 ? ' hot' : '')}>{v.toFixed(2)} V</span>
            </div>
          );
        })}
      </div>

      {ps && (
        <div className="insp-measure">
          <div><span>Across the part</span><b>{ps.v.toFixed(2)} V</b></div>
          <div><span>Current</span><b>{ps.i.toFixed(2)} A</b></div>
        </div>
      )}

      <div className="tipbox">
        <b>Watch out</b>
        <p>{def.tip}</p>
      </div>

      <button className="danger-btn" onClick={onDelete}>Delete this part</button>
    </div>
  );
}

function Summary({ sim }: { sim: SimResult }) {
  const bad = sim.issues.filter((i) => i.sev === 'bad').length;
  const warn = sim.issues.filter((i) => i.sev === 'warn').length;
  const batt = Object.entries(sim.parts).find(([, p]) => false);
  void batt;

  return (
    <div className="insp">
      <div className="insp-hd">
        <span className="insp-ic accent">◎</span>
        <div className="insp-title"><b>Bench</b><span className={'dot ' + (bad ? 'st-bad' : warn ? 'st-warn' : 'st-ok')} /></div>
      </div>
      <p className="insp-desc">
        Select any part to change its values and see the voltage on every pin. Click a wire and press Delete to cut it.
      </p>
      <div className="insp-sec">Wire colours</div>
      <div className="legend">
        <span><i style={{ background: '#3b4d60' }} />dead</span>
        <span><i style={{ background: '#4fd67e' }} />3.3 V</span>
        <span><i style={{ background: '#f5b544' }} />5 V</span>
        <span><i style={{ background: '#ff9d5c' }} />7.4 V</span>
        <span><i style={{ background: '#ff6b6b' }} />12 V</span>
      </div>
      <div className="insp-sec">How this works</div>
      <ol className="howto">
        <li>Drag from any pin to another pin to make a wire.</li>
        <li>The solver runs instantly — every wire is coloured by its real voltage.</li>
        <li>Problems appear live, with the exact voltage that causes them.</li>
        <li>Load a broken example from the top bar to see what a mistake looks like.</li>
      </ol>
      <div className="tipbox">
        <b>This is a model, not a multimeter</b>
        <p>Motors are treated as resistors and the buck converters as ideal sources. It is accurate about wiring mistakes and voltages; it will not model switching ripple.</p>
      </div>
    </div>
  );
}
