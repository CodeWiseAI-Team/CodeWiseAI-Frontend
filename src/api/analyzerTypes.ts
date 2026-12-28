// Python ölçümleri .NET yanıtındaki analysisResult alanından okunur.
// Bazı sürümler ve diller puan döndürmez. Eksik puan sıfır anlamına gelmez.
export interface AnalyzerMethod {
  file: string;
  language: string; // örnek: "java", "py", "js", "cs"
  method: string;
  start_line: number;
  end_line: number;
  lines: number;
  cyclomatic_complexity: number;
  complexity_warning: boolean;
  long_method_warning: boolean;
  ml_risk_score?: number | null;
  ml_probability?: number | null;
  ml_risk_level?: string | null;
}
export interface AnalyzerFile {
  file: string;
  language: string;
  non_empty_lines: number;
  method_count: number;
  max_method_complexity: number;
  long_method_count: number;
  long_file_warning: boolean;
  complex_method_warning: boolean;
  warnings: string[];
  error?: string;
}
export interface AnalyzerResponse {
  files: AnalyzerFile[];
  methods: AnalyzerMethod[];
  summary: {
    file_count: number;
    method_count: number;
    long_file_count: number;
    complex_file_count: number;
    complex_method_count: number;
    long_method_count: number;
    languages: Record<string, number>;
  };
}

// Tablo canlı rapordan da kaydedilmiş örnekten de aynı alanları kullanır.
export type TableData = {
  files: Pick<AnalyzerFile, 'file' | 'error'>[];
  methods: (Pick<AnalyzerMethod, 'file' | 'language' | 'method' | 'start_line' | 'end_line' |
    'cyclomatic_complexity' | 'complexity_warning' | 'long_method_warning' | 'ml_risk_score' |
    'ml_probability' | 'ml_risk_level'> & { lines?: number })[];
};
