const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('./models/user');
const Logger = require('./utils/logger');

// ==================== Google login ====================
// ملحوظة: مسارات /api/auth/google متعطلة حالياً (شوف routes/authRoutes.js)
// لأن التوكن كان بيرجع في الـ URL بعد الكولباك.
// الاستراتيجية هنا اتظبطت برضه علشان لما نرجّع الميزة تبقى آمنة من الأول:
// 1) كلمة المرور بتتخزن مشفرة (hash) مش نص صريح.
// 2) مفيش رقم تليفون وهمي مشترك بين كل مستخدمين جوجل — التليفون بقى
//    اختياري في الموديل، وحساب جوجل بيبدأ من غيره.
// 3) لو المستخدم عنده حساب بنفس الإيميل، بنربط حساب جوجل بيه بدل ما نعمل حساب جديد.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(new GoogleStrategy({
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: `${process.env.BASE_URL}/api/auth/google/callback`
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
        const name = profile.displayName;
        const avatar = profile.photos && profile.photos[0] ? profile.photos[0].value : undefined;
        const googleId = profile.id;

        if (!email) {
          return done(new Error('حساب جوجل ده ملوش إيميل متاح'), null);
        }

        let user = await User.findOne({ email });

        if (!user) {
          // كلمة مرور عشوائية مشفرة: المستخدم مش هيعرفها ومش هيستخدمها،
          // بس الحقل مطلوب في الموديل فمينفعش يبقى فاضي
          const randomPassword = crypto.randomBytes(32).toString('hex');

          user = await User.create({
            name,
            email,
            googleId,
            avatar,
            password: bcrypt.hashSync(randomPassword, 10)
            // ملحوظة: مفيش phone هنا. التليفون بيتضاف بعدين من صفحة الإعدادات
          });
        } else {
          user.googleId = googleId;
          user.avatar = avatar;
          await user.save();
        }

        return done(null, user);
      } catch (err) {
        Logger.error('Google OAuth error', { message: err.message });
        return done(err, null);
      }
    }
  ));
} else {
  // من غير مفاتيح جوجل، مينفعش نعمل الاستراتيجية أصلاً
  // (كانت بتكسر تشغيل السيرفر لو المتغيرات مش موجودة)
  Logger.warn('Google OAuth مش مضبوط: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET مش موجودين');
}

module.exports = passport;
