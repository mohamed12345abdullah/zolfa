const crypto = require('crypto');
const { generateToken } = require('../middlewares/jwt');
const AppError = require('./AppError');

const MIN_DURATION_MINUTES = 1;
const MAX_DURATION_MINUTES = 30;

const createExternalToken = (userId, durationMinutes) => {
    if (
        !Number.isInteger(durationMinutes) ||
        durationMinutes < MIN_DURATION_MINUTES ||
        durationMinutes > MAX_DURATION_MINUTES
    ) {
        throw new AppError('مدة الصلاحية يجب أن تكون رقماً صحيحاً بين 1 و30 دقيقة', 400);
    }

    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + durationMinutes * 60;
    const token = generateToken({
        id: String(userId),
        type: 'external_service',
        jti: crypto.randomBytes(16).toString('hex'),
        iat: issuedAt,
        exp: expiresAt
    });

    return {
        token,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        expiresInMinutes: durationMinutes
    };
};

module.exports = {
    createExternalToken,
    MIN_DURATION_MINUTES,
    MAX_DURATION_MINUTES
};
