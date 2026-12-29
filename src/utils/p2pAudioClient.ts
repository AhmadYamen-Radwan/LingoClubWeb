export type RtcSignalType = 'offer' | 'answer' | 'candidate';

export interface RtcSignalMessage {
  type: 'rtc:signal';
  targetUid: string;
  signalType: RtcSignalType;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface IncomingRtcSignal {
  fromUid: string;
  signalType: RtcSignalType;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface P2PAudioClient {
  startLocalMic: () => Promise<'published' | 'listen_only'>;
  syncPeers: (remoteUids: string[]) => void;
  handleSignal: (msg: IncomingRtcSignal) => Promise<void>;
  setMuted: (muted: boolean) => void;
  destroy: () => void;
}

export interface CreateP2PAudioOptions {
  selfUid: string;
  iceServers: RTCIceServer[];
  startAudioOff: boolean;
  sendSignal: (msg: RtcSignalMessage) => void;
  onRemoteTrack: (peerUid: string, stream: MediaStream) => void;
  onRemoteTrackEnded: (peerUid: string) => void;
}

export const DEFAULT_P2P_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

/**
 * Deterministic tie-breaker so exactly one side initiates each WebRTC pair,
 * preventing offer glare when two participants discover each other simultaneously.
 */
export function shouldInitiateOffer(selfUid: string, peerUid: string): boolean {
  if (!selfUid || !peerUid || selfUid === peerUid) return false;
  return selfUid < peerUid;
}

/**
 * Validates an incoming/outgoing rtc:signal relay payload before forwarding.
 */
export function isValidRtcSignalType(value: unknown): value is RtcSignalType {
  return value === 'offer' || value === 'answer' || value === 'candidate';
}

export function createP2PAudioClient(opts: CreateP2PAudioOptions): P2PAudioClient {
  let destroyed = false;
  let localStream: MediaStream | null = null;
  let localAudioTrack: MediaStreamTrack | null = null;
  let lastRemoteUids: string[] = [];

  const peers = new Map<string, RTCPeerConnection>();
  const makingOffer = new Map<string, boolean>();
  const pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  const restartedIce = new Set<string>();

  const iceServers =
    Array.isArray(opts.iceServers) && opts.iceServers.length > 0
      ? opts.iceServers
      : DEFAULT_P2P_ICE_SERVERS;

  const isPolite = (peerUid: string) => !shouldInitiateOffer(opts.selfUid, peerUid);

  const closePeer = (peerUid: string) => {
    const pc = peers.get(peerUid);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.onnegotiationneeded = null;
        pc.close();
      } catch {
        // ignore
      }
      peers.delete(peerUid);
    }
    makingOffer.delete(peerUid);
    pendingCandidates.delete(peerUid);
    restartedIce.delete(peerUid);
    opts.onRemoteTrackEnded(peerUid);
  };

  const attachLocalOrRecvTransceiver = (pc: RTCPeerConnection) => {
    const existingSenders = pc.getSenders();
    if (localAudioTrack && localStream) {
      const audioSender = existingSenders.find((s) => s.track?.kind === 'audio');
      if (audioSender) {
        if (audioSender.track !== localAudioTrack) {
          void audioSender.replaceTrack(localAudioTrack);
        }
        return;
      }
      pc.addTrack(localAudioTrack, localStream);
      return;
    }

    // Listen-Only fallback: still accept incoming audio from tutors/speakers
    const hasAudioTransceiver = pc
      .getTransceivers()
      .some((t) => t.receiver.track.kind === 'audio' || t.sender.track?.kind === 'audio');
    if (!hasAudioTransceiver) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
  };

  const sendOfferToPeer = async (peerUid: string, pc: RTCPeerConnection, iceRestart = false) => {
    if (destroyed) return;
    makingOffer.set(peerUid, true);
    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        ...(iceRestart ? { iceRestart: true } : {}),
      });
      if (destroyed || peers.get(peerUid) !== pc) return;
      if (pc.signalingState !== 'stable' && !iceRestart) return;
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        opts.sendSignal({
          type: 'rtc:signal',
          targetUid: peerUid,
          signalType: 'offer',
          sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp || '' },
        });
      }
    } catch {
      // Transient negotiation failure; handled by reconnect/restartIce
    } finally {
      makingOffer.set(peerUid, false);
    }
  };

  const getOrCreatePeer = (peerUid: string): RTCPeerConnection => {
    const existing = peers.get(peerUid);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers,
      bundlePolicy: 'max-bundle',
    });
    peers.set(peerUid, pc);

    attachLocalOrRecvTransceiver(pc);

    pc.onicecandidate = (ev) => {
      if (destroyed || !ev.candidate) return;
      opts.sendSignal({
        type: 'rtc:signal',
        targetUid: peerUid,
        signalType: 'candidate',
        candidate: ev.candidate.toJSON(),
      });
    };

    pc.ontrack = (ev) => {
      if (destroyed || ev.track.kind !== 'audio') return;
      const stream = ev.streams?.[0] || new MediaStream([ev.track]);
      opts.onRemoteTrack(peerUid, stream);
      ev.track.onended = () => {
        if (!destroyed) {
          opts.onRemoteTrackEnded(peerUid);
        }
      };
    };

    pc.onconnectionstatechange = () => {
      if (destroyed || peers.get(peerUid) !== pc) return;
      if (pc.connectionState === 'failed') {
        if (shouldInitiateOffer(opts.selfUid, peerUid) && !restartedIce.has(peerUid)) {
          restartedIce.add(peerUid);
          void sendOfferToPeer(peerUid, pc, true);
        }
      } else if (pc.connectionState === 'connected') {
        restartedIce.delete(peerUid);
      }
    };

    if (shouldInitiateOffer(opts.selfUid, peerUid)) {
      void sendOfferToPeer(peerUid, pc);
    }

    return pc;
  };

  const flushCandidates = async (peerUid: string, pc: RTCPeerConnection) => {
    const queued = pendingCandidates.get(peerUid);
    if (!queued || queued.length === 0) return;
    pendingCandidates.delete(peerUid);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // Ignore stale ICE candidates
      }
    }
  };

  const syncPeers = (remoteUids: string[]) => {
    if (destroyed) return;
    const desired = new Set(
      remoteUids.filter((uid) => uid && uid !== opts.selfUid),
    );
    lastRemoteUids = Array.from(desired);

    for (const existingUid of Array.from(peers.keys())) {
      if (!desired.has(existingUid)) {
        closePeer(existingUid);
      }
    }

    for (const peerUid of desired) {
      getOrCreatePeer(peerUid);
    }
  };

  const startLocalMic = async (): Promise<'published' | 'listen_only'> => {
    if (destroyed) return 'listen_only';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      if (destroyed) {
        stream.getTracks().forEach((t) => t.stop());
        return 'listen_only';
      }
      const track = stream.getAudioTracks()[0];
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        return 'listen_only';
      }
      track.enabled = !opts.startAudioOff;
      localStream = stream;
      localAudioTrack = track;

      // Upgrade any already-open peer connections to include our mic track
      for (const [peerUid, pc] of peers.entries()) {
        attachLocalOrRecvTransceiver(pc);
        if (shouldInitiateOffer(opts.selfUid, peerUid)) {
          void sendOfferToPeer(peerUid, pc);
        }
      }
      if (lastRemoteUids.length > 0) {
        syncPeers(lastRemoteUids);
      }
      return 'published';
    } catch {
      return 'listen_only';
    }
  };

  const handleSignal = async (msg: IncomingRtcSignal): Promise<void> => {
    if (destroyed || !msg.fromUid || msg.fromUid === opts.selfUid) return;
    const pc = getOrCreatePeer(msg.fromUid);

    try {
      if (msg.signalType === 'offer' && msg.sdp) {
        const offerCollision =
          Boolean(makingOffer.get(msg.fromUid)) || pc.signalingState !== 'stable';
        if (offerCollision && !isPolite(msg.fromUid)) {
          return;
        }
        if (offerCollision) {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await pc.setRemoteDescription(msg.sdp);
        attachLocalOrRecvTransceiver(pc);
        await flushCandidates(msg.fromUid, pc);

        const answer = await pc.createAnswer();
        if (destroyed || peers.get(msg.fromUid) !== pc) return;
        await pc.setLocalDescription(answer);
        if (pc.localDescription) {
          opts.sendSignal({
            type: 'rtc:signal',
            targetUid: msg.fromUid,
            signalType: 'answer',
            sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp || '' },
          });
        }
        return;
      }

      if (msg.signalType === 'answer' && msg.sdp) {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(msg.sdp);
          await flushCandidates(msg.fromUid, pc);
        }
        return;
      }

      if (msg.signalType === 'candidate' && msg.candidate) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          await pc.addIceCandidate(msg.candidate).catch(() => {});
        } else {
          const list = pendingCandidates.get(msg.fromUid) || [];
          if (list.length < 64) {
            list.push(msg.candidate);
            pendingCandidates.set(msg.fromUid, list);
          }
        }
      }
    } catch {
      // Ignore malformed or out-of-order signaling frames
    }
  };

  const setMuted = (muted: boolean) => {
    if (localAudioTrack) {
      localAudioTrack.enabled = !muted;
    }
  };

  const destroy = () => {
    destroyed = true;
    for (const peerUid of Array.from(peers.keys())) {
      closePeer(peerUid);
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }
    localAudioTrack = null;
  };

  return {
    startLocalMic,
    syncPeers,
    handleSignal,
    setMuted,
    destroy,
  };
}
