import { MutableRefObject, useCallback, useRef, useState } from 'react';
import { HostAlert, RoomPlayer, ToastItem } from '../types';
import { SoundEffectsApi } from '../hooks/useSoundEffects';
import { ConfettiPreset } from '../utils/confetti';

export function useAppFeedback(sfxRef: MutableRefObject<SoundEffectsApi>) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confettiEvent, setConfettiEvent] = useState<{ version: number; preset: ConfettiPreset }>({
    version: 0,
    preset: 'STANDARD',
  });
  const [hostAlerts, setHostAlerts] = useState<HostAlert[]>([]);
  const seenDeparturesRef = useRef<Set<string>>(new Set());

  const toast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.filter((t) => t.message !== message).slice(-1), { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const triggerConfetti = useCallback(
    (preset: ConfettiPreset = 'STANDARD', options?: { sound?: boolean }) => {
      setConfettiEvent((prev) => ({ version: prev.version + 1, preset }));
      if (options?.sound !== false) {
        sfxRef.current.playCelebration(preset);
      }
    },
    [sfxRef]
  );

  const dismissHostAlert = useCallback((id: string) => {
    setHostAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const pushHostDepartures = useCallback(
    (departed: RoomPlayer[], roomCode: string) => {
      if (!departed.length) return;
      const newAlerts: HostAlert[] = [];
      for (const p of departed) {
        const key = `${roomCode}:${p.playerUid || p.uid}:${Math.floor(Date.now() / 3000)}`;
        if (seenDeparturesRef.current.has(key)) continue;
        seenDeparturesRef.current.add(key);
        const nick = p.nickname || 'A player';
        newAlerts.push({
          id: `halert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerUid: p.playerUid || p.uid,
          nickname: nick,
          roomCode,
          message: `${nick} left room ${roomCode}`,
          createdAtMs: Date.now(),
        });
      }
      if (newAlerts.length > 0) {
        sfxRef.current.playHostAlert();
        setHostAlerts((prev) => [...newAlerts, ...prev].slice(0, 4));
        newAlerts.forEach((a) => {
          setTimeout(() => {
            setHostAlerts((prev) => prev.filter((item) => item.id !== a.id));
          }, 7000);
        });
      }
    },
    [sfxRef]
  );

  const clearSeenDepartures = useCallback(() => {
    seenDeparturesRef.current.clear();
  }, []);

  return {
    toasts,
    toast,
    confettiVersion: confettiEvent.version,
    confettiPreset: confettiEvent.preset,
    triggerConfetti,
    hostAlerts,
    setHostAlerts,
    dismissHostAlert,
    pushHostDepartures,
    clearSeenDepartures,
  };
}
