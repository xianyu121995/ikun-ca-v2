'use client';
/** Site-wide tweet voice (owner decision 2026-10-18, option 2): lives in the root layout so it keeps
 *  speaking while the owner moves between pages with client-side navigation. */
import { useEffect, useState, type ReactNode } from 'react';
import {VoiceContext} from './voice-context';
import { VoiceControls, type TrackingVoiceController, type VoiceSession } from '@ikun/ui';
import {loadTrackingSubscriptions} from '../lib/tracking-subscriptions-cache';
import {publishTrackingEvent} from '../lib/tracking-events-client';
import { useTrackingVoice } from './tracking-voice';
import {PublishedVoiceFeed} from '../lib/published-voice-feed';
import {bindVoiceOwner} from '../lib/voice-browser-owner';
import {VoiceTest} from './voice-test';
import { flapVoicePagePolicy } from '../lib/flap-voice-preference';

export {useSiteVoice} from './voice-context';

type Me = { user_id: string; role: 'superadmin' | 'user'; must_change_password: boolean };

export function VoiceDock({ children }: { children: ReactNode }) {
  const [controller,setController]=useState<ReturnType<typeof useTrackingVoice>['controller']>(null);
  const [session, setSession] = useState<VoiceSession | null>(null);
  useEffect(() => {
    let stopped = false;
    fetch('/api/v1/auth/me', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000) })
      .then(r => r.ok ? r.json() : null).then(v => {
        const me: Me | undefined = v?.data;
        if (!stopped && me && typeof me.user_id === 'string' && !me.must_change_password && (me.role === 'superadmin' || me.role === 'user'))
          setSession({ user_id: me.user_id, role: me.role, epoch: crypto.randomUUID() });
      }).catch(() => { /* signed out or offline: no voice */ });
    return () => { stopped = true; };
  }, []);
  // Keep the page under the same provider before/after auth resolves; moving it into Live remounted it.
  return <VoiceContext.Provider value={controller}>{children}{session&&<Live session={session} onController={setController}/>}</VoiceContext.Provider>;
}

function Live({ session, onController }: { session: VoiceSession; onController:(controller:ReturnType<typeof useTrackingVoice>['controller'])=>void }) {
  const voice = useTrackingVoice(session);
  useEffect(()=>{onController(voice.controller);return()=>onController(null);},[voice.controller,onController]);
  const [open, setOpen] = useState(false);
  const [subs, setSubs] = useState<{ subscription_id: string; label: string }[]>([]);
  // Per-account voice switches (moved here from the tracking page; owner decision 2026-10-19).
  useEffect(() => { if (!open) return; let stopped=false;
    loadTrackingSubscriptions(session.user_id).then(rows=>{if(!stopped)setSubs(rows.filter(row=>row.desired_state!=='removed').map(row=>({subscription_id:row.subscription_id,label:(row.name||row.x_handle)+(row.x_handle?' @'+row.x_handle:'')})));}).catch(()=>{});
    return()=>{stopped=true;};},[open,session.user_id]);
  useEffect(() => {
    if(!voice.controller)return;
    const owner=bindVoiceOwner(voice.controller);
    const feed=new PublishedVoiceFeed({connected:voice.connected,revoke:voice.revoke,
      onItem:(item,serverAt,arrivedAt)=>{owner.claim(session.user_id,item.activity_id,serverAt,()=>voice.consumePublished(item,arrivedAt));}});
    const events = new EventSource('/api/v1/tracking/events');
    const opened = (event:Event) => {void feed.refresh();publishTrackingEvent(event);};
    const disconnected = (event:Event) => {void voice.verifyIdentity();void feed.refresh();publishTrackingEvent(event);};
    const changed = (event:Event) => {void feed.refresh();publishTrackingEvent(event);};
    events.addEventListener('open',opened);events.addEventListener('error',disconnected);
    for(const type of ['tracking.feed.activity.created.v1','tracking.feed.activity.updated.v1','tracking.subscription.updated','command.updated'])events.addEventListener(type,changed);
    void feed.refresh();const timer=setInterval(()=>void feed.refresh(),15000);
    return()=>{clearInterval(timer);feed.stop();owner.dispose();voice.connected(false);events.close();};
  }, [session.user_id,voice.controller,voice.connected,voice.consumePublished,voice.revoke,voice.verifyIdentity]);
  const controller = voice.controller;
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!controller) return;
    const update = () => { const s = controller.getSnapshot(); setStatus(!s.enabled ? 'off' : s.armed ? 'on' : 'locked'); };
    update(); return controller.subscribe(update);
  }, [controller]);
  // Owner 2026-10-19: voice is ON by default and only off when the user turns it off. Browsers only allow audio
  // after a real click, so the first click anywhere on the site arms it — unless this account turned voice off
  // (tracked with an explicit opt-out flag, set when 语音 goes on→off and cleared when it goes back on).
  // Night quiet hours (22–08) are switched off once per account (owner: 常开); they can be re-enabled in the panel.
  useEffect(() => {
    if (!controller) return;
    const uid = encodeURIComponent(session.user_id), optKey = 'ikun.voice.optout.' + uid, quietKey = 'ikun.voice.quietoff.' + uid;
    const get = (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } };
    const set = (k: string, v: string | null) => { try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch { /* per-browser convenience only */ } };
    const first = controller.getSnapshot();
    if (!get(quietKey)) { if (first.quiet_hours.enabled) controller.setQuietHours({ ...first.quiet_hours, enabled: false }); set(quietKey, '1'); }
    let wasEnabled = controller.getSnapshot().enabled;
    const unsubscribe = controller.subscribe(() => {
      const snapshot = controller.getSnapshot();
      // Page teardown clears the session; it is not a user's mute decision.
      if (snapshot.status === 'signed-out') return;
      // A flap-page session default must not set or clear the shared opt-out flag.
      if (flapVoicePagePolicy().sessionOnlyDefaultOn) { wasEnabled = snapshot.enabled; return; }
      const now = snapshot.enabled;
      if (wasEnabled && !now) set(optKey, '1'); else if (!wasEnabled && now) set(optKey, null);
      wasEnabled = now;
    });
    const arm = (event: Event) => {
      if ((event.target as Element | null)?.closest?.('.ikun-voice-dock')) return;
      const s = controller.getSnapshot();
      if (s.armed) return;
      const pageDefault = flapVoicePagePolicy().sessionOnlyDefaultOn;
      if (get(optKey) && !pageDefault) return;
      if (pageDefault) controller.enableFromGestureInSession(event);
      else controller.enableFromGesture(event);
    };
    document.addEventListener('click', arm, true);
    return () => { document.removeEventListener('click', arm, true); unsubscribe(); };
  }, [controller, session.user_id]);
  return <>
    {controller && <div className="ikun-voice-dock" data-state={status}>
      {open && <div className="ikun-voice-panel"><VoiceTest controller={controller}/><VoiceControls controller={controller} subscriptions={subs} /></div>}
      <button type="button" className="ikun-voice-fab" aria-expanded={open} title="实时推文语音"
        onClick={event => { if (status === 'locked') { if (flapVoicePagePolicy().sessionOnlyDefaultOn) controller.enableFromGestureInSession(event.nativeEvent); else controller.enableFromGesture(event.nativeEvent); } else setOpen(o => !o); }}>
        {status === 'on' ? '🔊' : status === 'locked' ? '🔈' : '🔇'}<span className="ikun-voice-label">{status === 'on' ? ' 语音开' : status === 'locked' ? ' 点我恢复语音' : ' 语音关'}</span>
      </button>
    </div>}
  </>;
}
