import { useState } from 'react';
import type { TableData } from './api/analyzerTypes';

type Props = {
  data: TableData;
  onAsk?: (method: TableData['methods'][number]) => void;
};

export default function AnalizOlcumTablosu({ data, onAsk }: Props) {
  const [dosya, setDosya] = useState('');
  const [yalnizUyarili, setYalnizUyarili] = useState(false);
  const [dil, setDil] = useState('');
  const [sira, setSira] = useState('');
  const diller = Array.from(new Set(data.methods.map(m => m.language))).sort();
  const puanVar = data.methods.some(m => m.ml_risk_score != null);
  const satirlar = data.methods.filter(metot => {
    const dosyaEslesiyor = dosya === '' || dosya === metot.file;
    const uyarisiVar = metot.complexity_warning || metot.long_method_warning;
    return dosyaEslesiyor && (!dil || metot.language === dil) && (!yalnizUyarili || uyarisiVar);
  });

  if (sira === 'karma') satirlar.sort((a, b) => b.cyclomatic_complexity - a.cyclomatic_complexity);
  if (puanVar && sira === 'risk') satirlar.sort((a, b) => (b.ml_risk_score ?? -1) - (a.ml_risk_score ?? -1));

  function filtreleriTemizle() {
    setDil('');
    setSira('');
    setDosya('');
    setYalnizUyarili(false);
  }

  return (
    <section className="panel olcum-paneli" aria-labelledby="olcum-basligi">
      <div className="olcum-ust">
        <div>
          <h2 id="olcum-basligi">Metot ölçümleri</h2>
          <p aria-live="polite">{satirlar.length} / {data.methods.length} metot gösteriliyor.</p>
        </div>
        <div className="rapor-filtreleri" role="group" aria-label="Metot filtreleri">
          <label className="filter">
            Dosya filtresi
            <select value={dosya} onChange={event => setDosya(event.target.value)}>
              <option value="">Tüm dosyalar</option>
              {data.files.map(file => <option key={file.file} value={file.file}>{file.file}</option>)}
            </select>
          </label>
          <label className="filter">
            Dil filtresi
            <select value={dil} onChange={e => setDil(e.target.value)}>
              <option value="">Tüm diller</option>
              {diller.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label className="filter">
            Sıralama
            <select value={sira} onChange={e => setSira(e.target.value)}>
              <option value="">Dosya sırası</option>
              <option value="karma">Karmaşıklık azalan</option>
              {puanVar && <option value="risk">Model puanı azalan</option>}
            </select>
          </label>
          <label className="filter">
            <input
              type="checkbox"
              checked={yalnizUyarili}
              onChange={event => setYalnizUyarili(event.target.checked)}
            />
            Yalnızca uyarılı metotlar
          </label>
          <button type="button" className="ghost" disabled={!dosya && !yalnizUyarili && !dil && !sira} onClick={filtreleriTemizle}>
            Filtreleri temizle
          </button>
        </div>
      </div>
      {satirlar.length > 0 ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Metot ölçümleri tablosu">
          <table>
            <thead>
              <tr>
                <th scope="col">Dosya</th>
                <th scope="col">Fonksiyon / metot</th>
                <th scope="col">Satırlar</th>
                <th scope="col">Karmaşıklık</th>
                {puanVar && <th scope="col">Model puanı / 100</th>}
                <th scope="col">Uyarı</th>
                {onAsk && <th scope="col">Asistan</th>}
              </tr>
            </thead>
            <tbody>
              {satirlar.map(metot => (
                <tr key={JSON.stringify([metot.file, metot.start_line, metot.method])}>
                  <td>{metot.file}</td>
                  <td><code>{metot.method}</code></td>
                  <td>{metot.start_line}–{metot.end_line}</td>
                  <td>{metot.cyclomatic_complexity}</td>
                  {puanVar && <td>{metot.ml_risk_score ?? '—'}</td>}
                  <td>{[
                    metot.complexity_warning && 'Karmaşık metot',
                    metot.long_method_warning && 'Uzun metot',
                  ].filter(Boolean).join(' · ') || 'Uyarı yok'}</td>
                  {onAsk && <td>
                    <button type="button" className="text-button" onClick={() => onAsk(metot)}
                      aria-label={metot.method + ' için asistana sor'}>Asistana sor</button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p role="status">
          {data.methods.length === 0 ? 'Bu analizde metot kaydı yok.' : 'Seçtiğin filtrelere uyan metot yok.'}
        </p>
      )}
    </section>
  );
}
