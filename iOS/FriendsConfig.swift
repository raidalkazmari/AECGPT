import Foundation

/// إعدادات نسخة الأصدقاء.
/// بعد نشر الخادم على Cloudflare، املأ عنوان الخادم هنا — وهذا كل المطلوب.
/// (المفتاح العام يُجلب من الخادم تلقائيًا ويُثبّت؛ أو ضعه هنا لحماية أقوى.)
enum FriendsConfig {

    /// عنوان خادم التراخيص. مثال: "https://aecgpt-license.ABC.workers.dev"
    /// اتركه فارغًا لتعطيل التفعيل كليًا (نسخة مفتوحة — لا تُوزّعها).
    static let licenseServer = "https://aecgpt-license.raidalkazmari.workers.dev"

    /// المفتاح العام للتوقيع (base64url). اتركه فارغًا ليُجلب من الخادم ويُثبّت أول مرة.
    /// للحماية القصوى: ضع هنا المفتاح الذي أعطتك إياه اللوحة بعد الإعداد.
    static let pinnedPublicKey = "-Np5XfQXACHxamABTTItheatl6s1mbS7Cn0jwmRIssM"

    /// هل التفعيل مطلوب في هذه النسخة؟ (مطلوب متى وُجد خادم)
    static var activationRequired: Bool { !serverBase.isEmpty }

    /// عنوان الخادم بدون "/" في آخره
    static var serverBase: String {
        var s = licenseServer.trimmingCharacters(in: .whitespaces)
        while s.hasSuffix("/") { s.removeLast() }
        return s
    }

    /// إصدار التطبيق المثبّت مع رقم البناء (مثل 1.0.57) — يُرسل للّوحة لمعرفة من يحتاج تحديث.
    /// رقم الإصدار ثابت، ورقم البناء يزيد مع كل رفع على TestFlight، فهو اللي يفرّق بين النسخ.
    static var appVersion: String {
        let info = Bundle.main.infoDictionary
        let short = (info?["CFBundleShortVersionString"] as? String) ?? ""
        let build = (info?["CFBundleVersion"] as? String) ?? ""
        if short.isEmpty { return build }
        if build.isEmpty { return short }
        return short + "." + build
    }
}
