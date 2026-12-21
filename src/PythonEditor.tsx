import { useEffect, useRef, useState } from 'react';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { bracketMatching, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { classHighlighter } from '@lezer/highlight';
import { EditorView, highlightActiveLine, keymap, lineNumbers, placeholder } from '@codemirror/view';
import type { Result } from './api/analysis';
import type { Method } from './api/chat';
import { codeError, MAX_CODE, pythonArchive } from './pythonArchive';

type Props = {
  busy: boolean;
  onSend: (file: File) => Promise<Result | undefined>;
  result: Result | null;
  onAsk?: (method: Method) => void;
};

const sample = `def bolge_kodu(mesafe):
    if mesafe < 10:
        return 1
    if mesafe < 20:
        return 2
    if mesafe < 30:
        return 3
    if mesafe < 40:
        return 4
    if mesafe < 50:
        return 5
    if mesafe < 60:
        return 6
    if mesafe < 70:
        return 7
    if mesafe < 80:
        return 8
    if mesafe < 90:
        return 9
    if mesafe < 100:
        return 10
    return 11`;

export default function PythonEditor({ busy, onSend, result, onAsk }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [submission, setSubmission] = useState<{ id: string; code: string } | null>(null);

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      extensions: [
        syntaxHighlighting(classHighlighter), python(), lineNumbers(), highlightActiveLine(), bracketMatching(), closeBrackets(),
        history(), autocompletion(), indentUnit.of('    '), EditorState.tabSize.of(4),
        keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        placeholder('Python kodunu buraya yaz veya yapıştır…'),
        EditorView.contentAttributes.of({
          'aria-label': 'Python kodu', 'aria-multiline': 'true', spellcheck: 'false', autocapitalize: 'off',
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            setCode(update.state.doc.toString());
            setError('');
          }
        }),
      ],
    });
    editor.current = view;
    return () => { view.destroy(); editor.current = null; };
  }, []);

  function replaceCode(text: string) {
    const view = editor.current;
    if (!view) return;
    if (view.state.doc.length && !window.confirm(text ? 'Mevcut kod değiştirilsin mi?' : 'Editördeki kod silinsin mi?')) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 }, scrollIntoView: true });
    setError('');
    view.focus();
  }

  async function openFile(files: FileList | null) {
    if (busy || reading || !files?.length) return;
    const file = files[0];
    if (files.length !== 1 || !/\.py$/i.test(file.name)) return setError('Tek bir .py dosyası seç.');
    if (file.size > MAX_CODE * 4) return setError('Dosya çok büyük. ZIP yükle sekmesini kullan.');
    setReading(true);
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const problem = codeError(text);
      if (problem) setError(problem);
      else replaceCode(text);
    } catch {
      setError('Dosya okunamadı. UTF-8 biçiminde kaydet ve tekrar dene.');
    } finally {
      setReading(false);
    }
  }

  const problem = codeError(code);
  const disabled = busy || reading;
  const matching = submission && submission.id === result?.analysisId ? result.data : undefined;
  const changed = matching && submission?.code !== code;

  async function analyze() {
    if (disabled || problem) return;
    setError('');
    try {
      const value = await onSend(pythonArchive(code));
      if (value) setSubmission({ id: value.analysisId, code });
    } catch {
      setError('Kod arşivlenemedi. Tekrar dene veya ZIP yükle.');
    }
  }

  function jump(line: number) {
    const view = editor.current;
    if (!view || line < 1 || line > view.state.doc.lines) return;
    const pos = view.state.doc.line(line).from;
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    view.focus();
  }

  return <div className="py-workspace">
    <div className="py-layout">
      <div className="py-file" onDragOverCapture={event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }} onDropCapture={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        event.stopPropagation();
        void openFile(event.dataTransfer.files);
      }}>
        <div className="py-toolbar">
          <strong><span aria-hidden="true">&lt;/&gt;</span> kod.py</strong>
          <div className="py-tools">
            <button type="button" onClick={() => replaceCode(sample)} disabled={disabled}>Örnek kod</button>
            <button type="button" onClick={() => picker.current?.click()} disabled={disabled}>Dosya aç</button>
            <input hidden type="file" ref={picker} accept=".py" aria-label="Python dosyası"
              onChange={event => {
                void openFile(event.target.files);
                event.target.value = '';
              }} />
            <button type="button" disabled={disabled || !code} onClick={() => replaceCode('')}>Temizle</button>
          </div>
        </div>
        <div ref={host} className="py-editor" onKeyDownCapture={event => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) void analyze();
          }
        }} />
        <div className="py-status">
          <span>Python · UTF-8</span>
          <span>{code.length.toLocaleString('tr-TR')} / 200.000 karakter</span>
        </div>
      </div>
      <section className="py-methods" aria-label="Editör sonuçları">
        <h3>Metotlar</h3>
        {changed ? <p role="status">Kod değişti. Aşağıdaki rapor önceki sürüme ait. Güncel puanlar için tekrar analiz et.</p>
          : !matching ? <p>Kodu analiz ettiğinde metotlar burada listelenir. Bir metodu seçerek ilgili satıra gidebilirsin.</p>
          : matching.methods.length === 0 ? <p>Metot bulunamadı. Bir Python fonksiyonu tanımlayıp tekrar dene.</p>
          : <>
            <p>Model puanı, inceleme önceliğini gösterir.</p>
            {matching.methods.map(m => {
              const score = m.ml_risk_score;
              return <div className="py-method-row" key={m.method + ':' + m.start_line}>
                <button type="button" className="py-method"
                  onClick={() => jump(m.start_line)}>
                  <strong>{m.method}</strong>
                  <span className={score == null ? 'missing' : score >= 80 ? 'high' : score >= 50 ? 'medium' : 'low'}>
                    {score == null ? 'Puan yok' : score + ' / 100'}
                  </span>
                  <small>Satır {m.start_line}–{m.end_line} · Karmaşıklık {m.cyclomatic_complexity}</small>
                </button>
                {onAsk && <button className="text-button studio-ask" type="button"
                  aria-label={m.method + ' için editörden sor'} onClick={() => onAsk(m)}>Asistana sor →</button>}
              </div>;
            })}
          </>}
      </section>
    </div>
    {(error || (code.length > 0 && problem)) && <p className="error" role="alert">{error || problem}</p>}
    <div className="py-actions">
      <p>Kodun ZIP olarak gönderilir ve rapor proje geçmişine eklenir.</p>
      <button type="button" className="primary" disabled={disabled || !!problem} onClick={analyze}
        aria-keyshortcuts="Control+Enter Meta+Enter">
        Kodu analiz et <kbd aria-hidden="true">Ctrl ↵</kbd>
      </button>
    </div>
  </div>;
}
