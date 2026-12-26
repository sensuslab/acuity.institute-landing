const POSES = {
  idle: { src: "idle.webp", label: "Alexandria" },
  greeting: { src: "idle.webp", label: "Alexandria" },
  waiting: { src: "idle.webp", label: "Alexandria is listening" },
  thinking: { src: "thinking.webp", label: "Alexandria is reading" },
  speaking: { src: "speaking.webp", label: "Alexandria is speaking" },
  error: { src: "thinking.webp", label: "Alexandria paused" },
};

const STYLE = `
:host {
  display: inline-block;
  width: var(--alexandria-size, 132px);
  line-height: 0;
  vertical-align: bottom;
}
img {
  display: block;
  width: 100%;
  height: auto;
  transform-origin: 50% 100%;
  user-select: none;
  -webkit-user-drag: none;
}
:host([state="idle"]) img,
:host([state="greeting"]) img,
:host([state="waiting"]) img {
  animation: alexandria-breathe 4.2s ease-in-out infinite;
}
:host([state="speaking"]) img {
  animation: alexandria-speak 1.15s ease-in-out infinite;
}
:host([state="error"]) {
  opacity: 0.78;
}
:host([view="face"]) {
  width: var(--alexandria-size, 44px);
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 50%;
  border: 1px solid rgba(212, 168, 67, 0.5);
  background: radial-gradient(circle at 50% 30%, #1b1815, #09090f);
}
:host([view="face"]) img {
  width: 230%;
  max-width: none;
  margin-left: -65%;
  margin-top: -4%;
}
@keyframes alexandria-breathe {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2.2%); }
}
@keyframes alexandria-speak {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-1.4%); }
}
@media (prefers-reduced-motion: reduce) {
  :host img { animation: none; }
}
`;

class AcuityAlexandria extends HTMLElement {
  static get observedAttributes() {
    return ["state", "size", "view"];
  }

  constructor() {
    super();
    this._ready = false;
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style><img alt="" decoding="async" />`;
    this._img = root.querySelector("img");
  }

  connectedCallback() {
    this._ready = true;
    this.setAttribute("role", "img");
    this.#preload();
    this.#paint();
  }

  attributeChangedCallback() {
    if (this._ready) this.#paint();
  }

  #src(file) {
    return new URL(file, import.meta.url).href;
  }

  #preload() {
    const files = new Set(Object.values(POSES).map((pose) => pose.src));
    for (const file of files) {
      const img = new Image();
      img.src = this.#src(file);
    }
  }

  #paint() {
    const state = (this.getAttribute("state") || "idle").toLowerCase();
    const pose = POSES[state] || POSES.idle;
    const size = this.getAttribute("size");
    if (size) {
      this.style.setProperty("--alexandria-size", /^[0-9.]+$/.test(size) ? `${size}px` : size);
    }
    const next = this.#src(pose.src);
    if (this._img.getAttribute("src") !== next) this._img.src = next;
    if (this.getAttribute("aria-label") !== pose.label) this.setAttribute("aria-label", pose.label);
  }
}

customElements.define("acuity-alexandria", AcuityAlexandria);
