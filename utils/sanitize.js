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
const SENSITIVE_PATH = /password|token|secret|credential|private.?key/i;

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

const sanitizeStringsPlugin = (schema) => {
  schema.eachPath((path, type) => {
    if (SENSITIVE_PATH.test(path)) return;

    if (type instanceof mongoose.Schema.Types.String) {
      type.set(sanitizeText);
      return;
    }

    if (type instanceof mongoose.Schema.Types.Array) {
      const elementType = type.caster || type.$embeddedSchemaType;
      if (elementType instanceof mongoose.Schema.Types.String) {
        elementType.set(sanitizeText);
      }
    }

    if (type.schema) {
      sanitizeStringsPlugin(type.schema);
    }
  });
};

module.exports = { sanitizeText, sanitizeStringsPlugin };
