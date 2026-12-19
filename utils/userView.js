// ================= إخفاء بيانات الحساب (الإيميل والتليفون) =================
// الاستمارة فيها بيانات التواصل اللي المستخدم اختار يعرضها، لكن الإيميل
// والتليفون بتوع الحساب نفسه حاجة تانية: مش جزء من الاستمارة، وكانوا
// بيرجعوا مع أي رد فيه بيانات مستخدم.
//
// القاعدة: الإيميل والتليفون بيتشالوا من الرد لأي حد غير:
//   - صاحب الحساب نفسه
//   - الأدمن أو المدير
// والباقي بياخد نفس بيانات الاستمارة من غيرهم.

const PRIVILEGED_ROLES = ["admin", "manager"];
const ACCOUNT_CONTACT_FIELDS = ["email", "phone"];

const isPrivileged = (viewer) =>
  Boolean(viewer && PRIVILEGED_ROLES.includes(viewer.role));

const isOwner = (viewer, id) =>
  Boolean(viewer && id && String(viewer._id) === String(id));

// مستند Mongoose أو object عادي — الاتنين بنشتغل بيهم
const toPlain = (value) =>
  value && typeof value.toObject === "function" ? value.toObject() : value;

const hideAccountContacts = (user, viewer) => {
  const plain = toPlain(user);
  if (!plain || typeof plain !== "object") return plain;

  // الأدمن والمدير وصاحب الحساب بيشوفوا كل حاجة
  if (isPrivileged(viewer) || isOwner(viewer, plain._id)) return plain;

  ACCOUNT_CONTACT_FIELDS.forEach((field) => {
    delete plain[field];
  });
  return plain;
};

const hideAccountContactsInList = (users, viewer) =>
  Array.isArray(users)
    ? users.map((user) => hideAccountContacts(user, viewer))
    : users;

module.exports = {
  PRIVILEGED_ROLES,
  ACCOUNT_CONTACT_FIELDS,
  isPrivileged,
  isOwner,
  hideAccountContacts,
  hideAccountContactsInList
};
