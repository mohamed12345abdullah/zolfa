const asyncHandler = require('../utils/asyncHandler');
const { createExternalToken } = require('../utils/externalToken.utils');

const generateToken = asyncHandler(async (req, res) => {
    const { token, expiresAt, expiresInMinutes } = createExternalToken(
        req.user._id,
        req.body?.durationMinutes
    );

    res.status(200).json({
        success: true,
        token,
        expiresAt,
        expiresInMinutes
    });
});

module.exports = { generateToken };
