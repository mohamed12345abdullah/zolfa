const AppError = require('../utils/AppError');
const { verifyToken } = require('./jwt');
const {
    isValidExternalPermissions,
    MIN_DURATION_MINUTES,
    MAX_DURATION_MINUTES
} = require('../utils/externalToken.utils');

const verifyExternalToken = (req, res, next) => {
    try {
        const authorization = req.headers.authorization || '';
        const match = authorization.match(/^Bearer\s+(\S+)$/i);

        if (!match) {
            throw new AppError('يرجى تقديم توكن خدمة خارجية صالح', 401);
        }

        const decoded = verifyToken(match[1]);
        const lifetimeSeconds = decoded && decoded.exp - decoded.iat;
        if (
            !decoded ||
            decoded.type !== 'external_service' ||
            typeof decoded.jti !== 'string' ||
            !decoded.jti ||
            !Number.isInteger(decoded.iat) ||
            !Number.isInteger(decoded.exp) ||
            decoded.iat > Math.floor(Date.now() / 1000) ||
            lifetimeSeconds < MIN_DURATION_MINUTES * 60 ||
            lifetimeSeconds > MAX_DURATION_MINUTES * 60 ||
            !isValidExternalPermissions(decoded.permissions)
        ) {
            throw new AppError('invalid token', 401);
        }

        req.externalService = decoded;
        next();
    } catch (error) {
        next(error);
    }
};

module.exports = verifyExternalToken;
