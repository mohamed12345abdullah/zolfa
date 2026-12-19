const { connectDB } = require("../utils/connectMongoose");
const Logger = require("../utils/logger");

// ميدلوير بيتحط على /api بس. بيستنى اتصال الداتابيز المشترك قبل ما الطلب
// يدخل على أي route، فمفيش استعلام بيتبعت قبل ما الاتصال يبقى جاهز.
// لو الاتصال فشل فعلاً بيرجّع 503 نضيف، بدل ما الطلب يفشل بـ 500 من جوه
// Mongoose بعد ما يستنى الـ buffering ١٠ ثواني.
const requireDatabase = async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (error) {
    Logger.error("Database unavailable, API request rejected", {
      path: req.path,
      method: req.method,
      error: error.message
    });

    return res.status(503).json({
      success: false,
      code: "DATABASE_UNAVAILABLE",
      message: "الخدمة غير متاحة مؤقتاً، جرّب تاني بعد شوية"
    });
  }
};

module.exports = requireDatabase;
