const { redactPayload } = require("../utils/profileVisibility");

// نقطة واحدة لإخفاء البيانات الحساسة من الردود. الميدلوير بيلف حول
// res.json، فأي route بيرجّع استمارة (بنت أو ولد) — سواء من مسار
// femaleForms أو maleForms أو users — بيعدي من هنا، ومفيش داعي نكرر
// نفس الشرط في كل controller.
const redactProfiles = (req, res, next) => {
  const originalJson = res.json.bind(res);

  res.json = (body) => {
    // req.user بيتحدد في ميدلوير المصادقة اللي بيشتغل بعدنا، فبنقراه وقت
    // الرد مش وقت تسجيل الميدلوير. res.locals.profileViewer بتتحط في
    // تسجيل الدخول لأن الرد ده بيخص المستخدم نفسه (وقتها req.user لسه فاضي)
    const viewer = req.user || res.locals.profileViewer || null;
    return originalJson(redactPayload(body, viewer, {
      includeContactInfo: res.locals.includeExternalProfileContacts === true
    }));
  };

  next();
};

module.exports = redactProfiles;
