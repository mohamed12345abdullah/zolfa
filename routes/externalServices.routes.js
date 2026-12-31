const express = require('express');
const { auth } = require('../middlewares/jwt');
const checkRole = require('../middlewares/checkRole');
const { authLimiter } = require('../middlewares/rateLimit');
const authController = require('../controllers/authController');
const userController = require('../controllers/userController');
const externalServicesController = require('../controllers/externalServices.controller');
const requireExternalPermission = require('../middlewares/requireExternalPermission.middleware');

const router = express.Router();

router.post(
    '/token',
    auth,
    checkRole('admin', 'manager'),
    externalServicesController.generateToken
);

router.post(
    '/users',
    requireExternalPermission('add_user'),
    authLimiter,
    authController.register
);
router.get(
    '/users/:status/:page',
    requireExternalPermission('read_users'),
    externalServicesController.getUsers
);
router.get(
    '/users/:id',
    requireExternalPermission('read_users'),
    userController.getUserById
);
router.get(
    '/recommendations/:userId',
    requireExternalPermission('recommend_users'),
    externalServicesController.getRecommendations
);

module.exports = router;
