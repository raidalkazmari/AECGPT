-- قاعدة بيانات التراخيص (Cloudflare D1)
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS licenses (
  id         TEXT PRIMARY KEY,   -- معرّف الترخيص
  name       TEXT,               -- اسم الصديق
  device     TEXT UNIQUE,        -- رقم الجهاز (AEC-XXXX-...)
  watermark  INTEGER,            -- رقم تسلسلي مخفي
  note       TEXT,               -- ملاحظة
  status     TEXT,               -- active / revoked
  issued_at  INTEGER,            -- وقت الإصدار
  last_seen  INTEGER,            -- آخر فحص من التطبيق
  last_ip    TEXT,
  checks     INTEGER DEFAULT 0   -- عدد مرات الفحص
);

CREATE INDEX IF NOT EXISTS idx_licenses_device ON licenses(device);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);

-- أجهزة الأصدقاء (UDID) لتوقيع Ad Hoc
CREATE TABLE IF NOT EXISTS devices (
  udid     TEXT PRIMARY KEY,
  name     TEXT,
  product  TEXT,
  version  TEXT,
  created  INTEGER,
  used     INTEGER DEFAULT 0   -- أُضيف في حساب Apple وبُنيت نسخته؟
);
