import './phoneMockup.css';

type Screenshot = {
  /** Path without extension: a .webp and a .jpg fallback are expected beside each other. */
  src: string;
  alt: string;
  /** Intrinsic size of the screenshot, used to reserve space and avoid layout shift. */
  width: number;
  height: number;
  /** Colour behind the status bar, matched to the app's own background. */
  statusBar?: string;
  className?: string;
  /** Which part of the shot to keep when the aspect ratio differs from the screen (default: top centre). */
  objectPosition?: string;
};

/**
 * An iPhone 15 Pro frame (geometry from the mobile-app skill's 390 × 844 template) holding a real
 * app screenshot, tilted in 3D toward the top-right. Replace the image files to update the shot.
 * The screenshot fills the screen below the status bar with object-fit: cover, top-aligned,
 * so slightly different aspect ratios crop at the edges rather than distort.
 */
export default function PhoneMockup(props: Screenshot | { children: React.ReactNode; statusBar?: string; className?: string }) {
  const { statusBar = '#0b0b12', className = '' } = props;
  return (
    <div className={'phone-mockup ' + className}>
      <div className="phone-tilt">
        <div className="phone-device" style={{ ['--phone-status' as string]: statusBar }}>
          <span className="phone-rail phone-rail-l1" aria-hidden />
          <span className="phone-rail phone-rail-l2" aria-hidden />
          <span className="phone-rail phone-rail-l3" aria-hidden />
          <span className="phone-rail phone-rail-r1" aria-hidden />
          <div className="phone-screen">
            <div className="phone-statusbar" aria-hidden>
              <span className="phone-time">9:41</span>
              <span className="phone-island" />
              <span className="phone-icons">
                <svg viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx=".7" /><rect x="4.5" y="5" width="3" height="6" rx=".7" /><rect x="9" y="2.5" width="3" height="8.5" rx=".7" /><rect x="13.5" y="0" width="3" height="11" rx=".7" /></svg>
                <svg viewBox="0 0 25 12" className="phone-battery"><rect x=".5" y=".5" width="21" height="11" rx="3" fill="none" stroke="currentColor" opacity=".45" /><rect x="2" y="2" width="16" height="8" rx="1.6" /><rect x="23" y="4" width="1.6" height="4" rx=".8" opacity=".45" /></svg>
              </span>
            </div>
            {'children' in props ? props.children : <picture>
              <source type="image/webp" srcSet={props.src + '.webp'} />
              <img src={props.src + '.jpg'} alt={props.alt} width={props.width} height={props.height} loading="lazy" decoding="async" className="phone-shot" style={{ objectPosition: props.objectPosition ?? 'top center' }} />
            </picture>}
            <span className="phone-home" aria-hidden />
            <span className="phone-glare" aria-hidden />
          </div>
        </div>
      </div>
    </div>
  );
}
