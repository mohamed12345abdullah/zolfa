const rateLimit = require('express-rate-limit');

// حد أقصى لمحاولات تسجيل الدخول/التسجيل/تغيير الباسورد من نفس الـ IP.
// قبل كده مفيش أي حد، فكان ممكن حد يجرب كلمات مرور بلا نهاية.
// المحاولات الناجحة مش بتتحسب (skipSuccessfulRequests)، فالمستخدم
// العادي مش هيتقفل لمجرد إنه سجل دخول كذا مرة.
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // ربع ساعة
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: {
        success: false,
        message: 'محاولات كثيرة من نفس الجهاز، جرب تاني بعد ربع ساعة'
    }
});

// حد عام على كل مسارات الـ API (مش بس الدخول والتسجيل).
// قبل كده مسارات القوايم كانت من غير أي حد، فأي حد داخل يقدر يسحب كل
// الاستمارات بسرعة. الحد ده مش بيأثر على الاستخدام العادي:
// الصفحة بتعمل طلب أو اتنين، و٦٠٠ طلب في الربع ساعة رقم كبير جدًا
// لمستخدم حقيقي، لكنه بيوقف السحب الآلي.
// لو حبيت تغيّره: API_RATE_LIMIT_MAX في متغيرات البيئة.
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.API_RATE_LIMIT_MAX) || 600,
    standardHeaders: true,
    legacyHeaders: false,
    // طلبات الـ preflight بتتكرر مع كل نداء، مش محتاجة تتحسب
    skip: (req) => req.method === 'OPTIONS',
    message: {
        success: false,
        message: 'طلبات كثيرة من نفس الجهاز، جرب تاني بعد شوية'
    }
});

module.exports = { authLimiter, apiLimiter };
