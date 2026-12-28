import { useRef, useState } from 'react';
import { checkZip } from './api/analysis';
import type { Result } from './api/analysis';
import { Icon } from './StudioNav';

type Props = {
  visible: boolean;
  busy: boolean;
  onSelect: () => void;
  onSend: (archive: File) => Promise<Result | undefined>;
};

function sizeLabel(size: number) {
  if (size < 1024) return size + ' bayt';
  const mb = size >= 1024 * 1024;
  return (size / (mb ? 1024 * 1024 : 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 1 })
    + (mb ? ' MB' : ' KB');
}

export default function ZipUpload({ visible, busy, onSelect, onSend }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const [checking, setChecking] = useState(false);
  const [drag, setDrag] = useState(false);
  const revision = useRef(0);
  const picker = useRef<HTMLInputElement>(null);

  async function choose(files: File[]) {
    if (busy) return;
    const turn = ++revision.current;
    onSelect();
    setChecking(false);
    setFile(null);
    setProblem('');
    if (!files.length) return;
    if (files.length !== 1) {
      setProblem('Her analiz için yalnız bir ZIP dosyası seç.');
      return;
    }
    setChecking(true);
    const issue = await checkZip(files[0]);
    // Hızlı seçimlerde önceki okuma daha geç bitebilir.
    if (turn !== revision.current) return;
    setChecking(false);
    if (issue) setProblem(issue);
    else setFile(files[0]);
  }

  return <form role="tabpanel" id="panel-zip" aria-labelledby="source-zip" hidden={!visible}
    onSubmit={async e => {
      e.preventDefault();
      if (!visible || busy || checking || !file) return;
      if (await onSend(file)) setFile(null);
    }}>
    <div className="zip-target" data-drag={drag} data-ready={!!file}
      onDragOver={e => {
        e.preventDefault();
        if (!busy && e.dataTransfer.types.includes('Files')) setDrag(true);
      }}
      onDragLeave={e => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDrag(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) void choose(Array.from(e.dataTransfer.files));
      }}>
      <div className="zip-icon"><Icon name={file ? 'file' : 'zip'} /></div>
      <div className="zip-info" aria-live="polite">
        <strong>{checking ? 'Arşiv kontrol ediliyor…' : file?.name ?? 'ZIP dosyasını buraya bırak'}</strong>
        <span id="zip-info">{file ? sizeLabel(file.size) + ' · Yüklemeye hazır' : 'Tek ZIP dosyası · En fazla 50 MB'}</span>
      </div>
      <label className="zip-pick ghost">
        {file ? 'Değiştir' : 'Dosya seç'}
        <input type="file" aria-label="ZIP dosyası" ref={picker} accept=".zip,application/zip"
          aria-invalid={!!problem} aria-describedby={problem ? 'zip-error' : 'zip-info'}
          disabled={busy} onChange={e => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) void choose(files);
          }} />
      </label>
    </div>
    {problem && <div className="analysis-issue" role="alert" id="zip-error">
      <strong>Dosya gönderilmedi</strong><span>{problem}</span>
    </div>}
    <div className="zip-actions">
      <span>Her yükleme analiz geçmişine ayrı kaydedilir.</span>
      {file && <button type="button" disabled={busy} className="text-button"
        onClick={() => { void choose([]); picker.current?.focus(); }}>Kaldır</button>}
      <button type="submit" className="primary" disabled={busy || !file || checking}>Yükle ve analiz et</button>
    </div>
  </form>;
}
