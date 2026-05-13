import { useState, useRef, useCallback, useEffect } from 'react';

export const SERVERS = [
  { id: 0, name: 'duckduckgo.com', addr: 'https://duckduckgo.com', color: '#3fffa2', dim: 'rgba(63,255,162,0.12)'  },
  { id: 1, name: 'bing.com',       addr: 'https://bing.com',       color: '#a78bfa', dim: 'rgba(167,139,250,0.12)' },
  { id: 2, name: 'google.com',     addr: 'https://google.com',     color: '#fb923c', dim: 'rgba(251,146,60,0.12)'  },
];

const BASE_URL    = process.env.REACT_APP_GO_BASE_URL || 'http://localhost:8000';
const ANIM_SPEED  = 1;
const POLL_MS     = 400;

// One UUID per page load — reload = new session = counter starts at 0
const SESSION_ID  = crypto.randomUUID();

export function useLoadBalancer() {
  const [counts, setCounts]             = useState([0, 0, 0]);
  const [total, setTotal]               = useState(0);
  const [roundRobinCount, setRRCount]   = useState(0);
  const [connected, setConnected]       = useState(false);
  const [balls, setBalls]               = useState([]);
  const [activeServer, setActiveServer] = useState(-1);
  const [log, setLog]                   = useState([]);

  const ballIdRef   = useRef(0);
  const ballsRef    = useRef([]);
  const rafRef      = useRef(null);
  const lastTimeRef = useRef(null);

  // ── Spawn a ball and push a log entry ───────────────────────────────────
  const spawnBall = useCallback((serverIdx, sessionTotal) => {
    const ball = {
      id: ballIdRef.current++,
      phase: 0, t: 0,
      serverIdx,
      color: SERVERS[serverIdx].color,
    };
    ballsRef.current = [...ballsRef.current, ball];
    setBalls([...ballsRef.current]);

    setLog(prev => [{
      id:    ball.id,
      name:  SERVERS[serverIdx].name,
      color: SERVERS[serverIdx].color,
      num:   sessionTotal,
    }, ...prev].slice(0, 6));
  }, []);

  // ── Poll /stats scoped to this session ──────────────────────────────────
  // Only used to keep the connection-status dot honest.
  // Counts come directly from /forward responses so there's no lag.
  useEffect(() => {
    let timer;
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(
          `${BASE_URL}/stats?session=${SESSION_ID}`,
          { signal: AbortSignal.timeout(1000) }
        );
        if (!res.ok) throw new Error('non-200');
        if (!cancelled) setConnected(true);
      } catch {
        if (!cancelled) setConnected(false);
      } finally {
        if (!cancelled) timer = setTimeout(poll, POLL_MS);
      }
    }

    poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  // ── sendRequest: fires on CLIENT click ──────────────────────────────────
  const sendRequest = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_URL}/forward`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ sessionId: SESSION_ID }),
        signal:  AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error('non-200');
      const data = await res.json();

      const serverIdx    = data.serverIdx    ?? 0;
      const sessionTotal = data.roundRobinCount ?? 0;
      const hits         = data.serverHits   ?? [0, 0, 0];

      // Server returns the full per-session hit array — use it directly
      setCounts([hits[0], hits[1], hits[2]]);
      setTotal(sessionTotal);
      setRRCount(sessionTotal);

      spawnBall(serverIdx, sessionTotal);
    } catch (err) {
      console.warn('sendRequest failed:', err);
    }
  }, [spawnBall]);

  // ── Animation loop (fixed 1x speed) ─────────────────────────────────────
  useEffect(() => {
    function tick(ts) {
      if (!lastTimeRef.current) lastTimeRef.current = ts;
      const dt   = Math.min(ts - lastTimeRef.current, 50);
      lastTimeRef.current = ts;

      const step    = (ANIM_SPEED * 0.003) * dt;
      let changed   = false;
      let newActive = -1;

      ballsRef.current = ballsRef.current.map(b => {
        const nb = { ...b, t: b.t + step };
        if (nb.phase === 0 && nb.t >= 1) {
          nb.phase = 1; nb.t = 0;
          newActive = nb.serverIdx;
          changed = true;
        } else if (nb.phase === 1 && nb.t >= 1) {
          changed = true;
          return null;
        } else {
          changed = true;
        }
        return nb;
      }).filter(Boolean);

      if (changed) {
        setBalls([...ballsRef.current]);
        if (newActive !== -1) setActiveServer(newActive);
      }

      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, []);

  return {
    counts, total, roundRobinCount,
    balls, log, activeServer,
    connected, sendRequest,
  };
}
