const express = require('express');
const router = express.Router();
const { auth } = require('../middlewares/jwt');
const authController = require('../controllers/authController');
const passport = require('passport');
const { generateToken } = require('../middlewares/jwt');
const checkRole = require('../middlewares/checkRole');
const { authLimiter } = require('../middlewares/rateLimit');


// مسارات الحساب بتتحمي بـ rate limit علشان محدش يجرب كلمات مرور بلا نهاية
router.post('/register', authLimiter, authController.register);



router.post('/login', authLimiter, authController.login);
router.get('/verify-email/:token', authController.verifyEmail);

// مثال على route محمي
router.get('/profile', auth, (req, res) => {
    res.json({
        success: true,
        user: req.user
    });
});

router.get('/verifyToken', auth, authController.verifyToken);


router.post('/requestChangePassword', authLimiter, authController.requestChangePassword);

router.get('/verifyChangePassword', authController.verifyChangePassword);

router.post('/changePassword', authLimiter, authController.changePassword);

// ================= Google OAuth (معطّل مؤقتاً) =================
// Google login اتقفل بشكل مقصود، والسبب:
// - الكولباك كان بيعمل redirect لـ /profile?token=<JWT>&user=<كل بيانات المستخدم>،
//   والتوكن في الـ URL بيتسجل في هيستوري المتصفح وفي لوجات السيرفر والبروكسي،
//   وأي حد يشوف الرابط يبقى معاه جلسة كاملة للمستخدم.
// - ومفيش زرار "الدخول بجوجل" في الواجهة أصلاً، فالميزة مش مستخدمة من أي حد.
//
// علشان نرجّعها بشكل آمن:
// 1) الكولباك ميرجعش التوكن في الـ URL خالص.
// 2) الكولباك يعمل كود قصير المدة (one-time code) مخزّن في الداتابيز،
//    والصفحة تبادله بتوكن عن طريق POST على /api/auth/google/exchange.
// 3) استراتيجية passport اتظبطت بالفعل (شوف passport.js).
//
// router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
//
// router.get('/google/callback',
//   passport.authenticate('google', { session: false, failureRedirect: '/' }),
//   (req, res) => {
//     const token = generateToken({ id: req.user._id });
//     const user = req.user;
//     res.redirect(`https://zolfa.vercel.app/profile?token=${token}&user=${encodeURIComponent(JSON.stringify(user))}`);
//   }
// );

module.exports = router; 