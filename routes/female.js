const express = require('express');
const router = express.Router();
const femaleController = require('../controllers/femaleController');
const { auth } = require('../middlewares/jwt');

// كل مسارات استمارة البنت لازم يكون معاها توكن.
// قبل كده كان مسموح لأي حد من غير تسجيل دخول يقرأ أي استمارة،
// ويعدّل أو يحذف أي استمارة لو عرف الـ id بتاعها.
router.post('/', auth, femaleController.addFemaleForm);
router.get('/', auth, femaleController.getFemaleForms);
router.get('/:id', auth, femaleController.getFemaleForm);
router.put('/:id', auth, femaleController.editFemaleForm);
router.delete('/:id', auth, femaleController.deleteFemaleForm);

module.exports = router;
