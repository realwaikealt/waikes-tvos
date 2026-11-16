import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api, subscribeNow, setTvId } from './api.js';
import { tick } from './haptics.js';
import * as Ic from './icons.jsx';
import { TopBar, NowPlaying, Pad, Controls, AskButton } from './Remote.jsx';
import { TvPicker, HealthSheet } from './TvSheets.jsx';
import { Watch } from './Watch.jsx';
import { AskSheet, MoreSheet, ArrangeSheet, PeopleSheet, Onboarding } from './Sheets.jsx';
import { usePullDown, usePageDrag } from './gestures.js';
import { ConnectionHelp } from './ConnectionHelp.jsx';

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

const SERVICES = {
  'apple-tv': 'Apple TV+', 'abc-iview': 'ABC iview', 'sbs-on-demand': 'SBS On Demand', 'disney-plus': 'Disney+',
  'prime-video': 'Prime Video', 'paramount-plus': 'Paramount+', 'foxtel-go': 'Foxtel Go', 'kayo': 'Kayo', 'binge': 'Binge', 'stan': 'Stan',
};

// The screen size, kept current through every way a phone can change it. Opening or closing the
// iPhone Duo often happens with the app in the background, and iOS does not always send a resize,
// so it is also re-read on matchMedia changes, the visual viewport, a ResizeObserver on the page,
// and whenever the app comes back to the front.
function useSize() {
  const get = () => ({ w: document.documentElement.clientWidth || window.innerWidth, h: window.innerHeight });
  const [s, set] = useState(get);
  useEffect(() => {
    let raf = 0;
    const f = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { const n = get(); set((o) => (o.w === n.w && o.h === n.h ? o : n)); window.__tvMeasure?.(); });
    };
    const later = () => { f(); setTimeout(f, 300); };
    const mq = window.matchMedia?.('(min-width: 760px) and (min-height: 480px)');
    const vv = window.visualViewport;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(f) : null;
    ro?.observe(document.documentElement);
    window.addEventListener('resize', f);
    window.addEventListener('orientationchange', later);
    window.addEventListener('pageshow', later);
    window.addEventListener('tv:resume', later);
    document.addEventListener('visibilitychange', later);
    vv?.addEventListener('resize', f);
    mq?.addEventListener?.('change', f);
    return () => {
      cancelAnimationFrame(raf); ro?.disconnect();
      window.removeEventListener('resize', f);
      window.removeEventListener('orientationchange', later);
      window.removeEventListener('pageshow', later);
      window.removeEventListener('tv:resume', later);
      document.removeEventListener('visibilitychange', later);
      vv?.removeEventListener('resize', f);
      mq?.removeEventListener?.('change', f);
    };
  }, []);
  return s;
}

// The ground is the artwork of what is on the TV, blurred. Two layers crossfade when it changes.
function Backdrop({ image, colour, off }) {
  const [layers, setLayers] = useState([{ key: 0, image, colour }]);
  useEffect(() => {
    let cancelled = false;
    const next = { key: Date.now(), image, colour };
    const swap = () => { if (!cancelled) setLayers((l) => [...l.slice(-1), next]); };
    if (image) { const im = new Image(); im.onload = swap; im.onerror = () => { next.image = null; swap(); }; im.src = image; } else swap();
    return () => { cancelled = true; };
  }, [image, colour]);
  return (
    <div className={`backdrop ${off ? 'off' : ''}`} aria-hidden="true">
      {layers.map((l, i) => (
        <div key={l.key} className={`bd-layer ${i === layers.length - 1 ? 'top' : ''}`}
          style={l.image ? { backgroundImage: `url("${l.image}")` } : { background: `radial-gradient(120% 70% at 50% 18%, color-mix(in srgb, ${l.colour || '#2a2a30'} 55%, #000), #050506 75%)` }} />
      ))}
      <div className="bd-shade" />
    </div>
  );
}

// The on-screen keyboard's height, from the visual viewport. iOS keeps the page the same size and
// slides the keyboard over it, so bottom sheets are lifted by --kb. Android with
// interactive-widget=resizes-content shrinks the page instead, and --kb stays 0.
function useKeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const root = document.documentElement;
    // Android shrinks the page instead: a typing field in focus and a page much shorter than it
    // was at this width means the keyboard is up too.
    let tallest = { w: window.innerWidth, h: window.innerHeight };
    const f = () => {
      if (window.innerWidth !== tallest.w) tallest = { w: window.innerWidth, h: window.innerHeight };
      tallest.h = Math.max(tallest.h, window.innerHeight);
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const typing = document.activeElement?.tagName === 'INPUT';
      const shrunk = typing && window.innerHeight < tallest.h - 120;
      const open = kb > 80 || shrunk;
      root.style.setProperty('--kb', `${kb > 80 ? kb : 0}px`);
      root.classList.toggle('kb-open', open);
      // iOS sometimes scrolls the whole page up to show the field; the sheet is already lifted.
      if (open && window.scrollY) window.scrollTo(0, 0);
    };
    const later = () => setTimeout(f, 50);
    vv.addEventListener('resize', f); vv.addEventListener('scroll', f); window.addEventListener('resize', f);
    document.addEventListener('focusin', later); document.addEventListener('focusout', later); f();
    return () => {
      vv.removeEventListener('resize', f); vv.removeEventListener('scroll', f); window.removeEventListener('resize', f);
      document.removeEventListener('focusin', later); document.removeEventListener('focusout', later);
    };
  }, []);
}

export default function App() {
  useKeyboardInset();
  const [people, setPeople] = useState([{ id: 'person1', name: 'Person 1' }, { id: 'person2', name: 'Person 2' }]);
  // ask.enabled false in config.json hides Ask; people can be any number (none: everything shows as Both)
  const [askOn, setAskOn] = useState(true);
  // Nobody set up shows everything; one person means there is nobody to choose between.
  useEffect(() => {
    if (who) return;
    if (people.length === 0) setWho('both');
    else if (people.length === 1) { setWho(people[0].id); api.setWho(people[0].id).catch(() => {}); }
  }, [people]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.config().then((c) => { if (Array.isArray(c.people)) setPeople(c.people); if (c.ask && c.ask.enabled === false) setAskOn(false); }).catch(() => {}); }, []);
  const [who, setWhoState] = useState(() => store.get('tv.who'));
  // Which TV this phone drives, remembered per phone. null is the bridge's default (living room).
  const [tvId, setTvIdState] = useState(() => { const id = store.get('tv.tv'); setTvId(id); return id; });
  const [tvs, setTvs] = useState([]);
  const [tv, setTv] = useState(null);
  const [reach, setReach] = useState(null);
  const [apps, setApps] = useState(null);
  const [recs, setRecs] = useState(null);
  const [cont, setCont] = useState(null);
  const [screens, setScreens] = useState([]);
  const [tab, setTab] = useState('remote');
  const [sheet, setSheet] = useState(null);
  // A sheet adds a history step, so the Android back button (or gesture) closes it instead of the app.
  useEffect(() => {
    const st = window.history.state;
    if (sheet && !st?.tvSheet) window.history.pushState({ ...(st || {}), tvSheet: true }, '');
    else if (!sheet && st?.tvSheet) window.history.back();
  }, [sheet]);
  useEffect(() => {
    const onPop = () => { if (!window.history.state?.tvSheet) setSheet(null); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [toast, setToast] = useState(null);
  const [sleepError, setSleepError] = useState(null);
  const [, setNowTick] = useState(0);
  const askInput = useRef(null);
  const { w, h } = useSize();
  const wide = w >= 760 && h >= 480;
  const standalone = typeof navigator !== 'undefined' && (navigator.standalone || window.matchMedia('(display-mode: standalone)').matches);

  const say = useCallback((text, kind = 'info') => {
    setToast({ text, kind, id: Date.now() });
  }, []);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), toast.text.length > 40 ? 4500 : 2600); return () => clearTimeout(t); }, [toast]);

  // The TV this render drives. A reply that comes back after the phone switched TV is about the other TV:
  // `sameTv(id)` drops it instead of showing the last TV's apps, shows or state.
  const tvNow = useRef(tvId);
  tvNow.current = tvId;
  const sameTv = (id) => tvNow.current === id;
  useEffect(() => { setTv(null); return subscribeNow(setTv, setReach); }, [tvId]);
  useEffect(() => { api.tvs().then((d) => setTvs(d.tvs || [])).catch(() => {}); }, [reach, tvId]);
  const loadApps = useCallback((keepOnError) => {
    const id = tvId;
    api.apps().then((d) => { if (sameTv(id)) setApps(d.apps); }).catch(() => { if (sameTv(id) && !keepOnError) setApps((a) => a || false); });
  }, [tvId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setApps(null); setScreens([]); }, [tvId]);
  useEffect(() => {
    const id = tvId;
    loadApps();
    api.screens().then((d) => { if (sameTv(id)) setScreens(d.screens || []); }).catch(() => {});
  }, [reach, loadApps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab === 'watch' && apps === false) loadApps(true); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const whoNow = useRef(who);
  whoNow.current = who;
  const loadRecs = useCallback(() => {
    if (!who) return;
    const w = who; const id = tvId;
    const mine = () => whoNow.current === w && sameTv(id);
    api.recs(w).then((d) => { if (mine()) setRecs(d); }).catch(() => { if (mine()) setRecs((r) => r || false); });
    api.continueList(w).then((d) => { if (mine()) setCont(d.items); }).catch(() => { if (mine()) setCont(undefined); });
  }, [who, tvId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setRecs(null); setCont(null); loadRecs(); const t = setInterval(loadRecs, 10 * 60000); return () => clearInterval(t); }, [loadRecs]);
  useEffect(() => { if (reach && recs === false) loadRecs(); }, [reach]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back from the lock screen: fetch the lists again, they may be hours old.
  useEffect(() => {
    const f = () => { loadRecs(); loadApps(true); };
    window.addEventListener('tv:resume', f);
    return () => window.removeEventListener('tv:resume', f);
  }, [loadRecs, loadApps]);
  useEffect(() => { const t = setInterval(() => setNowTick((n) => n + 1), 30000); return () => clearInterval(t); }, []);

  const setWho = (v) => { store.set('tv.who', v); setWhoState(v); };
  // Who is on the couch is shared with the bridge, so the phones and the TV home agree.
  // A tap on the switch tells the bridge; a change made elsewhere (TV, other phone) is followed here.
  const pickWho = (v) => {
    setWho(v);
    api.setWho(v).catch(() => { say('Couldn’t tell the TV who’s watching', 'err'); if (couchRef.current) setWho(couchRef.current); });
  };
  const couch = tv?.who;
  const couchRef = useRef(couch);
  couchRef.current = couch;
  useEffect(() => { if (couch && who && couch !== who) setWho(couch); }, [couch]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback(async (p, okText) => {
    try { const r = await p; if (okText) say(typeof okText === 'function' ? okText(r) : okText); return r; } catch (e) {
      if (e.status === 0) setReach(false);
      say(e.message, 'err'); return null;
    }
  }, [say]);

  const appById = useMemo(() => Object.fromEntries((apps || []).map((a) => [a.id, a])), [apps]);
  const serviceName = (id) => appById[id]?.name || SERVICES[id] || id;

  const off = Boolean(tv) && (tv.power === 'off' || !tv.tv_connected);
  const thisTv = tvs.find((t) => t.id === (tvId || 'living-room'));
  const offState = reach === false ? 'unreachable' : thisTv && thisTv.paired === false ? 'unpaired'
    : !tv ? null : tv.waking ? 'waking' : off ? 'off' : null;
  const chooseTv = (id) => {
    const next = !id || id === 'living-room' ? null : id;
    store.set('tv.tv', next || ''); setTvId(next); setTvIdState(next); setWakeError(null);
  };
  const [wakeError, setWakeError] = useState(null);
  useEffect(() => { if (tv?.power === 'on') setWakeError(null); }, [tv?.power]);
  const onKey = (key, hold) => run(api.key(key, hold));
  const onVolume = (a) => run(api.volume(a));
  // A fully off TV leaves the Wi-Fi; the bridge tries Wake-on-LAN for up to 25 s, then gives up.
  const onWake = async () => {
    const id = tvId;
    setWakeError(null);
    try { await api.power('on'); } catch (e) {
      if (!sameTv(id)) return;
      if (e.status === 0) setReach(false);
      setWakeError(e.status === 503 ? 'It didn’t wake. Turn it on with the TV’s own remote.' : e.message);
    }
  };
  const onRetry = () => { const id = tvId; return api.now()
    .then((d) => { if (!sameTv(id)) return; setTv(d); setReach(true); loadRecs(); loadApps(true); })
    .catch(() => say('Still can’t reach the TV', 'err')); };
  const onPower = () => (tv?.power === 'on' ? run(api.power('off')) : onWake());
  const onPlay = async (show) => {
    if (show.playable === false) { say(`${show.title} is on ${serviceName(show.service)}, which this TV doesn’t have.`); return; }
    say(`Starting ${show.title}…`);
    const r = await run(show.id
      ? api.openContinue(show.id, who)
      : api.play({ title: show.title, season: show.season, episode: show.episode, service: show.service }, who));
    if (r) { say(r.method === 'deeplink' ? `${r.title} is on` : r.note || `Opened ${r.app?.name}`); loadRecs(); if (!wide) goTo('remote'); }
  };
  const onLaunch = (a) => run(api.launch(a.id), `Opening ${a.name}`).then((r) => { if (r && !wide) goTo('remote'); });
  const onScreen = (s) => (s.ready ? run(api.openScreen(s.id), (r) => r.note || `Opening ${s.name}`) : say(s.note || 'Not set up yet'));
  const onAsk = (text) => api.ask(text, who).then((r) => { loadRecs(); return r; });
  const onSleep = async (m) => {
    const id = tvId;
    try { await api.setSleep(m); if (!sameTv(id)) return; setSleepError(null); setTv((t) => t && ({ ...t, sleep: { ends: m ? new Date(Date.now() + m * 60000).toISOString() : null } })); say(m ? `Sleep timer: ${m} minutes` : 'Sleep timer off'); } catch (e) {
      setSleepError(e.status === 404 ? 'The sleep timer needs the next bridge update.' : e.message);
    }
  };
  // Picture mode: only for TVs that have a "picture" entry in config.json.
  const [pictureInfo, setPictureInfo] = useState(null);
  useEffect(() => {
    setPictureInfo(null);
    if (sheet !== 'more' || !thisTv?.picture) return undefined;
    let dead = false;
    api.getPicture().then((i) => { if (!dead) setPictureInfo(i); }).catch(() => {});
    return () => { dead = true; };
  }, [sheet, tvId, Boolean(thisTv?.picture)]); // eslint-disable-line react-hooks/exhaustive-deps
  const onTvPage = async (what) => { try { await api.tvPage(what); say(what === 'game' ? 'Opening the TV game bar' : what === 'bluetooth' ? 'Opening Bluetooth on the TV' : 'Opening the TV picture settings'); } catch (e) { say(e.message, 'err'); } };
  const onPicture = async (mode) => {
    const id = tvId;
    try { const r = await api.picture(mode); if (!sameTv(id)) return; setPictureInfo((i) => ({ ...(i || {}), ...r })); setTv((t) => t && { ...t, picture: r.mode }); say(`Picture: ${pictureInfo?.modes?.find((m) => m.id === r.mode)?.name || r.mode}`); } catch (e) { say(e.message, 'err'); }
  };
  // iOS only raises the keyboard if focus happens inside the tap itself, and a closed sheet is inert
  // (cannot take focus), so open it synchronously, then focus, all within the same tap.
  const openAsk = () => { tick(); flushSync(() => setSheet('ask')); askInput.current?.focus({ preventScroll: true }); };

  const sleepEnds = tv?.sleep?.ends;
  // One tap on the Sleep tile steps through 30, 60, 90 minutes, then off.
  const cycleSleep = () => {
    const left = sleepEnds ? Math.max(0, Math.round((new Date(sleepEnds) - Date.now()) / 60000)) : 0;
    onSleep(!left ? 30 : [60, 90].find((m) => m > left + 1) || 0);
  };
  const sleepLeft = sleepEnds ? `${Math.max(0, Math.round((new Date(sleepEnds) - Date.now()) / 60000))}m` : null;
  const p = tv?.playing;
  // Keep wearing the last show while an app or menu without artwork is up, so the remote never goes flat grey.
  const lastArt = useRef(null);
  const fresh = p?.backdrop || p?.poster || null;
  if (fresh) lastArt.current = fresh;
  const artTv = useRef(tvId);
  if (artTv.current !== tvId) { artTv.current = tvId; lastArt.current = null; }
  const appColour = appById[tv?.app?.id]?.colour;
  const dark = off || Boolean(offState);
  const artwork = dark ? null : (fresh || (appColour ? null : lastArt.current));
  const tint = dark ? '#101012' : (appColour || null);

  // Swipe down from the top (top bar, now playing, the Watch title) pulls the TV menu down with the finger.
  const moreSheet = useRef(null);
  const pull = usePullDown(moreSheet, () => { tick(); setSheet('more'); });

  // Remote and Watch are two pages side by side; the phone's own scrolling moves between them.
  const pager = useRef(null);
  const tabsRef = useRef(null);
  // After the Duo closes (two panes back to one), or the width changes, put the pages back on the
  // tab that is showing, so the visible page and the active tab always agree.
  useEffect(() => {
    const el = pager.current; if (wide || !el) return;
    el.scrollLeft = tab === 'watch' ? el.clientWidth : 0;
    tabsRef.current?.style.setProperty('--p', tab === 'watch' ? '1' : '0');
  }, [wide, w]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = (t) => {
    tick(); const el = pager.current;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (el) el.scrollTo({ left: t === 'watch' ? el.clientWidth : 0, behavior: still ? 'auto' : 'smooth' });
    setTab(t);
  };
  const onPage = (e) => {
    const el = e.currentTarget; const p = el.scrollLeft / Math.max(1, el.clientWidth);
    tabsRef.current?.style.setProperty('--p', Math.min(1, Math.max(0, p)).toFixed(3));
    const t = p > 0.5 ? 'watch' : 'remote';
    if (t !== tab) setTab(t);
  };
  // The pill can be dragged like the iPhone home bar, and the whole dock (Ask and the tabs) takes a
  // sideways swipe like the pages above it, so paging works from the top of the screen to the bottom.
  const pill = usePageDrag(pager, (t) => goTo(t), 'thumb', askOn ? 4 : 3);
  const dockDrag = usePageDrag(pager, (t) => goTo(t), 'content');
  const tabs = (
    <nav ref={tabsRef} className="tabs tabbar glass" aria-label="Sections" style={{ '--n': askOn ? 4 : 3 }} {...pill}>
      <span className="tabs-thumb" aria-hidden="true" />
      <button className={tab === 'remote' ? 'on' : ''} aria-current={tab === 'remote'} onClick={() => goTo('remote')}><Ic.Remote size={22} /><span>Remote</span></button>
      <button className={tab === 'watch' ? 'on' : ''} aria-current={tab === 'watch'} onClick={() => goTo('watch')}><Ic.Grid size={22} /><span>Watch</span></button>
      {askOn && <button className="act" onClick={openAsk}><Ic.Mic size={22} /><span>Ask</span></button>}
      <button className="act" onClick={() => { tick(); setSheet('more'); }}><Ic.Screen size={22} /><span>TV</span></button>
    </nav>
  );

  const remote = (
    <div className="remote-col">
      <div className="pull-zone" {...pull}>
      <TopBar people={people} tvName={thisTv?.name} who={who} setWho={pickWho} tv={tv} appInfo={appById[tv?.app?.id]} reach={reach} sleepLeft={sleepLeft} onPower={onPower}
        manyTvs={tvs.length > 1} onTitle={() => setSheet('tvs')} />
      <NowPlaying tv={tv} appInfo={appById[tv?.app?.id]} onKey={onKey} roomy={h >= 760} />
      </div>
      <Pad onKey={onKey} offState={offState} wakeError={wakeError} onWake={onWake} onRetry={onRetry}
        tvName={thisTv?.name} onLivingRoom={() => { tick(); chooseTv(null); }} />
      <Controls tv={tv} onKey={onKey} onVolume={onVolume} />
      {wide && askOn && <AskButton onAsk={openAsk} quiet={Boolean(offState)} />}
    </div>
  );
  const watch = <Watch pull={pull} tvId={tvId} people={people} who={who || people[0]?.id || 'both'} recs={recs} cont={cont === undefined ? (recs === false ? false : recs?.continue) : cont} apps={apps} screens={screens} serviceName={serviceName} onPlay={onPlay} onLaunch={onLaunch} onScreen={onScreen} wide={wide} />;

  return (
    <div className={`app ${wide ? 'is-wide' : ''} ${offState ? 'is-off' : ''}`}>
      <Backdrop image={artwork} colour={tint} off={dark} />
      {reach === false && !wide && tab === 'watch' && (
        <div className="banner glass" role="status"><Ic.Wifi size={18} /><span><b>Can’t reach the TV.</b> Is your phone on the home Wi-Fi?</span>
          <button onClick={() => { tick(); onRetry(); }}>Try again</button></div>
      )}
      {reach === false && !wide && tab === 'watch' && <div className="banner-help"><ConnectionHelp /></div>}
      {wide ? (
        <main className="split">{remote}<div className="watch-col">{watch}</div></main>
      ) : (
        <main className="single">
          <div ref={pager} className="pager" onScroll={onPage}>
            <section className="page" aria-label="Remote" inert={tab !== 'remote'}>{remote}</section>
            <section className="page watch-page" aria-label="Watch" inert={tab !== 'watch'}>{watch}</section>
          </div>
          <div className="dock" {...dockDrag}>
            {tabs}
          </div>
        </main>
      )}
      {toast && <div key={toast.id} className={`toast glass ${toast.kind}`} role="status">{toast.text}</div>}
      <AskSheet ref={askInput} open={sheet === 'ask'} onClose={() => setSheet(null)} tvId={tvId} recs={recs} onAsk={onAsk} />
      <MoreSheet ref={moreSheet} open={sheet === 'more'} tvs={tvs} tvId={tvId || 'living-room'} onTv={(id) => { tick(); chooseTv(id); }}
        picture={tv?.picture} pictureInfo={pictureInfo} onPicture={onPicture} onTvPage={onTvPage} onClose={() => setSheet(null)} sleepEnds={sleepEnds} sleepError={sleepError} onSleep={onSleep}
        onKey={onKey} onText={(t, extra) => run(api.text(t, extra), 'Sent to the TV')} onArrange={() => setSheet('arrange')} onPeople={() => setSheet('people')} onHealth={() => setSheet('health')} />
      <TvPicker open={sheet === 'tvs'} onClose={() => setSheet(null)} tvs={tvs} tvId={tvId || 'living-room'} onTv={(id) => { tick(); chooseTv(id); }} onHealth={() => setSheet('health')} />
      <HealthSheet open={sheet === 'health'} onClose={() => setSheet(null)} />
      <ArrangeSheet open={sheet === 'arrange'} onClose={() => setSheet(null)} tvName={thisTv?.name} />
      <PeopleSheet open={sheet === 'people'} onClose={() => setSheet(null)} onSaved={(list) => { setPeople(list); if (who && who !== 'both' && !list.some((p) => p.id === who)) setWho(list[0]?.id || 'both'); }} />
      {!who && people.length > 0 && <Onboarding people={people} standalone={standalone} onPick={pickWho} />}
    </div>
  );
}
