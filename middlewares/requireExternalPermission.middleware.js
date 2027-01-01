const AppError = require('../utils/AppError');
const {
    EXTERNAL_PERMISSIONS
} = require('../utils/externalToken.utils');
const verifyExternalToken = require('./verifyExternalToken.middleware');

const requireExternalPermission = (requiredPermission) => {
    if (!EXTERNAL_PERMISSIONS.includes(requiredPermission)) {
        throw new TypeError(`Unknown external service permission: ${requiredPermission}`);
    }

    return (req, res, next) => {
        verifyExternalToken(req, res, (error) => {
            if (error) {
                return next(error);
            }

            const permissions = req.externalService.permissions;
            if (
                permissions.includes('full_access') ||
                permissions.includes(requiredPermission)
            ) {
                if (requiredPermission === 'read_users') {
                    res.locals.includeExternalProfileContacts = true;
                }
                return next();
            }

            return next(new AppError('غير مصرح للتوكن بتنفيذ هذه العملية', 403));
        });
    };
};

module.exports = requireExternalPermission;
