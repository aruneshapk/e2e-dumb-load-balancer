import React, { useRef, useEffect, useCallback, useState } from 'react';
import { SERVERS } from '../hooks/useLoadBalancer';

export default function BalancerCanvas({ balls, roundRobinCount, activeServer, onClientClick }) {
  const canvasRef   = useRef(null);
  const stateRef    = useRef({ balls, roundRobinCount, activeServer });
  const clientRectRef = useRef(null); // { x, y, w, h } in CSS pixels
  const [hovered, setHovered] = useState(false);
  const [clicked, setClicked] = useState(false);

  useEffect(() => {
    stateRef.current = { balls, roundRobinCount, activeServer };
  }, [balls, roundRobinCount, activeServer]);

  // ── Layout helper (mirrors draw()) ──────────────────────────────────────
  function getLayout(W, H) {
    const cx        = W / 2;
    const clientPos = { x: cx, y: H * 0.10 };
    return { clientPos, cx, H };
  }

  // ── Hit-test: is (mx, my) inside the CLIENT box? ────────────────────────
  const isOverClient = useCallback((mx, my) => {
    const r = clientRectRef.current;
    if (!r) return false;
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
  }, []);

  // ── Mouse events ────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function onMove(e) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const over = isOverClient(mx, my);
      setHovered(over);
      canvas.style.cursor = over ? 'pointer' : 'default';
    }

    function onClick(e) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (isOverClient(mx, my)) {
        setClicked(true);
        setTimeout(() => setClicked(false), 150);
        onClientClick?.();
      }
    }

    function onLeave() {
      setHovered(false);
      canvas.style.cursor = 'default';
    }

    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('mouseleave', onLeave);
    return () => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('mouseleave', onLeave);
    };
  }, [isOverClient, onClientClick]);

  // ── Draw ─────────────────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W   = canvas.width  / dpr;
    const H   = canvas.height / dpr;

    const { balls, roundRobinCount, activeServer } = stateRef.current;

    const cx        = W / 2;
    const clientPos = { x: cx, y: H * 0.10 };
    const lbPos     = { x: cx, y: H * 0.44 };
    const serverGap = Math.min(W * 0.30, 170);
    const srvY      = H * 0.82;
    const srvPos    = [
      { x: cx - serverGap, y: srvY },
      { x: cx,             y: srvY },
      { x: cx + serverGap, y: srvY },
    ];

    // Store client rect for hit-testing (CSS pixels)
    const cW = 130, cH = 44;
    clientRectRef.current = {
      x: clientPos.x - cW / 2,
      y: clientPos.y - cH / 2,
      w: cW,
      h: cH,
    };

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(dpr, dpr);

    // Grid dots
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let gx = 20; gx < W; gx += 28)
      for (let gy = 20; gy < H; gy += 28) {
        ctx.beginPath(); ctx.arc(gx, gy, 1, 0, Math.PI * 2); ctx.fill();
      }

    // Lines
    function drawLine(x1, y1, x2, y2, color, dashed) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.strokeStyle = color; ctx.lineWidth = 1;
      ctx.setLineDash(dashed ? [5, 6] : []); ctx.stroke(); ctx.setLineDash([]);
    }
    drawLine(clientPos.x, clientPos.y + 22, lbPos.x, lbPos.y - 30, 'rgba(255,255,255,0.08)', false);

    for (let i = 0; i < 3; i++) {
      const isActive = activeServer === i;
      ctx.beginPath();
      ctx.moveTo(lbPos.x, lbPos.y + 30);
      ctx.lineTo(srvPos[i].x, srvPos[i].y - 28);
      ctx.strokeStyle = isActive ? SERVERS[i].color : 'rgba(255,255,255,0.06)';
      ctx.lineWidth   = isActive ? 1.5 : 1;
      ctx.setLineDash(isActive ? [] : [5, 6]); ctx.stroke(); ctx.setLineDash([]);

      if (isActive) {
        ctx.shadowColor = SERVERS[i].color; ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(lbPos.x, lbPos.y + 30); ctx.lineTo(srvPos[i].x, srvPos[i].y - 28);
        ctx.strokeStyle = SERVERS[i].color + '44'; ctx.lineWidth = 6; ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    // Box helper
    function drawBox(x, y, w, h, label, sub, color, dimColor, isHighlight, pulse) {
      const rx = 8;
      ctx.beginPath();
      ctx.moveTo(x - w/2 + rx, y - h/2);
      ctx.lineTo(x + w/2 - rx, y - h/2);
      ctx.quadraticCurveTo(x + w/2, y - h/2, x + w/2, y - h/2 + rx);
      ctx.lineTo(x + w/2, y + h/2 - rx);
      ctx.quadraticCurveTo(x + w/2, y + h/2, x + w/2 - rx, y + h/2);
      ctx.lineTo(x - w/2 + rx, y + h/2);
      ctx.quadraticCurveTo(x - w/2, y + h/2, x - w/2, y + h/2 - rx);
      ctx.lineTo(x - w/2, y - h/2 + rx);
      ctx.quadraticCurveTo(x - w/2, y - h/2, x - w/2 + rx, y - h/2);
      ctx.closePath();

      ctx.fillStyle = dimColor || 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = isHighlight || pulse ? color : 'rgba(255,255,255,0.10)';
      ctx.lineWidth   = isHighlight || pulse  ? (pulse ? 2 : 1.5) : 0.5;
      if (isHighlight || pulse) { ctx.shadowColor = color; ctx.shadowBlur = pulse ? 20 : 12; }
      ctx.stroke(); ctx.shadowBlur = 0;

      ctx.fillStyle = color;
      ctx.font = `500 12px 'JetBrains Mono', monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, x, sub ? y - 7 : y);
      if (sub) {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.font = `400 10px 'JetBrains Mono', monospace`;
        ctx.fillText(sub, x, y + 9);
      }
    }

    // Determine client appearance
    const isHov = hovered || clicked;
    const clientColor  = isHov ? '#3fffa2' : '#e8eaf0';
    const clientDim    = isHov ? 'rgba(63,255,162,0.10)' : 'rgba(255,255,255,0.04)';
    const clientLabel  = isHov ? 'CLIENT  ↵ click' : 'CLIENT';

    drawBox(
      clientPos.x, clientPos.y,
      cW, cH,
      clientLabel, null,
      clientColor, clientDim,
      false, clicked,
    );

    // Load Balancer
    drawBox(lbPos.x, lbPos.y, 200, 58,
      'LOAD BALANCER', `:8000  •  count: ${roundRobinCount}`,
      '#3fffa2', 'rgba(63,255,162,0.07)', true);

    // Servers
    for (let i = 0; i < 3; i++) {
      const isAct = activeServer === i;
      drawBox(srvPos[i].x, srvPos[i].y, 140, 54,
        SERVERS[i].name, `srv[${i}]`,
        SERVERS[i].color,
        isAct ? SERVERS[i].dim : 'rgba(255,255,255,0.03)',
        isAct);
    }

    // Balls
    for (const b of balls) {
      let bx, by;
      const t    = Math.min(b.t, 1);
      const ease = t < 0.5 ? 2*t*t : -1 + (4-2*t)*t;

      if (b.phase === 0) {
        bx = clientPos.x + (lbPos.x - clientPos.x) * ease;
        by = clientPos.y + (lbPos.y - clientPos.y) * ease;
      } else {
        bx = lbPos.x    + (srvPos[b.serverIdx].x - lbPos.x) * ease;
        by = lbPos.y    + (srvPos[b.serverIdx].y - lbPos.y) * ease;
      }

      const r = 7;
      ctx.shadowColor = b.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fillStyle = b.color; ctx.fill(); ctx.shadowBlur = 0;

      ctx.beginPath(); ctx.arc(bx, by, r + 4, 0, Math.PI * 2);
      ctx.strokeStyle = b.color + '33'; ctx.lineWidth = 2; ctx.stroke();
    }

    ctx.restore();
  }, [hovered, clicked]);

  // ── RAF loop ─────────────────────────────────────────────────────────────
  useEffect(() => {
    let rafId;
    function loop() { draw(); rafId = requestAnimationFrame(loop); }
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [draw]);

  // ── Resize observer ───────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const dpr  = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width  = rect.width  * dpr;
      canvas.height = rect.height * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  );
}
