const express = require('express');
const { auth } = require('../middlewares/jwt');
const checkRole = require('../middlewares/checkRole');
const externalServicesController = require('../controllers/externalServices.controller');

const router = express.Router();

router.post(
    '/token',
    auth,
    checkRole('admin', 'manager'),
    externalServicesController.generateToken
);

module.exports = router;
