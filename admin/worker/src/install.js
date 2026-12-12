// تثبيت OTA: صفحة فيها رابط itms-services + منيفست يشير لملف الـ IPA.
// ملف الـ IPA يُرفع إلى admin/public/app/AECGPT.ipa (يُخدَم تلقائيًا من assets).

const IPA_PATH = "/app/AECGPT.ipa";
const BUNDLE_ID = "com.aecgpt.friends";
const APP_TITLE = "AECGPT";

export function manifest(origin, version = "1.0") {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>items</key><array><dict>
    <key>assets</key><array><dict>
      <key>kind</key><string>software-package</string>
      <key>url</key><string>${origin}${IPA_PATH}</string>
    </dict></array>
    <key>metadata</key><dict>
      <key>bundle-identifier</key><string>${BUNDLE_ID}</string>
      <key>bundle-version</key><string>${version}</string>
      <key>kind</key><string>software</string>
      <key>title</key><string>${APP_TITLE}</string>
    </dict>
  </dict></array>
</dict></plist>`;
}

export function installPage(origin) {
  const itms = `itms-services://?action=download-manifest&url=${origin}/install/manifest.plist`;
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>تثبيت AECGPT</title>
<style>
  @font-face{font-family:"Thmanyah";src:url("${origin}/fonts/thmanyah-sans-regular.woff2") format("woff2");font-weight:400;font-display:swap}
  @font-face{font-family:"Thmanyah";src:url("${origin}/fonts/thmanyah-sans-bold.woff2") format("woff2");font-weight:700 800;font-display:swap}
  @font-face{font-family:"Thmanyah Serif";src:url("${origin}/fonts/thmanyah-serif-bold.woff2") format("woff2");font-weight:700 900;font-display:swap}
  body{margin:0;background:#0b0f14;color:#e8eef5;font-family:"Thmanyah",system-ui,-apple-system,sans-serif;
    display:grid;place-items:center;min-height:100vh;padding:20px}
  .card{background:#121923;border:1px solid #263241;border-radius:18px;padding:26px;max-width:420px;width:100%;text-align:center}
  .logo{width:72px;height:72px;border-radius:18px;margin:0 auto 16px;background:linear-gradient(135deg,#2ec4b5,#0e3a37);
    display:grid;place-items:center;font-weight:800;color:#fff;font-size:22px}
  h1{font-family:"Thmanyah Serif","Thmanyah",serif;font-weight:800;font-size:23px;margin:0 0 8px}
  p{color:#8ba0b5;font-size:14px;line-height:1.7;margin:0 0 18px}
  a.btn{display:block;background:linear-gradient(135deg,#2ec4b5,#1b8a80);color:#04201d;font-weight:800;
    padding:15px;border-radius:12px;text-decoration:none;font-size:17px}
  ol{text-align:right;color:#8ba0b5;font-size:13px;line-height:1.95;margin:20px 0 0;padding-right:18px}
</style></head><body>
<div class="card">
  <div class="logo">AEC</div>
  <h1>تثبيت AECGPT</h1>
  <p>اضغط الزر عشان يتركّب التطبيق على جهازك مباشرة. (لازم يكون رقم جهازك مُضافًا من صاحب التطبيق.)</p>
  <a class="btn" href="${itms}">تثبيت التطبيق</a>
  <ol>
    <li>بعد الضغط بيطلع سؤال "تثبيت AECGPT؟" ← اضغط <b>تثبيت</b>.</li>
    <li>ارجع للشاشة الرئيسية، بتلقى التطبيق يتحمّل.</li>
    <li>لو ما تركّب، تأكد إنك فاتح الرابط من <b>Safari</b> مو من داخل تطبيق ثاني.</li>
  </ol>
</div></body></html>`;
}
