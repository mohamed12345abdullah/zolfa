// ================= إخفاء البيانات الحساسة في الاستمارات =================
// القاعدة: المستخدم العادي المسجّل يقدر يشوف استمارات الجنس التاني
// (الولاد يشوفوا البنات، والبنات يشوفوا الولاد)، ومن غير بيانات التواصل
// بس (واتساب / تليجرام / فيسبوك). الأدمن والمراجعين (manager) بيشوفوا كل
// حاجة، وصاحب الاستمارة بيشوف استمارته كاملة زي ما هي.
//
// ملحوظة مهمة (تصحيح): الدين والصحة (religionAndHealth) مش بيانات مخفية.
// صاحب الموقع طلب صراحةً إن بيانات الدين والصحة توصل للطرف التاني،
// واللي يتخفي هو بيانات التواصل بس. الحقول المشيلة بتتشال من الـ JSON
// خالص، مش بتتفضى (يعني الحقل مش موجود أصلاً في الرد).

const PRIVILEGED_ROLES = ["admin", "manager"];

// بيانات التواصل الحساسة جوه contactInfo
const HIDDEN_CONTACT_FIELDS = ["whatsapp", "telegram", "facebook"];

// أقسام كانت بتتشال بالكامل. فاضية دلوقتي: مفيش قسم بيتشال كوحدة،
// والدين والصحة بقوا ظاهرين للطرف التاني. القايمة سايبينها موجودة
// علشان لو احتجنا نرجع نخفي قسم تاني بسهولة، والكود اللي بيقراها شغال.
const HIDDEN_SECTIONS = [];

// الاستمارة بتتعرف بشكلها: عندها basicInfo مع religionAndHealth أو
// contactInfo. الكائنات التانية (زي المستخدم نفسه) مش بتتأثر.
const isFormObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  "basicInfo" in value &&
  ("contactInfo" in value || "religionAndHealth" in value);

const isPrivileged = (viewer) =>
  Boolean(viewer && PRIVILEGED_ROLES.includes(viewer.role));

const toIdString = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value.toHexString === "function") return value.toHexString();
  if (value._id) return toIdString(value._id);
  return String(value);
};

// هل اللي بيشوف الرد هو صاحب الاستمارة؟
const ownsForm = (viewer, form) => {
  if (!viewer || !viewer.profileRef || !form) return false;
  const ownerProfileId = toIdString(viewer.profileRef);
  const formId = toIdString(form._id);
  return Boolean(ownerProfileId && formId && ownerProfileId === formId);
};

// نسخة من الاستمارة من غير الحقول الحساسة
const stripSensitiveFields = (form) => {
  const copy = { ...form };

  HIDDEN_SECTIONS.forEach((section) => {
    delete copy[section];
  });

  if (copy.contactInfo && typeof copy.contactInfo === "object") {
    const contactInfo = { ...copy.contactInfo };
    HIDDEN_CONTACT_FIELDS.forEach((field) => {
      delete contactInfo[field];
    });
    copy.contactInfo = contactInfo;
  }

  return copy;
};

const toPlainValue = (value) => {
  if (value && typeof value.toObject === "function") {
    // مستند Mongoose: بنحوّله object عادي قبل ما نلف عليه
    return value.toObject({ getters: false, virtuals: false, depopulate: false });
  }
  return value;
};

const walk = (value, viewer, seen, includeContactInfo) => {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  // ObjectId وأي نوع BSON تاني: بنسيبهم زي ما هم، JSON.stringify بيتصرف معاهم
  if (value._bsontype) return value;

  if (Array.isArray(value)) {
    return value.map((item) => walk(item, viewer, seen, includeContactInfo));
  }

  const plain = toPlainValue(value);
  if (plain !== value) {
    return walk(plain, viewer, seen, includeContactInfo);
  }

  if (seen.has(plain)) return plain;
  seen.add(plain);

  const source = isFormObject(plain) && !includeContactInfo && !ownsForm(viewer, plain)
    ? stripSensitiveFields(plain)
    : plain;

  const result = {};
  Object.entries(source).forEach(([key, child]) => {
    result[key] = walk(child, viewer, seen, includeContactInfo);
  });
  return result;
};

// بتاخد جسم الرد زي ما هو، وبترجّع نسخة آمنة حسب اللي بيشوف
const redactPayload = (payload, viewer, { includeContactInfo = false } = {}) => {
  if (isPrivileged(viewer)) return payload;
  if (payload === null || typeof payload !== "object") return payload;
  return walk(payload, viewer, new WeakSet(), includeContactInfo);
};

module.exports = {
  PRIVILEGED_ROLES,
  HIDDEN_CONTACT_FIELDS,
  HIDDEN_SECTIONS,
  isPrivileged,
  isFormObject,
  ownsForm,
  redactPayload
};
