const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');
const Logger = require('../utils/logger');
const User = require('../models/user');
const generateToken = (payload,time) => {
    const options={};
    if(typeof time === 'string' && time.trim() !== ''){
        options.expiresIn = time;
    }
    return jwt.sign(
        payload,
        process.env.JWT_SECRET,
        options
    );
};

// ================= توكن تغيير كلمة المرور =================
// توكن تغيير الباسورد ليه سر خاص بيه (CHANGE_PASSWORD_SECRET) ومدة صلاحية
// قصيرة، ومش بيتوقّع بـ JWT_SECRET. كده توكن الجلسة العادي مستحيل يتحسب
// كتوكن تغيير باسورد، والعكس.
const CHANGE_PASSWORD_TOKEN_TTL = '15m';
const CHANGE_PASSWORD_PURPOSE = 'change-password';

const getChangePasswordSecret = () => {
    if (process.env.CHANGE_PASSWORD_SECRET) {
        return process.env.CHANGE_PASSWORD_SECRET;
    }
    // fallback مؤقت لو المتغير مش مضبوط: بنشتق سر مختلف عن JWT_SECRET
    // (الأفضل تحط CHANGE_PASSWORD_SECRET في .env بقيمة عشوائية طويلة)
    if (!process.env.JWT_SECRET) {
        throw new AppError('JWT_SECRET غير مضبوط في متغيرات البيئة', 500);
    }
    return `${process.env.JWT_SECRET}:change-password`;
};

const generateChangePasswordToken = (email) => {
    return jwt.sign(
        { email, purpose: CHANGE_PASSWORD_PURPOSE },
        getChangePasswordSecret(),
        { expiresIn: CHANGE_PASSWORD_TOKEN_TTL }
    );
};

const verifyChangePasswordToken = (token) => {
    if (!token) {
        throw new AppError('invalid token', 401);
    }
    try {
        const decoded = jwt.verify(token, getChangePasswordSecret());
        // لازم يكون معمول لغرض تغيير الباسورد ومعه إيميل،
        // وإلا فهو توكن جلسة أو أي توكن تاني
        if (decoded.purpose !== CHANGE_PASSWORD_PURPOSE || !decoded.email) {
            throw new AppError('invalid token', 401);
        }
        return decoded;
    } catch (error) {
        if (error instanceof AppError) {
            throw error;
        }
        if (error.name === 'TokenExpiredError') {
            throw new AppError("token expired", 401);
        }
        throw new AppError("invalid token", 401);
    }
};

const verifyToken = (token) => {
    try {
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            throw new AppError("token expired", 401);
        }
        if (error.name === 'JsonWebTokenError') {
            throw new AppError("invalid token", 401);
        }
        throw new AppError("invalid token", 401);
    }
};

const auth = async (req, res, next) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        
        if (!token) {
            throw new AppError('يرجى تسجيل الدخول', 401);
        }

        const decoded = verifyToken(token);
        if (decoded.type === 'external_service') {
            throw new AppError('invalid token', 401);
        }

        const user = await User.findOne({ 
            _id: decoded.id,
        });

        if (!user) {
            throw new AppError('user not found', 401);
        }

        // if(user.authToken != token){
        //     throw new AppError('user logged in from another device', 401);
        // }
        req.user = user;
        next();  
    } catch (error) {
        next(error);
    }
};

module.exports = {
    generateToken,
    verifyToken,
    auth,
    generateChangePasswordToken,
    verifyChangePasswordToken
}; 