import { useEffect, useState } from 'react';

// Mobile-friendly diagnostic overlay. Shows WebGL info, canvas size,
// errors, and an event log directly on screen so we can debug without
// access to a console. Toggle off via ?debug=0 in the URL.

type Info = {
  webgl: string;
  webgl2: string;
  renderer: string;
  vendor: string;
  maxTex: string;
  canvasCount: number;
  canvasSize: string;
  windowSize: string;
  dpr: number;
  ua: string;
};

function gather(): Info {
  let webgl = 'no';
  let webgl2 = 'no';
  let renderer = '-';
  let vendor = '-';
  let maxTex = '-';
  try {
    const c = document.createElement('canvas');
    const gl1 = c.getContext('webgl');
    if (gl1) {
      webgl = 'yes';
      const dbg = gl1.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        renderer = String(gl1.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
        vendor = String(gl1.getParameter(dbg.UNMASKED_VENDOR_WEBGL));
      }
      maxTex = String(gl1.getParameter(gl1.MAX_TEXTURE_SIZE));
    }
    const c2 = document.createElement('canvas');
    if (c2.getContext('webgl2')) webgl2 = 'yes';
  } catch (e) {
    webgl = 'error: ' + (e as Error).message;
  }
  const canvases = document.querySelectorAll('canvas');
  const cv = canvases[0] as HTMLCanvasElement | undefined;
  return {
    webgl,
    webgl2,
    renderer,
    vendor,
    maxTex,
    canvasCount: canvases.length,
    canvasSize: cv ? `${cv.width}x${cv.height} (css ${cv.clientWidth}x${cv.clientHeight})` : 'no canvas',
    windowSize: `${window.innerWidth}x${window.innerHeight}`,
    dpr: window.devicePixelRatio,
    ua: navigator.userAgent.slice(0, 90),
  };
}

export function DebugOverlay() {
  const [info, setInfo] = useState<Info>(() => gather());
  const [errors, setErrors] = useState<string[]>([]);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const onErr = (ev: ErrorEvent) => {
      setErrors((es) => [...es, `ERR: ${ev.message} @ ${ev.filename?.split('/').pop()}:${ev.lineno}`].slice(-10));
    };
    const onRej = (ev: PromiseRejectionEvent) => {
      setErrors((es) => [...es, `REJ: ${String(ev.reason).slice(0, 200)}`].slice(-10));
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    const t = setInterval(() => setInfo(gather()), 1500);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
      clearInterval(t);
    };
  }, []);

  const sp = new URLSearchParams(window.location.search);
  if (sp.get('debug') === '0') return null;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        style={{
          position: 'fixed',
          bottom: 8,
          left: 8,
          zIndex: 9999,
          background: '#000c',
          color: '#fff',
          border: '1px solid #444',
          padding: '4px 8px',
          fontFamily: 'monospace',
          fontSize: 11,
          borderRadius: 4,
        }}
      >
        debug
      </button>
    );
  }

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 8,
        left: 8,
        zIndex: 9999,
        background: '#000c',
        color: '#0f0',
        font: '11px/1.4 monospace',
        padding: '6px 8px',
        borderRadius: 4,
        maxWidth: 'calc(100vw - 16px)',
        wordBreak: 'break-word',
        pointerEvents: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <strong style={{ color: '#fff' }}>DEBUG</strong>
        <button
          onClick={() => setOpen(false)}
          style={{ background: 'transparent', color: '#fff', border: '1px solid #555', cursor: 'pointer' }}
        >
          x
        </button>
      </div>
      <div>WebGL1: {info.webgl} | WebGL2: {info.webgl2}</div>
      <div>Renderer: {info.renderer}</div>
      <div>Vendor: {info.vendor}</div>
      <div>MaxTex: {info.maxTex}</div>
      <div>Canvas#: {info.canvasCount} {info.canvasSize}</div>
      <div>Window: {info.windowSize} dpr={info.dpr}</div>
      <div style={{ color: '#ff0' }}>UA: {info.ua}</div>
      {errors.length > 0 && (
        <div style={{ marginTop: 4, color: '#f66' }}>
          {errors.map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </div>
      )}
    </div>
  );
}
