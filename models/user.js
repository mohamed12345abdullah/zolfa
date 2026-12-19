const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { sanitizeText } = require("../utils/sanitize");



const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'name is required'],
        minlength: [3, 'name must be at least 3 characters long'],
        trim: true
    },
    email: {
        type: String,
        required: [false, 'email is required'],
        unique: true,
        trim: true,
        sparse: true,
        match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email is invalid']
    },

    password: {
        type: String,
        minlength: [8, 'password must be at least 8 characters long'],
        required: [true, 'password is required'],
        // الهاش بتاع كلمة المرور مش بيرجع مع أي استعلام بالافتراضي،
        // فالـ API مش هيسرّبه بالغلط في أي response.
        // أي مكان محتاج كلمة المرور (تسجيل الدخول مثلاً) لازم يطلبها
        // صريح بـ .select('+password')
        select: false
    },
    role: {
        type: String,
        enum: ['user', 'manager', 'admin'],
        default: 'user'
    },
    // العمر اللي بيتجمع في فورم التسجيل. الاستمارة فيها تاريخ الميلاد
    // (وهو الأدق)، والحقل ده بيسجل العمر وقت التسجيل بس.
    age: {
        type: Number,
        min: [18, 'العمر لازم يكون 18 سنة أو أكتر'],
        max: [100, 'العمر لازم يكون 100 سنة أو أقل'],
        validate: {
            validator: (value) => value === undefined || value === null || Number.isInteger(value),
            message: 'العمر لازم يكون رقم صحيح'
        }
    },
    phone:{
        type: String,
        // التليفون مش إلزامي: حساب جوجل بيبدأ من غير تليفون،
        // والتليفون بيتضاف بعدين من صفحة الإعدادات
        required: false,
        unique: true,
        // sparse علشان أكتر من مستخدم من غير تليفون ميتعارضوش
        // على نفس قيمة unique
        sparse: true,
        trim: true,
        match: [/^01[0-9]{9}$/, 'phone is invalid']
    },
    // توكن الدخول بيتخزن في الداتابيز علشان نعرف نبطله، بس مش بيرجع مع
    // أي استعلام بالافتراضي — نفس طريقة الهاش بتاع كلمة المرور.
    // قبل كده كان بيرجع جوه أي response فيه بيانات المستخدم
    // (زي /api/auth/profile)، وأي حد يشوف الرد بياخد جلسة كاملة.
    // أي كود سيرفر محتاج التوكن ده لازم يطلبه صريح بـ .select('+authToken')
    authToken: {
        type: String,
        select: false
    },
    profileRef:{
        type: mongoose.Schema.Types.ObjectId,
        refPath: 'profileModel'
    },
    profileModel:{
        type: String,
        enum: ['Male', 'Female', 'Manager', 'Admin'],
        default:null
    },
    history:{
        type: Array,
        default: []
    },
    resetPasswordTokenUsed: {
        type: Boolean,
        default: false
    },
    googleId: {
        type: String,
        unique: true,
        sparse: true
    },
    avatar: {
        type: String
    },
    suggestedMatches: [
        {
          person:{
            type: mongoose.Schema.Types.ObjectId,
            ref: function() {
              return this.profileModel === 'Male' ? 'Female' : 'Male';
            }
          },
          matchedAt: {
            type: Date,
            default: Date.now
          },
          status: {
            type: String,
            enum: ['pending', 'accepted', 'rejected'],
            default: 'pending'
          }
        }
    ],

    status: {
        type: String,
        default: "pending",
        enum: ["pending", "approved", "rejected"]
    },
    paid: {
        type: Boolean,
        default: false
    },
    requestsSent:[
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Request"
      }
    ],
    requestsReceived: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Request"
      }
    ]
    

}, {
    timestamps: true
});




function normalizePhone(input) {
  if (!input) return null;

  // 1. شيل أي حاجة مش رقم
  let phone = input.replace(/\D/g, "");

  // ======================
  // 🇪🇬 مصر
  // ======================
  if (phone.startsWith("20")) {
    phone = "0" + phone.slice(2);
  }

  if (phone.startsWith("1") && phone.length === 10) {
    phone = "0" + phone;
  }

  // تحقق مصري
  if (/^01[0-25][0-9]{8}$/.test(phone)) {
    return phone;
  }

  // ======================
  // 🇸🇦 السعودية
  // ======================
  if (phone.startsWith("966")) {
    phone = "0" + phone.slice(3);
  }

  if (phone.startsWith("5") && phone.length === 9) {
    phone = "0" + phone;
  }

  // تحقق سعودي
  if (/^05[0-9]{8}$/.test(phone)) {
    return phone;
  }

  // ❌ لو مش مطابق لأي دولة
  return null;
}


// // حذف الـ index القديم عند تشغيل التطبيق
// userSchema.pre('save', async function() {
//     try {
//         await this.collection.dropIndex('email_1');
//     } catch (error) {
//         // تجاهل الخطأ إذا لم يكن الـ index موجوداً
//     }
// });

userSchema.pre("save", async function (next) {
    
  //await this.collection.dropIndex('email_1');
  if (this.phone) {
    this.phone = normalizePhone(this.phone);
  }
  next();
});

// compare password 
userSchema.methods.comparePassword = async function(candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};




// اسم المستخدم نص حر، فبينضف من أي HTML وقت الحفظ
userSchema.path("name").set(sanitizeText);

const User = mongoose.model("User", userSchema);

module.exports = User;

