const mongoose = require("mongoose");
const logger = require("./logger");

// ================= اتصال واحد مشترك بقاعدة البيانات =================
// الاتصال بيتفتح مرة واحدة بس، وبيتعاد استخدامه في كل الطلبات، ومش بيتقفل.
// connectDB() بترجّع نفس الـ promise المحفوظ في الكاش، فأول طلب بعد أي
// cold start بيستنى لحد ما الاتصال يبقى جاهز بدل ما يسأل الداتابيز قبل ما
// تقوم (ده اللي كان بيرجّع 500 "Operation ... buffering timed out").
//
// ملحوظة مهمة: الكاش متخزن على global مش على مستوى الموديول بس، علشان في
// السيرفرلس (Vercel / Netlify) الموديول ممكن يتحمّل أكتر من مرة على نفس
// الـ process، وعايزين نفس الاتصال يتعاد استخدامه مش يتفتح واحد جديد كل مرة.

const DEFAULT_SERVER_SELECTION_TIMEOUT_MS = 5000;
const DEFAULT_MAX_POOL_SIZE = 10;

const readPositiveNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const serverSelectionTimeoutMS = readPositiveNumber(
  process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS,
  DEFAULT_SERVER_SELECTION_TIMEOUT_MS
);
const maxPoolSize = readPositiveNumber(process.env.MONGO_MAX_POOL_SIZE, DEFAULT_MAX_POOL_SIZE);

const cache = global.__zolfaMongoConnection || (global.__zolfaMongoConnection = { promise: null });

// المستمعين بيتضافوا مرة واحدة بس. قبل كده كانوا بيتضافوا مع كل نداء
// لـ connectDB، فكل محاولة كانت بتسيب مستمعين جداد على نفس الاتصال.
const attachConnectionListeners = () => {
  if (mongoose.connection.__zolfaListenersAttached) return;
  mongoose.connection.__zolfaListenersAttached = true;

  mongoose.connection.on("connected", () => {
    logger.info("MongoDB Connected");
  });

  mongoose.connection.on("error", (err) => {
    logger.error(`MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on("disconnected", () => {
    logger.warn("MongoDB Disconnected");
  });
};

// بترجّع promise واحد للاتصال. أي طلب بيستدعيها بيستنى نفس المحاولة،
// ومفيش محاولة جديدة بتتفتح طول ما فيه محاولة شغالة.
const connectDB = () => {
  if (!process.env.MONGODB_URI) {
    return Promise.reject(new Error("MONGODB_URI مش مضبوط في متغيرات البيئة"));
  }

  // الاتصال قايم خلاص: مفيش أي حاجة نعملها
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose.connection);
  }

  // فيه محاولة شغالة بالفعل: كل الطلبات تستنى نفس المحاولة
  if (cache.promise) {
    return cache.promise;
  }

  attachConnectionListeners();
  logger.info("MongoDB connection attempt started");

  cache.promise = mongoose
    .connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS,
      maxPoolSize
    })
    .then((mongooseInstance) => {
      logger.info("MongoDB Connected");
      return mongooseInstance;
    })
    .catch((error) => {
      // بنفضّي الكاش علشان الطلب اللي بعده يحاول يتصل من جديد،
      // بدل ما يفضل مربوط بفشل قديم وميفضلش يحاول تاني أبداً
      cache.promise = null;
      throw error;
    });

  return cache.promise;
};

module.exports = {
  connectDB
};
