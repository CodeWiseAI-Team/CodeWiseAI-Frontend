import { strToU8, zipSync } from 'fflate';

// Tek dosyalı editörde Alihan'ın kod giriş sınırını kullanıyoruz.
export const MAX_CODE = 200_000;

export function codeError(code: string) {
  if (code.length > MAX_CODE) return 'En fazla 200.000 karakter girebilirsin. Uzun dosyalar için ZIP yükle.';
  if (code.includes('\0')) return 'Kodda geçersiz karakter var. UTF-8 metni kullan.';
  if (!code.trim()) return 'Önce Python kodu yaz veya bir örnek aç.';
  return '';
}

export function pythonArchive(code: string) {
  const problem = codeError(code);
  if (problem) throw new Error(problem);
  // Sabit dosya adı kullan. Kullanıcının yerel dosya yolunu arşive ekleme.
  const bytes = zipSync({ 'kod.py': strToU8(code) }, { level: 6 });
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const date = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('');
  const stamp = date + '-' + [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('');
  return new File([bytes], 'kod-' + stamp + '.zip', { type: 'application/zip' });
}
