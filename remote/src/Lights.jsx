import { useCallback, useEffect, useRef, useState } from 'react';
import * as Ic from './icons.jsx';
import { tick } from './haptics.js';
import { api } from './api.js';
import { Sheet } from './Sheets.jsx';

// The lights centre: Govee lights on this TV's network, plus "follow the wallpaper".
// Needs the "Govee lights" switch on for this TV (Advanced > Features) and LAN Control on in the Govee Home app.

const SWATCHES = [
  ['Red', [255, 40, 40]], ['Orange', [255, 130, 20]], ['Amber', [255, 190, 60]], ['Green', [40, 220, 90]],
  ['Teal', [30, 200, 200]], ['Blue', [50, 90, 255]], ['Purple', [150, 70, 255]], ['Pink', [255, 80, 170]],
];
const rgb = (c) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

function Toggle({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`lt-switch ${on ? 'on' : ''}`} onClick={() => { tick(); onChange(!on); }}>
      <span />
    </button>
  );
}

function Slider({ value, onCommit, label }) {
  const [v, setV] = useState(value);
  const timer = useRef(0);
  useEffect(() => setV(value), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <input type="range" min="1" max="100" value={v || 1} aria-label={label} className="lt-range"
      onChange={(e) => { const n = Number(e.target.value); setV(n); clearTimeout(timer.current); timer.current = setTimeout(() => onCommit(n), 250); }} />
  );
}

function LightTile({ dev, onSet, onRename }) {
  const st = dev.state;
  const on = Boolean(st && st.on);
  const reach = st !== null && st !== undefined;
  const [name, setName] = useState(null);
  return (
    <section className={`more-block group lt-tile ${on ? 'lit' : ''}`}>
      <div className="lt-head">
        <span className="lt-dot" style={on && st.color ? { background: rgb(st.color), color: rgb(st.color) } : undefined} aria-hidden="true" />
        {name === null ? (
          <button className="lt-name" onClick={() => setName(dev.name)} aria-label={`${dev.name}, rename`}><b>{dev.name}</b><small>{reach ? (on ? `On, ${st.brightness}%` : 'Off') : 'Not answering'}</small></button>
        ) : (
          <form className="lt-name-edit" onSubmit={(e) => { e.preventDefault(); onRename(dev.id, name); setName(null); }}>
            <input value={name} autoFocus maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => setName(null)} aria-label="Light name" enterKeyHint="done" />
          </form>
        )}
        <Toggle on={on} label={`${dev.name} power`} onChange={(v) => onSet(dev.id, { on: v })} />
      </div>
      {reach && (
        <>
          <div className="lt-row"><Ic.Sun size={18} /><Slider value={st.brightness} label={`${dev.name} brightness`} onCommit={(n) => onSet(dev.id, { brightness: n, on: true })} /></div>
          <div className="lt-swatches" role="group" aria-label={`${dev.name} colour`}>
            {SWATCHES.map(([label, c]) => (
              <button key={label} className="lt-sw" aria-label={label} style={{ background: rgb(c) }} onClick={() => { tick(); onSet(dev.id, { color: c, on: true }); }} />
            ))}
            <button className="lt-sw white warm" aria-label="Warm white" onClick={() => { tick(); onSet(dev.id, { kelvin: 2700, on: true }); }} />
            <button className="lt-sw white cool" aria-label="Cool white" onClick={() => { tick(); onSet(dev.id, { kelvin: 6500, on: true }); }} />
          </div>
        </>
      )}
    </section>
  );
}

export function LightsSheet({ open, onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const load = useCallback(() => api.govee().then((d) => { if (alive.current) { setData(d); setErr(''); } },
    () => { if (alive.current) setErr('Can’t reach the bridge.'); }), []);

  useEffect(() => {
    alive.current = true;
    if (!open) return undefined;
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 5000);
    return () => { alive.current = false; clearInterval(t); };
  }, [open, load]);

  const set = (id, body) => api.goveeSet({ id, ...body }).then(() => setTimeout(load, 400), (e) => setErr(e.message || 'That did not work.'));
  const sync = (body) => api.goveeSync(body).then(() => load(), (e) => setErr(e.message || 'That did not work.'));
  const scan = () => {
    tick(); setBusy(true); setErr('');
    api.goveeScan().then((r) => { setErr(r.found ? '' : 'No lights found. In the Govee Home app, open the light > settings and switch on LAN Control.'); load(); },
      (e) => setErr(e.message || 'Scan failed.')).finally(() => { if (alive.current) setBusy(false); });
  };
  const rename = (id, name) => api.goveeRename(id, name).then(load, () => {});

  const devs = data?.devices || [];
  const anyOn = devs.some((d) => d.state && d.state.on);
  const s = data?.sync || {};
  return (
    <Sheet open={open} onClose={onClose} title="Lights" className="lights-sheet" portal>
      {err && <p className="more-note" role="status">{err}</p>}
      {data && data.enabled === false && <p className="more-note">Govee lights are off for this TV. Switch them on in Advanced &gt; Features.</p>}
      {data && data.enabled !== false && (
        <>
          <section className="more-block group lt-sync">
            <div className="lt-head">
              <span className="row-icon"><Ic.Sparkle size={20} /></span>
              <span className="lt-name static"><b>Follow the wallpaper</b><small>{s.on ? (data.sync_info?.note || 'On') : 'Lights match the colours of the TV’s wallpaper'}</small></span>
              <Toggle on={Boolean(s.on)} label="Follow the wallpaper" onChange={(v) => sync({ on: v })} />
            </div>
            {s.on && (
              <>
                <div className="lt-row"><Ic.Sun size={18} /><Slider value={s.brightness} label="Sync brightness" onCommit={(n) => sync({ brightness: n })} /></div>
                <div className="lt-opt"><span>Turn the lights off when the TV turns off</span><Toggle on={s.follow_power !== false} label="Lights follow the TV’s power" onChange={(v) => sync({ follow_power: v })} /></div>
              </>
            )}
          </section>
          {devs.length > 1 && (
            <section className="more-block group lt-sync">
              <div className="lt-head">
                <span className="row-icon"><Ic.Sun size={20} /></span>
                <span className="lt-name static"><b>All lights</b><small>{devs.length} lights</small></span>
                <Toggle on={anyOn} label="All lights power" onChange={(v) => set('all', { on: v })} />
              </div>
            </section>
          )}
          {devs.map((d) => <LightTile key={d.id} dev={d} onSet={set} onRename={rename} />)}
          {!devs.length && <p className="more-note">No lights yet. Make sure LAN Control is on in the Govee Home app, then find them.</p>}
          <section className="more-block group list">
            <button className="list-row" onClick={scan} disabled={busy}><span className="row-icon"><Ic.Pulse size={20} /></span><span className="row-text"><b>{busy ? 'Looking…' : 'Find lights'}</b><small>Looks on your Wi-Fi for Govee lights</small></span></button>
          </section>
        </>
      )}
      {!data && !err && <p className="more-note" role="status">Looking…</p>}
    </Sheet>
  );
}

export function LightsRow({ onOpen }) {
  return (
    <section className="more-block group list">
      <button className="list-row" onClick={() => { tick(); onOpen(); }}><span className="row-icon"><Ic.Sun size={20} /></span><span className="row-text"><b>Lights</b><small>Govee lights and wallpaper sync</small></span><Ic.Chevron className="row-chev" /></button>
    </section>
  );
}
