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

module.exports = { authLimiter };
