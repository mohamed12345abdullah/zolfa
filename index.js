// Environment and core dependencies
const dotenv = require("dotenv");
dotenv.config();
const express = require("express");
const cors = require("cors");
const path = require("path");
 
// Database and utilities
const connectMongoose = require("./utils/connectMongoose");
const Logger = require("./utils/logger");
const passport = require("./passport");
  
// Initialize Express app
const app = express();
const port = process.env.PORT || 3000;
   
// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


app.set('trust proxy', 1);

// CORS مقتصر على دومين الموقع نفسه بس (والبورتات المحلية للتطوير)
// قبل كده كان cors() مفتوح لأي موقع، فأي صفحة تقدر تنادي الـ API بتاعك
const allowedOrigins = (process.env.ALLOWED_ORIGINS || [
  'https://zolfa.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500'
].join(','))
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // الطلبات اللي مش جاية من متصفح (زي curl أو السيرفر نفسه) مش بيبقى معاها Origin
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // مش بنرمي خطأ: بنسيب الطلب يمشي من غير هيدرز CORS، والمتصفح هو اللي بيرفضه
    return callback(null, false);
  }
}));
// هيدرز الأمان على كل رد: CSP، nosniff، ومنع تحميل الصفحات في iframe
const securityHeaders = require("./middlewares/securityHeaders");
app.use(securityHeaders);

app.use(passport.initialize());

// Logging middleware
// بنخفي أي حقل فيه باسورد أو توكن قبل ما يتطبع، لأن اللوج كان بيطبع
// الـ body كامل وكان بيحتوي على كلمة المرور في طلبات التسجيل والدخول
const SENSITIVE_FIELDS = ['password', 'confirmPassword', 'currentPassword', 'newPassword', 'token'];
const redactBody = (body) => {
  if (!body || typeof body !== 'object') return body;
  return Object.fromEntries(
    Object.entries(body).map(([key, value]) =>
      SENSITIVE_FIELDS.includes(key) ? [key, '***'] : [key, value]
    )
  );
};

app.use((req, res, next) => {
  Logger.info(`${req.method} ${req.path}`, { 
    query: req.query, 
    body: redactBody(req.body), 
    ip: req.ip 
  });
  next();
});

// Import route handlers
const requireDatabase = require("./middlewares/requireDatabase");
const redactProfiles = require("./middlewares/redactProfiles");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const formOptionsRoutes = require("./routes/formOptionsRoutes");
const externalServicesRoutes = require("./routes/externalServices.routes");
const statisticsRouter=require("./routes/statRouter");
    
// Static files
// الصفحات الثابتة بتتقدم قبل أي حاجة ليها علاقة بالداتابيز، فبتفضل سريعة
// وبتشتغل حتى لو الداتابيز واقعة أو لسه بتتصل
app.use("/", express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static("uploads"));

// كل مسارات الـ API بتعدي من هنا الأول: الطلب بيستنى اتصال الداتابيز
// المشترك لحد ما يبقى جاهز، ولو الاتصال فشل فعلاً بيرجع 503 نضيف.
// قبل كده كان أول طلب بعد أي cold start بيسأل الداتابيز قبل ما الاتصال
// يقوم، فيرجع 500 "Operation ... buffering timed out after 10000ms".
app.use("/api", requireDatabase);

// حد عام على كل الـ API: يمنع سحب القوايم بسرعة من غير ما يضايق
// الاستخدام العادي (شوف middlewares/rateLimit.js)
const { apiLimiter } = require("./middlewares/rateLimit");
app.use("/api", apiLimiter);

// نقطة واحدة لإخفاء بيانات التواصل (واتساب / تليجرام / فيسبوك) في الاستمارات
// عن المستخدم العادي، والأدمن والمراجعين وصاحب الاستمارة بيشوفوا كل حاجة.
// الدين والصحة مش مخفيين: الطرف التاني لازم يشوفهم.
// شوف utils/profileVisibility.js
app.use(redactProfiles);

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/form-options", formOptionsRoutes);
app.use("/api/v1/external-services", externalServicesRoutes);
app.use("/api/maleForms", require("./routes/male"));
app.use("/api/femaleForms", require("./routes/female"));
app.use("/api/requests", require("./routes/requestRouter"));
app.use("/api/stat",statisticsRouter);
 
 
// 404 Handler
app.get("*", (req, res) => {
  Logger.info("Root endpoint accessed");
  res.send("not found api");
});
  
const dns = require('dns');

// dns.setDefaultResultOrder('ipv4first');
// Error handling middleware
app.use((err, req, res, next) => {
  // Log error details
  Logger.error("Server Error:", {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    statusCode: err.statusCode || 500,
    body: req.body,
    params: req.params,
    query: req.query
  });

  // Send error response
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || "حدث خطأ في الخادم",
    error: process.env.NODE_ENV === "development" ? err.stack : undefined
  });
});

// Database connection and server startup
// السيرفر بيبدأ يسمع على البورت على طول، والاتصال بقاعدة البيانات بيكمل
// في الخلفية. قبل كده كان app.listen جوه await connectDB، فأي بطء أو
// تعطل في مونجو كان بيخلي الموقع كله (حتى الصفحات الثابتة زي index.html)
// ما يشتغلش أو يرجّع 500.
const server = app.listen(port, () => {
  Logger.info(`  Server is running on port ${port}`);
});

// بنبدأ الاتصال بدري علشان أول طلب يلاقيه جاهز أو شغال،
// لكن مش بنستناه هنا (الصفحات الثابتة مش محتاجاه).
// الاتصال واحد ومشترك ومش بيتقفل، وأي طلب API بيستناه بنفسه في
// middlewares/requireDatabase.js
connectMongoose.connectDB().catch((error) => {
  // مش بنقفل السيرفر: الصفحات الثابتة لازم تفضل شغالة حتى لو الداتابيز وقعت
  Logger.error("MongoDB connection failed, server keeps serving static pages", {
    error: error.message
  });
});

 
module.exports = app;
  

 
     