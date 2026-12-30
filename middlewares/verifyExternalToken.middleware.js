const AppError = require('../utils/AppError');
const { verifyToken } = require('./jwt');

const verifyExternalToken = (req, res, next) => {
    try {
        const authorization = req.headers.authorization || '';
        const match = authorization.match(/^Bearer\s+(\S+)$/i);

        if (!match) {
            throw new AppError('يرجى تقديم توكن خدمة خارجية صالح', 401);
        }

        const decoded = verifyToken(match[1]);
        if (
            !decoded ||
            decoded.type !== 'external_service' ||
            typeof decoded.jti !== 'string' ||
            !decoded.jti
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
