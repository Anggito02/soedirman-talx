import { useCallback, useRef, useState } from "react";

const BARS = 48;

/** Meteran suara dari aliran mikrofon. Kegagalannya tidak mengganggu perekaman. */
export function useLevelMeter() {
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.04));
  const contextRef = useRef<AudioContext | null>(null);
  const frameRef = useRef<number | null>(null);

  const start = useCallback((stream: MediaStream, isPaused: () => boolean) => {
    try {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      contextRef.current = context;
      const data = new Float32Array(analyser.fftSize);
      let last = 0;
      const tick = (now: number) => {
        if (now - last > 120 && !isPaused()) {
          last = now;
          analyser.getFloatTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += v * v;
          const level = Math.min(1, Math.sqrt(sum / data.length) * 6);
          setLevels((prev) => [...prev.slice(1), Math.max(0.04, level)]);
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch {
      // Tanpa meteran suara pun rekaman tetap berjalan.
    }
  }, []);

  /** Meteran suara berhenti di latar belakang di iOS; dilanjutkan saat halaman terlihat lagi. */
  const wake = useCallback(() => void contextRef.current?.resume().catch(() => {}), []);

  const stop = useCallback(() => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    void contextRef.current?.close().catch(() => {});
    contextRef.current = null;
  }, []);

  return { levels, start, wake, stop };
}
