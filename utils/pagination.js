// ================= تقسيم القوايم لصفحات =================
// القوايم كانت بترجع كل السجلات في رد واحد (75 استمارة مثلًا).
// دلوقتي كل قايمة بتاخد ?page= و ?limit= وبترجع صفحة واحدة مع بيانات
// التقسيم، والواجهة بتطلب الصفحات اللي محتاجاها.

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const toPositiveInt = (value, fallback) => {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const readPagination = (query = {}) => {
  const page = toPositiveInt(query.page, 1);
  // limit بيتحدد بحد أقصى علشان محدش يطلب كل الداتابيز في طلب واحد
  const limit = Math.min(MAX_LIMIT, toPositiveInt(query.limit, DEFAULT_LIMIT));
  return { page, limit, skip: (page - 1) * limit };
};

const paginationMeta = ({ page, limit, skip }, count, total) => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
  hasMore: skip + count < total
});

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, readPagination, paginationMeta };
