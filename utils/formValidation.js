// ================= التحقق من بيانات الاستمارة =================
// التحقق الأساسي في الـ schema (models/male.js و models/female.js)،
// والملف ده بيجمّع الحاجتين اللي الـ controllers محتاجينها:
//
// 1) رفض تاريخ ميلاد في المستقبل قبل ما نوصل للداتابيز. لازم كده لأن
//    التعديل بيستخدم findByIdAndUpdate اللي مش بيشغّل الـ validators
//    بالافتراضي، فنتأكد بنفسنا في كل مسار كتابة.
// 2) تحويل ValidationError بتاع Mongoose لخطأ 400 برسالة عربية مفهومة،
//    بدل ما يطلع 500 والرسالة التقنية بتاعة Mongoose.

const AppError = require('./AppError');

const FUTURE_BIRTH_DATE_MESSAGE = 'تاريخ الميلاد لا يمكن أن يكون في المستقبل';

const isFutureDate = (value) => {
    const date = new Date(value);
    return !Number.isNaN(date.getTime()) && date.getTime() > Date.now();
};

// بترمي 400 لو تاريخ الميلاد في الطلب في المستقبل
const assertBirthDateNotFuture = (payload) => {
    const birthDate = payload && payload.basicInfo ? payload.basicInfo.birthDate : undefined;
    if (birthDate === undefined || birthDate === null || birthDate === '') return;
    if (isFutureDate(birthDate)) {
        throw new AppError(FUTURE_BIRTH_DATE_MESSAGE, 400);
    }
};

// بتحوّل ValidationError لأخطاء 400 برسالة عربية واضحة
const toFormError = (error) => {
    if (error && error.name === 'ValidationError') {
        const first = Object.values(error.errors || {})[0];
        const message = first && first.message ? first.message : 'البيانات غير صالحة';
        return new AppError(message, 400);
    }
    if (error && error.name === 'CastError') {
        return new AppError('قيمة غير صالحة في البيانات المرسلة', 400);
    }
    return error;
};

module.exports = {
    FUTURE_BIRTH_DATE_MESSAGE,
    isFutureDate,
    assertBirthDateNotFuture,
    toFormError
};
