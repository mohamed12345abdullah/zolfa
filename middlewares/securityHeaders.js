// ================= هيدرز الأمان =================
// الهيدرز دي بتتضاف على كل رد (صفحات و API):
//
// X-Content-Type-Options: nosniff
//   يمنع المتصفح إنه يخمّن نوع الملف ويشغّل حاجة اتقدمت كنوع تاني.
// X-Frame-Options: DENY + frame-ancestors 'none'
//   يمنع تحميل أي صفحة من الموقع جوه iframe (حماية من clickjacking).
// Content-Security-Policy
//   بيحدد منين الصفحة تقدر تحمّل سكربت/ستايل/صورة، ويمنع أي سكربت
//   جاي من دومين تاني.

// دومين الموقع نفسه، وخطوط جوجل اللي الصفحات بتستخدمها،
// وصفحة الإحصائيات القديمة اللي بتقرا من مشروع تاني
const PRODUCTION_ORIGIN = "https://zolfa.vercel.app";
const GOOGLE_FONTS_CSS = "https://fonts.googleapis.com";
const GOOGLE_FONTS_FILES = "https://fonts.gstatic.com";
const LEGACY_STATS_API = "https://code-minds-website.vercel.app";
const IMAGE_HOST = "https://res.cloudinary.com";

// لوحة التحكم (dashboard.html) هي الصفحة اللي اتشال منها أي سكربت inline:
// الكود بقى في js/dashboard.js والأحداث بقت event listeners مش onclick.
// فبتاخد سياسة صارمة: سكربت من نفس الموقع بس، مفيش inline خالص.
const STRICT_CSP_PATHS = new Set(["/dashboard.html", "/dashboard"]);

// باقي الصفحات لسه فيها سكربت inline و onclick في الماركب، فسياسة صارمة
// كانت هتكسرها. علشان كده بتاخد نفس القيود مع السماح بـ inline،
// والهروب في الواجهة (js/escape.js) هو اللي بيمنع الـ XSS فيها.
// تحويل باقي الصفحات لنفس نظام dashboard.html هو الخطوة الجاية.
const buildCsp = ({ allowInlineScript }) => {
  const scriptSrc = allowInlineScript
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self'";

  return [
    "default-src 'self'",
    scriptSrc,
    // الستايل inline مستخدم في كل الصفحات (بلوكات <style> و style="...")
    `style-src 'self' 'unsafe-inline' ${GOOGLE_FONTS_CSS}`,
    `img-src 'self' data: ${IMAGE_HOST}`,
    // خطوط جوجل: الصفحات بتحمّل Cairo و IBM Plex Sans Arabic منها
    `font-src 'self' data: ${GOOGLE_FONTS_FILES}`,
    `connect-src 'self' ${PRODUCTION_ORIGIN} ${LEGACY_STATS_API}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join("; ");
};

const STRICT_CSP = buildCsp({ allowInlineScript: false });
const COMPAT_CSP = buildCsp({ allowInlineScript: true });

const securityHeaders = (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    STRICT_CSP_PATHS.has(req.path) ? STRICT_CSP : COMPAT_CSP
  );
  next();
};

module.exports = securityHeaders;
