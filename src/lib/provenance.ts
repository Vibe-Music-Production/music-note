// 資料來源契約（#7）：與 mic-frequency-response 的 data/README.md「正式收錄政策」同一條邊界。
// 純函式、零依賴。任何缺漏或未知值都 throw，讓 build 失敗，不靜默發布來源不明的曲線。

export type DigitizationMethod =
  | 'manufacturer-values'
  | 'vector-path-extraction'
  | 'seeded-pixel-trace';

export type ReproductionStatus =
  | 'manufacturer-issued'
  | 'vector-source-recorded'
  | 'command-recorded'
  | 'legacy-overlay-verified';

export type VerificationRelation =
  | 'current-csv-directly-verified'
  | 'retained-unmodified-subset-of-verified-trace';

export interface Provenance {
  method: DigitizationMethod;
  status: ReproductionStatus;
  relation: VerificationRelation;
}

/** meta.yaml curves[] 中與來源契約有關的欄位（未驗證，型別一律 unknown） */
export interface RawCurveMeta {
  data_origin?: unknown;
  digitization_method?: unknown;
  reproduction_status?: unknown;
  verification_relation?: unknown;
  formal_point_count?: unknown;
  formal_frequency_span_hz?: unknown;
  formal_angle_span_deg?: unknown;
}

const ALLOWED: ReadonlySet<string> = new Set([
  'manufacturer-numeric/manufacturer-values/manufacturer-issued',
  'official-published-curve/vector-path-extraction/vector-source-recorded',
  'official-published-curve/seeded-pixel-trace/command-recorded',
  'official-published-curve/seeded-pixel-trace/legacy-overlay-verified',
]);

const RELATIONS: ReadonlySet<string> = new Set([
  'current-csv-directly-verified',
  'retained-unmodified-subset-of-verified-trace',
]);

export function parseProvenance(where: string, meta: RawCurveMeta): Provenance {
  const combo = [meta.data_origin, meta.digitization_method, meta.reproduction_status]
    .map((v) => (typeof v === 'string' && v ? v : '(missing)'))
    .join('/');
  if (!ALLOWED.has(combo)) throw new Error(`${where}: provenance not allowed: ${combo}`);
  const relation = meta.verification_relation;
  if (typeof relation !== 'string' || !RELATIONS.has(relation)) {
    throw new Error(`${where}: unknown verification_relation: ${relation ?? '(missing)'}`);
  }
  return {
    method: meta.digitization_method as DigitizationMethod,
    status: meta.reproduction_status as ReproductionStatus,
    relation: relation as VerificationRelation,
  };
}

function isRange(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x)) && v[0] < v[1];
}

/** CSV 的第一欄（頻率或角度）：嚴格遞增，且點數與首末值須和 meta 宣告一致 */
function assertDeclaredShape(where: string, xs: number[], count: unknown, span: unknown): void {
  if (xs.length < 2 || !xs.every((x) => Number.isFinite(x))) {
    throw new Error(`${where}: CSV has too few points or a non-numeric value`);
  }
  if (xs.some((x, i) => i > 0 && x <= xs[i - 1])) {
    throw new Error(`${where}: first column is not strictly increasing`);
  }
  if (count !== xs.length) {
    throw new Error(`${where}: formal_point_count ${count ?? '(missing)'} != ${xs.length} CSV points`);
  }
  if (!isRange(span) || span[0] !== xs[0] || span[1] !== xs[xs.length - 1]) {
    throw new Error(
      `${where}: declared span ${JSON.stringify(span) ?? '(missing)'} != CSV [${xs[0]}, ${xs[xs.length - 1]}]`,
    );
  }
}

export function assertFrPoints(
  where: string,
  points: { freq: number; db: number }[],
  meta: RawCurveMeta,
  manufacturerRange: unknown,
): void {
  if (!points.every((p) => Number.isFinite(p.db))) throw new Error(`${where}: non-numeric level_db`);
  const freqs = points.map((p) => p.freq);
  assertDeclaredShape(where, freqs, meta.formal_point_count, meta.formal_frequency_span_hz);
  if (!isRange(manufacturerRange)) throw new Error(`${where}: frequency_range_hz missing or invalid`);
  const [lo, hi] = manufacturerRange;
  if (freqs[0] < lo || freqs[freqs.length - 1] > hi) {
    throw new Error(`${where}: points outside manufacturer range ${lo}-${hi} Hz`);
  }
}

export function assertPolarPoints(where: string, points: [number, number][], meta: RawCurveMeta): void {
  if (!points.every(([, db]) => Number.isFinite(db))) throw new Error(`${where}: non-numeric level_db`);
  assertDeclaredShape(where, points.map(([a]) => a), meta.formal_point_count, meta.formal_angle_span_deg);
}

/** 圖例／比較視圖用短標籤 */
export function sourceShortLabel(p: Provenance): string {
  if (p.method === 'manufacturer-values') return '原廠數值';
  return p.method === 'vector-path-extraction' ? '官方圖表・向量數位化' : '官方圖表・像素追蹤';
}

/** 單支頁說明表用完整敘述：不把數位化資料說成原廠數值，也不隱藏重現性與裁切狀態 */
export function sourceDescription(p: Provenance): string {
  const base: Record<ReproductionStatus, string> = {
    'manufacturer-issued': '原廠發布的數值',
    'vector-source-recorded': '由官方圖表的向量路徑數位化',
    'command-recorded': '由官方圖表像素追蹤數位化，保有完整重跑指令',
    'legacy-overlay-verified': '由官方圖表像素追蹤數位化，經疊圖驗證，未保存完整重跑指令',
  };
  const subset = p.relation === 'retained-unmodified-subset-of-verified-trace'
    ? '；只保留原廠標示範圍內、來源有畫出的點'
    : '';
  return base[p.status] + subset;
}
