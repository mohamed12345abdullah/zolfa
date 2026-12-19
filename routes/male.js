

const express = require('express');
const router = express.Router();
const maleController = require('../controllers/maleController');
const {auth} = require('../middlewares/jwt');
const checkRole = require('../middlewares/checkRole');

router.post('/addMaleForm', auth, maleController.addMaleForm);

// قايمة استمارات الرجالة فيها بيانات كل الرجالة، فبقت للأدمن والمدير بس —
// زي /api/users/:status/:page. قبل كده أي مستخدم داخل كان بياخدها كلها،
// ودي كانت كمان الطريقة اللي أي حد يوصل بيها لصفحة الداشبورد.
router.get('/getMaleForms', auth, checkRole('admin', 'manager'), maleController.getMaleForms);

module.exports = router;