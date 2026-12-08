'use client';
/** Site-wide tweet voice (owner decision 2026-10-18, option 2): lives in the root layout so it keeps
 *  speaking while the owner moves between pages with client-side navigation. */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import {VoiceContext} from './voice-context';
import { VoiceControls, voicePlaybackErrorText, type VoiceSession, type VoiceSnapshot } from '@ikun/ui';
import {loadTrackingSubscriptions} from '../lib/tracking-subscriptions-cache';
import {publishTrackingEvent} from '../lib/tracking-events-client';
import { useTrackingVoice } from './tracking-voice';
import {PublishedVoiceFeed} from '../lib/published-voice-feed';
import {bindVoiceOwner} from '../lib/voice-browser-owner';
import {VoiceTest} from './voice-test';
import {
  browserVoiceStorage, flapVoicePreferenceKey, globalVoiceOptOutKey, globalVoicePreferenceKey,
  hasGlobalVoiceOptOut, readFlapVoiceChoice, readGlobalVoiceEnabled, shouldDefaultFlapVoiceOn, writeFlapVoiceChoice,
} from '../lib/flap-voice-preference';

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
  const flap = usePathname() === '/flap-fourmeme';
  const userId = session.user_id;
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
  const [snapshot, setSnapshot] = useState<VoiceSnapshot | null>(null);
  useEffect(() => {
    if (!controller) return;
    const update = () => setSnapshot(controller.getSnapshot());
    update(); return controller.subscribe(update);
  }, [controller]);

  const optKey = globalVoiceOptOutKey(userId);
  const enable = useCallback((event: Event) => {
    if (!controller) return;
    if (flap) {
      if (controller.enableFromGestureInSession(event)) writeFlapVoiceChoice(browserVoiceStorage(), userId, 'on');
    } else if (controller.enableFromGesture(event)) {
      try { browserVoiceStorage()?.removeItem(optKey); } catch { /* Keep the in-page choice if storage is unavailable. */ }
    }
  }, [controller, flap, optKey, userId]);
  function disable() {
    if (!controller) return;
    if (flap) {
      writeFlapVoiceChoice(browserVoiceStorage(), userId, 'off');
      controller.setPageEnabled(false);
    } else {
      try { browserVoiceStorage()?.setItem(optKey, '1'); } catch { /* Keep the in-page choice if storage is unavailable. */ }
      controller.disable();
    }
  }

  useEffect(() => {
    if (!controller) return;
    const storage = browserVoiceStorage();
    const applyPageChoice = () => controller.setPageEnabled(flap ? shouldDefaultFlapVoiceOn({
      pageChoice: readFlapVoiceChoice(storage, userId),
      globalOptOut: hasGlobalVoiceOptOut(storage, userId),
      globalEnabled: readGlobalVoiceEnabled(storage, userId),
    }) : null);
    applyPageChoice();
    // Preserve the site's one-time migration away from default quiet hours.
    const quietKey = 'ikun.voice.quietoff.' + encodeURIComponent(userId);
    let quietMigrated = false;
    try { quietMigrated = storage?.getItem(quietKey) === '1'; } catch { /* In-page settings still work. */ }
    if (!quietMigrated) {
      const quiet = controller.getSnapshot().quiet_hours;
      if (quiet.enabled) controller.setQuietHours({ ...quiet, enabled: false });
      try { storage?.setItem(quietKey, '1'); } catch { /* In-page settings still work. */ }
    }
    const syncPageChoice = (event: StorageEvent) => {
      if (flap && (event.key === null || event.key === flapVoicePreferenceKey(userId) ||
          event.key === globalVoicePreferenceKey(userId) || event.key === optKey)) applyPageChoice();
    };
    const arm = (event: Event) => {
      if ((event.target as Element | null)?.closest?.('.ikun-voice-dock')) return;
      const s = controller.getSnapshot();
      if (s.armed || (flap ? !s.enabled : hasGlobalVoiceOptOut(storage, userId))) return;
      enable(event);
    };
    window.addEventListener('storage', syncPageChoice);
    document.addEventListener('click', arm, true);
    return () => {
      window.removeEventListener('storage', syncPageChoice);
      document.removeEventListener('click', arm, true);
    };
  }, [controller, enable, flap, optKey, userId]);

  const needsGesture = snapshot?.enabled && snapshot.available === 'available' && !snapshot.armed &&
    (snapshot.status === 'locked' || snapshot.playback_error === 'not-allowed');
  const status = !snapshot?.enabled ? 'off' : needsGesture ? 'locked' : snapshot.status === 'disconnected' ? 'disconnected' : 'on';
  let hint = '';
  if (snapshot?.enabled) {
    if (snapshot.status === 'disconnected') hint = '正在重连，连上后继续播报';
    else if (snapshot.status === 'no-local-voice') hint = '未找到本机语音音色';
    else if (snapshot.status === 'unsupported') hint = '此浏览器不支持语音播报';
    else if (snapshot.status === 'quiet-hours') hint = '当前处于静音时段';
    else if (snapshot.status === 'locked') hint = '浏览器需要在当前页操作一次';
    if (snapshot.playback_error) {
      const failure = '播报失败 · ' + voicePlaybackErrorText(snapshot.playback_error);
      hint = hint ? hint + '。' + failure : failure;
    }
  }
  return <>
    {controller && snapshot && <div className="ikun-voice-dock" data-state={status}>
      {open && <div className="ikun-voice-panel"><VoiceTest controller={controller}/><VoiceControls controller={controller} subscriptions={subs} onEnable={enable} onDisable={disable}/></div>}
      {!open && <p className="ikun-voice-notice" role="status" hidden={!hint}>{hint}</p>}
      <button type="button" className="ikun-voice-fab" aria-expanded={open} aria-label={snapshot.enabled ? '语音开' : '语音关'} title="实时语音"
        onClick={event => { if (needsGesture) enable(event.nativeEvent); else setOpen(o => !o); }}>
        {snapshot.enabled ? (status === 'locked' ? '🔈' : '🔊') : '🔇'}<span className="ikun-voice-label">{snapshot.enabled ? ' 语音开' : ' 语音关'}</span>
      </button>
    </div>}
  </>;
}
