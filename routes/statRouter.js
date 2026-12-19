
const express = require('express');
const router = express.Router();

const controller = require('../controllers/statController');
const { auth } = require('../middlewares/jwt');
const checkRole = require('../middlewares/checkRole');

// إحصائيات الموقع فيها أرقام المستخدمين وقائمة الأدمن بإيميلاتهم وتليفوناتهم،
// فمينفعش تكون مفتوحة. بقت محتاجة تسجيل دخول ودور أدمن أو مدير.
router.use(auth);

router.get('/', checkRole('admin', 'manager'), controller.getStatistics);

module.exports = router;
