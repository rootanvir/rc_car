import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, Panel,
  useNodesState, useEdgesState, useReactFlow, addEdge, ConnectionMode,
  type Connection, type XYPosition, type Node, type Edge,
} from '@xyflow/react';
import PartNode from './components/PartNode';
import WireEdge from './components/WireEdge';
import Palette from './components/Palette';
import Inspector from './components/Inspector';
import Issues from './components/Issues';
import { PARTS } from './lib/parts';
import { simulate } from './lib/solver';
import { PRESETS } from './lib/presets';

const nodeTypes = { part: PartNode };
const edgeTypes = { wire: WireEdge };
const LS = 'rcbench.v2';

let uid = 0;
const nextId = (t: string) => t + '_' + (++uid).toString(36) + Math.random().toString(36).slice(2, 5);

function Bench() {
  const { screenToFlowPosition, fitView, setCenter } = useReactFlow();

  const params = useMemo(() => new URLSearchParams(location.search), []);
  const startSel = params.get('sel');

  const start = useMemo(() => {
    const id = params.get('p');
    const p = id ? PRESETS.find((x) => x.id === id) : null;
    if (p) {
      return { nodes: p.circuit.nodes, edges: p.circuit.edges, id: p.id, notice: { title: p.name, text: p.blurb } };
    }
    try {
      const raw = localStorage.getItem(LS);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved.nodes) && Array.isArray(saved.edges)) {
          return { nodes: saved.nodes, edges: saved.edges, id: 'custom', notice: null };
        }
      }
    } catch { /* ignore */ }
    return {
      nodes: PRESETS[0].circuit.nodes,
      edges: PRESETS[0].circuit.edges,
      id: 'reference',
      notice: { title: PRESETS[0].name, text: PRESETS[0].blurb },
    };
  }, [params]);

  const [nodes, setNodes, onNodesChange] = useNodesState<any>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>(start.edges);
  const [presetId, setPresetId] = useState(start.id);
  const [power, setPower] = useState(true);
  const [tab, setTab] = useState<'issues' | 'inspect'>('issues');
  const [selectedId, setSelectedId] = useState<string | null>(startSel);
  const [notice, setNotice] = useState<{ title: string; text: string } | null>(start.notice);

  /* ---------------------------------------------------------------- model */
  const sim = useMemo(() => {
    const parts = nodes.map((n: any) => ({ id: n.id, type: n.data.type, props: n.data.props || {} }));
    const wires = edges
      .filter((e: any) => e.source && e.target)
      .map((e: any) => ({ id: e.id, a: e.source + '|' + e.sourceHandle, b: e.target + '|' + e.targetHandle }));
    return simulate(parts, wires, power);
  }, [nodes, edges, power]);

  const connected = useMemo(() => {
    const map: Record<string, Record<string, boolean>> = {};
    for (const e of edges as any[]) {
      const s = e.source, sh = e.sourceHandle, t = e.target, th = e.targetHandle;
      if (!s || !t) continue;
      (map[s] ||= {})[sh] = true;
      (map[t] ||= {})[th] = true;
    }
    return map;
  }, [edges]);

  const toggleSwitch = useCallback((id: string) => {
    setNodes((ns: any[]) =>
      ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, props: { ...n.data.props, closed: !n.data.props.closed } } } : n)),
    );
  }, [setNodes]);

  const viewNodes = useMemo(
    () => nodes.map((n: any) => ({
      ...n,
      data: { ...n.data, sim: sim.parts[n.id], connected: connected[n.id] || {}, onToggle: toggleSwitch },
    })),
    [nodes, sim, connected, toggleSwitch],
  );

  const viewEdges = useMemo(
    () => edges.map((e: any) => ({ ...e, data: { v: sim.edgeV[e.id] ?? 0, i: sim.edgeI[e.id] ?? 0 } })),
    [edges, sim],
  );

  /* --------------------------------------------------------------- actions */
  const addPart = useCallback((type: string, pos?: XYPosition) => {
    const def = PARTS[type];
    if (!def) return;
    const at = pos ?? screenToFlowPosition({ x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 });
    const id = nextId(type);
    setNodes((ns: any[]) => {
      let x = Math.round(at.x - def.w / 2);
      let y = Math.round(at.y - def.h / 2);
      if (!pos) {
        let guard = 0;
        const clash = () => ns.some((n: any) => {
          const d = PARTS[n.data.type];
          if (!d) return false;
          return !(x + def.w + 26 < n.position.x || n.position.x + d.w + 26 < x ||
                   y + def.h + 26 < n.position.y || n.position.y + d.h + 26 < y);
        });
        while (clash() && guard++ < 80) {
          x += def.w + 32;
          if (x > at.x + 760) { x = Math.round(at.x - def.w / 2); y += def.h + 34; }
        }
      }
      return [...ns, { id, type: 'part', position: { x, y }, data: { type, props: { ...def.defaults } } }];
    });
    setTab('inspect');
  }, [setNodes, screenToFlowPosition]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/x-rcpart');
    if (!type) return;
    addPart(type, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  }, [addPart, screenToFlowPosition]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    setEdges((eds: any[]) => {
      const same = (x: any) =>
        (x.source === c.source && x.sourceHandle === c.sourceHandle && x.target === c.target && x.targetHandle === c.targetHandle) ||
        (x.source === c.target && x.sourceHandle === c.targetHandle && x.target === c.source && x.targetHandle === c.sourceHandle);
      if (eds.some(same)) return eds;
      return addEdge({ ...c, id: nextId('w'), type: 'wire' }, eds);
    });
  }, [setEdges]);

  const updateProp = useCallback((key: string, val: any) => {
    if (!selectedId) return;
    setNodes((ns: any[]) => ns.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, props: { ...n.data.props, [key]: val } } } : n)));
  }, [selectedId, setNodes]);

  const removeSelected = useCallback(() => {
    if (!selectedId) return;
    setNodes((ns: any[]) => ns.filter((n) => n.id !== selectedId));
    setEdges((es: any[]) => es.filter((e) => e.source !== selectedId && e.target !== selectedId));
    setSelectedId(null);
  }, [selectedId, setNodes, setEdges]);

  const loadPreset = useCallback((id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setNodes(p.circuit.nodes.map((n: any) => ({ ...n, selected: false, data: { ...n.data, props: { ...n.data.props } } })));
    setEdges(p.circuit.edges.map((e: any) => ({ ...e })));
    setPresetId(id);
    setSelectedId(null);
    setNotice({ title: p.name, text: p.blurb });
    setTab('issues');
    setTimeout(() => {
      if (p.circuit.nodes.length && window.innerWidth > 1000) fitView({ padding: 0.08, duration: 600, maxZoom: 1.05 });
    }, 60);
  }, [setNodes, setEdges, fitView]);

  const clearAll = useCallback(() => {
    if (!confirm('Clear the bench? This removes every part and wire.')) return;
    setNodes([]); setEdges([]); setSelectedId(null); setPresetId('blank');
    setNotice({ title: 'Blank bench', text: 'Drag parts in from the left. Start with the battery, then the fuse and switch.' });
  }, [setNodes, setEdges]);

  const focusNode = useCallback((id: string) => {
    const n: any = nodes.find((x: any) => x.id === id);
    if (!n) return;
    setNodes((ns: any[]) => ns.map((x) => ({ ...x, selected: x.id === id })));
    setSelectedId(id);
    setTab('inspect');
    const def = PARTS[n.data.type];
    setCenter(n.position.x + (def?.w ?? 160) / 2, n.position.y + (def?.h ?? 100) / 2, { zoom: 0.9, duration: 550 });
  }, [nodes, setNodes, setCenter]);

  /* ------------------------------------------------------------ persistence */
  useEffect(() => {
    if (!startSel) return;
    const t = setTimeout(() => focusNode(startSel), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(LS, JSON.stringify({
          nodes: nodes.map((n: any) => ({ id: n.id, type: n.type, position: n.position, data: n.data })),
          edges,
        }));
      } catch { /* quota */ }
    }, 450);
    return () => clearTimeout(t);
  }, [nodes, edges]);

  const bad = sim.issues.filter((i) => i.sev === 'bad').length;
  const warn = sim.issues.filter((i) => i.sev === 'warn').length;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="brand-ic">◎</span>
          <div>
            <h1>RC Bench</h1>
            <p>wire it before you solder it</p>
          </div>
        </div>

        <div className="preset-wrap">
          <label className="eyebrow" htmlFor="preset">Example</label>
          <select id="preset" value={presetId} onChange={(e) => loadPreset(e.target.value)} className="preset-sel">
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
            {presetId === 'custom' && <option value="custom">My bench</option>}
          </select>
        </div>

        <div className="top-status">
          <span className={'live ' + (power ? 'on' : 'off')}>{power ? 'LIVE' : 'OFF'}</span>
          <span className={'cnt ' + (bad ? 'b' : warn ? 'w' : 'g')}>
            {bad ? bad + ' critical' : warn ? warn + ' warning' + (warn > 1 ? 's' : '') : 'no faults'}
          </span>
        </div>

        <div className="top-actions">
          <button className={'btn ' + (power ? 'primary' : '')} onClick={() => setPower((p) => !p)} title="Cut all power to the bench">
            {power ? 'Power: ON' : 'Power: OFF'}
          </button>
          <button className="btn" onClick={() => fitView({ padding: 0.08, duration: 500, maxZoom: 1.05 })}>Fit</button>
          <button className="btn" onClick={clearAll}>Clear</button>
          <a className="btn ghost" href="./reference/index.html" target="_blank" rel="noreferrer">Guide</a>
        </div>
      </header>

      <div className="bench">
        <Palette onAdd={addPart} />

        <div className="stage" onDrop={onDrop} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}>
          <ReactFlow
            nodes={viewNodes}
            edges={viewEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            connectionMode={ConnectionMode.Loose}
            deleteKeyCode={['Backspace', 'Delete']}
            snapToGrid
            snapGrid={[10, 10]}
            minZoom={0.2}
            maxZoom={1.6}
            fitView={typeof window !== 'undefined' ? window.innerWidth > 1000 : true}
            fitViewOptions={{ padding: 0.08, maxZoom: 1.05 }}
            onSelectionChange={({ nodes: sel }) => {
              const id = sel[0]?.id ?? null;
              setSelectedId(id);
              if (id) setTab('inspect');
            }}
            onEdgeDoubleClick={(_, edge) => setEdges((es: any[]) => es.filter((e) => e.id !== edge.id))}
            onNodeDoubleClick={(_, node) => {
              if (node.data.type === 'switch') toggleSwitch(node.id);
            }}
            defaultEdgeOptions={{ type: 'wire' }}
          >
            <Background gap={22} size={1.5} color="#1a2735" />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap pannable zoomable position="bottom-right" nodeColor={() => '#1d2d3d'} maskColor="rgba(6,10,15,.72)" className="mm" />

            {notice && (
              <Panel position="top-center" className="notice">
                <div className="notice-hd">
                  <b>{notice.title}</b>
                  <button className="icon-btn" onClick={() => setNotice(null)}>×</button>
                </div>
                <p>{notice.text}</p>
              </Panel>
            )}

            <Panel position="bottom-center" className="hintbar">
              drag <b>pin → pin</b> to wire · double-click a wire to cut · <b>Del</b> removes
            </Panel>
          </ReactFlow>
        </div>

        <aside className="side">
          <div className="tabs">
            <button className={tab === 'issues' ? 'on' : ''} onClick={() => setTab('issues')}>
              Problems
              {!!sim.issues.length && <span className={'tab-cnt ' + (bad ? 'b' : 'w')}>{sim.issues.length}</span>}
            </button>
            <button className={tab === 'inspect' ? 'on' : ''} onClick={() => setTab('inspect')}>Inspector</button>
          </div>
          <div className="side-body">
            {tab === 'issues' ? (
              <Issues issues={sim.issues} onFocus={focusNode} running={power} />
            ) : (
              <Inspector
                node={nodes.find((n: any) => n.id === selectedId) ?? null}
                sim={sim}
                pinV={sim.pinV}
                onProp={updateProp}
                onDelete={removeSelected}
                onClose={() => {
                  setNodes((ns: any[]) => ns.map((n) => ({ ...n, selected: false })));
                  setSelectedId(null);
                }}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Bench />
    </ReactFlowProvider>
  );
}

export type { Edge };
