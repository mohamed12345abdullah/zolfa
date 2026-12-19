const mongoose = require("mongoose");

// ================= تنظيف النصوص قبل التخزين =================
// القاعدة: الاستمارات نص حر (اسم، مدينة، نبذة، ملاحظات...)، وأي حد يقدر
// يكتب فيها أي حاجة. علشان كده بنشيل أي HTML من النص وقت الكتابة نفسها،
// فالداتابيز تفضل نضيفة حتى لو حاجة عرضت القيمة بعدين من غير هروب.
//
// ده مش بديل عن الهروب في الواجهة: الواجهة لسه بتهرب كل قيمة وقت العرض
// (public/js/escape.js)، والاتنين مع بعض علشان البيانات القديمة اللي اتخزنت
// قبل التعديل ده تتعرض كنص برضه.

// وسوم السكربت والستايل باللي جواها (مش بنسيب محتواها كنص)
const SCRIPT_OR_STYLE = /<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
// أي وسم HTML تاني
const ANY_TAG = /<\/?[a-z][^>]*>/gi;
// أي قوسين زاوية فاضلين بعد كده
const LEFT_ANGLES = /[<>]/g;
// محارف تحكم مش المفروض تظهر في نص
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const sanitizeText = (value) => {
  if (typeof value !== "string") return value;

  return value
    .replace(SCRIPT_OR_STYLE, " ")
    .replace(ANY_TAG, " ")
    .replace(LEFT_ANGLES, "")
    .replace(CONTROL_CHARS, "")
    // الوسم بيتشال وبيسيب مسافة مكانه، فبنضغط المسافات المتكررة
    .replace(/[ \t]{2,}/g, " ")
    .trim();
};

// بيلف على كل حقول النص في الـ schema (بما فيها الحقول المتداخلة زي
// basicInfo.name و contactInfo.about) وبيحط دالة التنظيف كـ setter.
// الـ setter بيشتغل مع create و save و كمان مع findByIdAndUpdate،
// فأي مسار كتابة بيمر من الموديل بيتنضف تلقائي.
const sanitizeStringsPlugin = (schema) => {
  schema.eachPath((path, type) => {
    if (type instanceof mongoose.Schema.Types.String) {
      type.set(sanitizeText);
    }
  });
};

module.exports = { sanitizeText, sanitizeStringsPlugin };
