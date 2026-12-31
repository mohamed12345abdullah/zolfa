const crypto = require('crypto');
const { generateToken } = require('../middlewares/jwt');
const AppError = require('./AppError');

const MIN_DURATION_MINUTES = 1;
const MAX_DURATION_MINUTES = 30;
const EXTERNAL_PERMISSIONS = Object.freeze([
    'add_user',
    'read_users',
    'recommend_users',
    'full_access'
]);

const isValidExternalPermissions = (permissions) => {
    if (
        !Array.isArray(permissions) ||
        permissions.length === 0 ||
        permissions.some((permission) => !EXTERNAL_PERMISSIONS.includes(permission)) ||
        new Set(permissions).size !== permissions.length
    ) {
        return false;
    }

    return !permissions.includes('full_access') || permissions.length === 1;
};

const validateExternalPermissions = (permissions) => {
    if (!isValidExternalPermissions(permissions)) {
        throw new AppError(
            'الصلاحيات يجب أن تكون قائمة صالحة، ولا يمكن دمج full_access مع صلاحيات أخرى',
            400
        );
    }
    return permissions;
};

const createExternalToken = (userId, expiresInMinutes, permissions) => {
    if (
        !Number.isInteger(expiresInMinutes) ||
        expiresInMinutes < MIN_DURATION_MINUTES ||
        expiresInMinutes > MAX_DURATION_MINUTES
    ) {
        throw new AppError('مدة الصلاحية يجب أن تكون رقماً صحيحاً بين 1 و30 دقيقة', 400);
    }

    const validatedPermissions = validateExternalPermissions(permissions);
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + expiresInMinutes * 60;
    const token = generateToken({
        id: String(userId),
        type: 'external_service',
        permissions: validatedPermissions,
        jti: crypto.randomBytes(16).toString('hex'),
        iat: issuedAt,
        exp: expiresAt
    });

    return {
        token,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        expiresInMinutes,
        permissions: validatedPermissions
    };
};

module.exports = {
    createExternalToken,
    EXTERNAL_PERMISSIONS,
    isValidExternalPermissions,
    validateExternalPermissions,
    MIN_DURATION_MINUTES,
    MAX_DURATION_MINUTES
};
