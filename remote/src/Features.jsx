import { useCallback, useEffect, useRef, useState } from 'react';
import { tick } from './haptics.js';
import { withTv } from './api.js';

// Feature switches (bridge/features.py). One list, on the TV (Settings > Features) and here. A block that is off is hidden.
async function getFeatures() {
  const r = await fetch(withTv('/api/features'), { cache: 'no-store' });
  if (!r.ok) throw new Error('status ' + r.status);
  return (await r.json()).features || [];
}

// {id: boolean}; empty until loaded, so nothing is hidden before the answer arrives (and nothing breaks with the bridge off).
// Each TV has its own switches (`tv`): a switch of TV forgets the last TV's list, and a late answer is dropped.
export function useFeatures(open, tv) {
  const [list, setList] = useState(null);
  const seq = useRef(0);
  const refresh = useCallback(() => {
    const n = ++seq.current;
    getFeatures().then((l) => { if (n === seq.current) setList(l); }, () => {});
  }, []);
  useEffect(() => { seq.current += 1; setList(null); }, [tv]);
  useEffect(() => { if (open) refresh(); }, [open, refresh]);
  const on = {};
  (list || []).forEach((f) => { on[f.id] = f.on; });
  return { list, on, refresh, setList };
}

export function FeaturesBlock({ features }) {
  const { list, setList } = features;
  const [err, setErr] = useState('');
  if (!list) return null;
  const flip = async (f) => {
    tick();
    setErr('');
    setList(list.map((x) => (x.id === f.id ? { ...x, on: !f.on } : x)));
    try {
      const r = await fetch(withTv('/api/features'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: f.id, on: !f.on }) });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || 'status ' + r.status);
      setList(j.features);
    } catch (e) {
      setList(list);
      setErr('Couldn’t save that. Is your phone on the home Wi-Fi?');
    }
  };
  return (
    <section className="more-block group feat-block">
      <h3>Features</h3>
      <p className="more-note">Turn parts of Asher’s tvOS on or off. Nothing is deleted.</p>
      {list.map((f) => (
        <button key={f.id} className="feat-row" role="switch" aria-checked={f.on} onClick={() => flip(f)}>
          <span className="feat-text"><b>{f.label}</b><small>{f.note}</small></span>
          <span className={`feat-sw ${f.on ? 'on' : ''}`} aria-hidden="true"><i /></span>
        </button>
      ))}
      {err && <p className="more-note">{err}</p>}
    </section>
  );
}
