const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const User = require('../models/user');
const { createExternalToken } = require('../utils/externalToken.utils');

const generateToken = asyncHandler(async (req, res) => {
    const { token, expiresAt, expiresInMinutes, permissions } = createExternalToken(
        req.user._id,
        req.body?.expiresInMinutes,
        req.body?.permissions
    );

    res.status(200).json({
        success: true,
        token,
        expiresAt,
        expiresInMinutes,
        permissions
    });
});

const getUsers = asyncHandler(async (req, res) => {
    const { status, page } = req.params;
    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const limit = 10;
    const filter = { role: 'user' };
    if (status !== 'all') filter.status = status;

    const [users, numberOfUsers] = await Promise.all([
        User.find(filter)
            .select('-password -authToken')
            .populate('profileRef')
            .limit(limit)
            .skip((currentPage - 1) * limit),
        User.countDocuments(filter)
    ]);

    res.status(200).json({
        success: true,
        users,
        numberOfUsers
    });
});

const getUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
        .select('-password -authToken')
        .populate('profileRef');

    if (!user) {
        throw new AppError('user not found', 404);
    }

    res.status(200).json({
        success: true,
        user,
        message: 'user found successfully'
    });
});

const getRecommendations = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.userId)
        .select('profileModel suggestedMatches');

    if (!user) {
        throw new AppError('user not found', 404);
    }

    const recommendationModel = {
        Male: 'Female',
        Female: 'Male'
    }[user.profileModel];
    if (!recommendationModel) {
        throw new AppError('user does not have a profile for recommendations', 400);
    }

    await user.populate({
        path: 'suggestedMatches.person',
        model: recommendationModel
    });

    res.status(200).json({
        success: true,
        recommendations: user.suggestedMatches
    });
});

module.exports = { generateToken, getUsers, getUser, getRecommendations };
