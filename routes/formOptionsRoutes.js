const express = require('express');
const formOptionsController = require('../controllers/formOptionsController');

const router = express.Router();

router.get('/', formOptionsController.getFormOptions);

module.exports = router;
