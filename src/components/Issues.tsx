import React from 'react';
import type { Issue } from '../lib/solver';

const ICON: Record<Issue['sev'], string> = { bad: '✕', warn: '!', info: 'i' };

export default function Issues({
  issues, onFocus, running,
}: {
  issues: Issue[];
  onFocus: (nodeId: string) => void;
  running: boolean;
}) {
  const bad = issues.filter((i) => i.sev === 'bad').length;
  const warn = issues.filter((i) => i.sev === 'warn').length;

  return (
    <div className="issues">
      <div className="iss-top">
        <div className="iss-score">
          <b className={bad ? 'bad' : warn ? 'warn' : 'ok'}>
            {bad ? bad + ' critical' : warn ? warn + ' warning' + (warn > 1 ? 's' : '') : 'All clear'}
          </b>
          <span>{running ? 'solver live' : 'power off'}</span>
        </div>
        <div className="iss-bars" aria-hidden>
          <i className={bad ? 'on b' : ''} />
          <i className={warn ? 'on w' : ''} />
          <i className={!bad && !warn ? 'on g' : ''} />
        </div>
      </div>

      {!issues.length && (
        <div className="all-good">
          <div className="ag-ring">✓</div>
          <b>Nothing is on fire.</b>
          <p>Every rail is inside its ratings and current has a path back to the pack. Remember to still check it with a multimeter on the real build.</p>
        </div>
      )}

      <div className="iss-list">
        {issues.map((it) => (
          <div key={it.id} className={'iss it-' + it.sev}>
            <div className="iss-ic">{ICON[it.sev]}</div>
            <div className="iss-body">
              <div className="iss-title">{it.title}</div>
              <p className="iss-detail">{it.detail}</p>
              {!!it.nodes?.length && (
                <button className="iss-loc" onClick={() => onFocus(it.nodes![0])}>
                  Show me →
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
