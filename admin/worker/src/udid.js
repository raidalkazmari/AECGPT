// جمع UDID لتوقيع Ad Hoc: الصديق يثبّت ملف تعريف صغير، فيرسل iOS رقم جهازه للخادم.
// يُستخرج الـ UDID من رد iOS الموقّع بالبحث عن ثنائية plist داخله (موثوق وبسيط).

const esc = (s) => (s || "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// صفحة البداية: الصديق يكتب اسمه ويحمّل ملف الحصول على الرقم
export function udidPage(origin) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AECGPT — رقم الجهاز</title>
<style>
  @font-face{font-family:"Thmanyah";src:url("${origin}/fonts/thmanyah-sans-regular.woff2") format("woff2");font-weight:400;font-display:swap}
  @font-face{font-family:"Thmanyah";src:url("${origin}/fonts/thmanyah-sans-bold.woff2") format("woff2");font-weight:700 800;font-display:swap}
  @font-face{font-family:"Thmanyah Serif";src:url("${origin}/fonts/thmanyah-serif-bold.woff2") format("woff2");font-weight:700 900;font-display:swap}
  body{margin:0;background:#0b0f14;color:#e8eef5;font-family:"Thmanyah",system-ui,-apple-system,"Segoe UI",sans-serif;
    display:grid;place-items:center;min-height:100vh;padding:20px}
  .card{background:#121923;border:1px solid #263241;border-radius:18px;padding:26px;max-width:420px;width:100%;text-align:center}
  .logo{width:64px;height:64px;border-radius:16px;margin:0 auto 14px;background:linear-gradient(135deg,#2ec4b5,#0e3a37);
    display:grid;place-items:center;font-weight:800;color:#fff;font-size:20px}
  h1{font-family:"Thmanyah Serif","Thmanyah",serif;font-weight:800;font-size:22px;margin:0 0 8px}
  p{color:#8ba0b5;font-size:14px;line-height:1.7;margin:0 0 18px}
  input{width:100%;padding:13px;border-radius:12px;background:#19222e;border:1px solid #263241;color:#e8eef5;font-size:15px;margin-bottom:14px;box-sizing:border-box}
  a.btn{display:block;background:linear-gradient(135deg,#2ec4b5,#1b8a80);color:#04201d;font-weight:700;
    padding:14px;border-radius:12px;text-decoration:none;font-size:16px}
  a.btn.off{opacity:.5;pointer-events:none}
  ol{text-align:right;color:#8ba0b5;font-size:13px;line-height:1.9;margin:18px 0 0;padding-right:18px}
</style></head><body>
<div class="card">
  <div class="logo">AEC</div>
  <h1>احصل على رقم جهازك</h1>
  <p>عشان نجهّز نسختك من التطبيق، نحتاج رقم جهازك. اكتب اسمك واضغط الزر، وثبّت الملف — يوصل الرقم تلقائيًا.</p>
  <input id="name" placeholder="اسمك" autocomplete="name">
  <a id="go" class="btn off" href="#">تثبيت ملف الحصول على الرقم</a>
  <ol>
    <li>اضغط الزر، بيطلب تثبيت "ملف تعريف".</li>
    <li>روح الإعدادات → وثّق الملف إذا طلب.</li>
    <li>خلاص — رقمك يوصل صاحب التطبيق.</li>
  </ol>
</div>
<script>
  var n=document.getElementById('name'),g=document.getElementById('go');
  n.addEventListener('input',function(){
    var v=n.value.trim();
    if(v){g.classList.remove('off');g.href='${origin}/udid/profile?name='+encodeURIComponent(v);}
    else g.classList.add('off');
  });
</script></body></html>`;
}

// ملف التعريف (Profile Service) — يطلب UDID ويرسله لنقطة التجميع
export function mobileconfig(origin, name) {
  const uuid = crypto.randomUUID().toUpperCase();
  const url = origin + "/udid/collect?name=" + encodeURIComponent(name);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>PayloadContent</key><dict>
    <key>URL</key><string>${esc(url)}</string>
    <key>DeviceAttributes</key><array>
      <string>UDID</string><string>PRODUCT</string><string>VERSION</string><string>DEVICE_NAME</string>
    </array>
  </dict>
  <key>PayloadOrganization</key><string>AECGPT</string>
  <key>PayloadDisplayName</key><string>AECGPT — رقم الجهاز</string>
  <key>PayloadVersion</key><integer>1</integer>
  <key>PayloadUUID</key><string>${uuid}</string>
  <key>PayloadIdentifier</key><string>com.aecgpt.udid.${uuid}</string>
  <key>PayloadType</key><string>Profile Service</string>
  <key>PayloadDescription</key><string>يقرأ رقم جهازك (UDID) لتجهيز نسختك من AECGPT.</string>
</dict></plist>`;
}

// يستخرج قيم UDID/PRODUCT/VERSION من رد iOS (plist داخل رد موقّع)
export function extractAttributes(bytes) {
  // نقرأ البايتات كنص لاتيني ونلتقط ثنائية plist
  let text = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) text += String.fromCharCode(arr[i]);
  const start = text.indexOf("<plist");
  const end = text.indexOf("</plist>");
  if (start < 0 || end < 0) return null;
  const plist = text.slice(start, end + 8);
  const val = (key) => {
    const m = plist.match(new RegExp("<key>" + key + "</key>\\s*<string>([^<]*)</string>"));
    return m ? m[1].trim() : "";
  };
  const udid = val("UDID");
  if (!udid) return null;
  return { udid, product: val("PRODUCT"), version: val("VERSION"), deviceName: val("DEVICE_NAME") };
}

// صفحة النجاح
export function donePage(origin = "") {
  const ff = origin ? `
  @font-face{font-family:"Thmanyah";src:url("${origin}/fonts/thmanyah-sans-regular.woff2") format("woff2");font-weight:400;font-display:swap}
  @font-face{font-family:"Thmanyah Serif";src:url("${origin}/fonts/thmanyah-serif-bold.woff2") format("woff2");font-weight:700 900;font-display:swap}` : "";
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>تم</title>
<style>${ff}
body{margin:0;background:#0b0f14;color:#e8eef5;font-family:"Thmanyah",system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center;padding:20px}
.c{max-width:360px}.i{font-size:54px;margin-bottom:12px}
h1{font-family:"Thmanyah Serif","Thmanyah",serif;font-weight:800}p{color:#8ba0b5;line-height:1.7}</style></head>
<body><div class="c"><div class="i">✅</div><h1>وصل رقم جهازك</h1>
<p>صاحب التطبيق بيجهّز نسختك ويرسل لك رابط التثبيت. تقدر تحذف "ملف التعريف" من الإعدادات الآن.</p></div></body></html>`;
}
