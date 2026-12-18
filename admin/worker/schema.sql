-- قاعدة بيانات التراخيص (Cloudflare D1)
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS licenses (
  id         TEXT PRIMARY KEY,   -- معرّف الترخيص
  name       TEXT,               -- اسم الصديق
  device     TEXT UNIQUE,        -- رقم الجهاز (ABF-XXXX-...)
  watermark  INTEGER,            -- رقم تسلسلي مخفي
  note       TEXT,               -- ملاحظة
  status     TEXT,               -- pending / active / revoked
  issued_at  INTEGER,            -- وقت الطلب/الإصدار
  activated_at INTEGER,          -- وقت التفعيل (أول مرة يصير active)
  last_seen  INTEGER,            -- آخر فحص من التطبيق
  last_ip    TEXT,
  checks     INTEGER DEFAULT 0,  -- عدد مرات الفحص
  version    TEXT                -- الإصدار المثبّت عند الصديق
);

CREATE INDEX IF NOT EXISTS idx_licenses_device ON licenses(device);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);


-- توكنات إشعارات APNs
CREATE TABLE IF NOT EXISTS push_tokens (
  token TEXT PRIMARY KEY,
  license_id TEXT,
  device TEXT,
  updated_at INTEGER
);
