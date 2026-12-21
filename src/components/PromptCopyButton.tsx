import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

export default function CopyButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (manualCopy) {
      dialog.current?.showModal();
      dialog.current?.querySelector('textarea')?.select();
    }
  }, [manualCopy]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setManualCopy(true);
    }
  }

  return <>
    <button type="button" className={primary ? 'mcp-action' : 'mcp-copy'} onClick={copy}>
      {copied ? <Check size={16} /> : <Copy size={15} />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
    {manualCopy && <dialog className="mcp-dialog" ref={dialog} aria-label={label} onClose={() => setManualCopy(false)}>
      <form method="dialog"><button aria-label="Close"><X size={20} /></button></form>
      <p>Copy the selected text and paste it into your chat app.</p>
      <textarea aria-label={label} readOnly rows={text.length > 200 ? 11 : 3} value={text} onFocus={event => event.target.select()} />
    </dialog>}
  </>;
}
