import { useEffect, useState, type CSSProperties } from 'react';
import './journeyBackdrop.css';

const imageDir = '/media/library-ages/';
const scenes = [
  { file: 'journey-origins', x: 85, zoom: 1.03 },
  { file: 'early-world', x: 47, zoom: 1.45 },
  { file: 'early-world', x: 100, zoom: 1.47 },
  { file: 'modern-world', x: 0, zoom: 1.58 },
  { file: 'modern-world', x: 24, zoom: 1.64 },
  { file: 'journey-industry', x: 69, zoom: 1.05 },
  { file: 'modern-world', x: 73, zoom: 1.66 },
  { file: 'modern-world', x: 100, zoom: 1.57 },
  { file: 'journey-now', x: 78, zoom: 1.03 },
];

const loaded = new Map<string, Promise<string>>();
function loadImage(file: string): Promise<string> {
  const cached = loaded.get(file);
  if (cached) return cached;
  const url = imageDir + file + '.webp';
  const pending = new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onerror = () => reject(new Error('Landscape unavailable'));
    img.onload = () => {
      if (img.decode) void img.decode().then(() => resolve(url), reject);
      else resolve(url);
    };
    img.src = url;
  });
  loaded.set(file, pending);
  return pending;
}

type Layer = { index: number; url: string; key: number };

export default function JourneyBackdrop({ index }: { index: number }) {
  const [layers, setLayers] = useState<Layer[]>([]);
  const scene = scenes[index] ?? scenes[0];
  useEffect(() => {
    let current = true;
    const fallback = index < 3 ? 'early-world' : 'modern-world';
    void loadImage(scene.file).catch(() => loadImage(fallback)).then(url => {
      if (!current) return;
      setLayers(previous => {
        const top = previous[previous.length - 1];
        if (top?.index === index && top.url === url) return previous;
        return [...previous, { index, url, key: (top?.key ?? 0) + 1 }];
      });
    }).catch(() => { /* Keep the previous landscape or the underlying twilight gradient. */ });
    return () => { current = false; };
  }, [index, scene.file]);

  return <div className="journey-backdrop" aria-hidden="true">
    {layers.map(layer => {
      const { x, zoom } = scenes[layer.index] ?? scenes[0];
      return <div key={layer.key} className="journey-backdrop-layer" data-era={layer.index}
        style={{ '--journey-crop': x + '%', '--journey-zoom': zoom } as CSSProperties}
        onAnimationEnd={event => {
          if (event.target !== event.currentTarget) return;
          // An opaque layer now covers everything below it, even during rapid scrubbing.
          setLayers(previous => previous[0]?.key >= layer.key ? previous : previous.filter(item => item.key >= layer.key));
        }}>
        <div className="journey-backdrop-drift">
          <img src={layer.url} alt="" decoding="async" draggable={false} />
        </div>
      </div>;
    })}
  </div>;
}
