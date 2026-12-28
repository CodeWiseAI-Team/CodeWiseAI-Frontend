import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './StudioNav';

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Kopyalandı');
    } catch {
      setFeedback('Metni seçip kopyala');
    }
  }
  return <button className="chat-copy" type="button" onClick={copy}>
    <Icon name="copy" /><span aria-live="polite">{feedback || label}</span>
  </button>;
}

// Yalnızca desteklenen biçimler React öğelerine çevrilir. HTML ve URL'ler metin olarak kalır.
function inline(line: string) {
  return line.split(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*)/g).map((part, i) => {
    if (i % 2 === 0) return part;
    return part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong>
      : <code key={i}>{part.slice(1, -1)}</code>;
  });
}

export default function ChatText({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  const bullet = /^\s*([-*+]|\d{1,5}[.)])\s+(.+)$/;
  const fence = /^\s*\x60{3}([\w.+#-]{0,24})\s*$/;
  const title = /^#{1,6}\s+(.+)$/;
  let i = 0;
  while (i < lines.length) {
    const key = i;
    const line = lines[i++];
    if (!line.trim()) continue;
    const start = line.match(fence);
    const item = line.match(bullet);
    const heading = line.match(title);
    if (start) {
      const from = i;
      while (i < lines.length && !/^\s*\x60{3}\s*$/.test(lines[i])) i++;
      const code = lines.slice(from, i).join('\n');
      if (i < lines.length) i++;
      blocks.push(<div className="chat-code" key={key}>
        <div><span>{start[1] || 'Kod'}</span><CopyButton value={code} label="Kodu kopyala" /></div>
        <pre><code>{code}</code></pre>
      </div>);
    } else if (item) {
      const ordered = /^\d/.test(item[1]);
      const items = [<li key={key}>{inline(item[2])}</li>];
      while (i < lines.length) {
        const next = lines[i].match(bullet);
        if (!next || ordered !== /^\d/.test(next[1])) break;
        items.push(<li key={i}>{inline(next[2])}</li>);
        i++;
      }
      blocks.push(ordered ? <ol key={key} start={parseInt(item[1], 10)}>{items}</ol> : <ul key={key}>{items}</ul>);
    } else if (heading) {
      blocks.push(<h4 key={key}>{inline(heading[1])}</h4>);
    } else {
      while (i < lines.length && lines[i].trim() && !title.test(lines[i]) && !bullet.test(lines[i]) && !fence.test(lines[i])) i++;
      blocks.push(<p key={key}>{inline(lines.slice(key, i).join('\n'))}</p>);
    }
  }
  return <div className="chat-text">{blocks}</div>;
}
