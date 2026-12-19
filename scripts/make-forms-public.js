// ================= ترحيل مرة واحدة: كل الاستمارات تبقى ظاهرة =================
// الاستمارات القديمة اتخزنت وفيها public: false (كان ده الافتراضي)،
// فصاحب الموقع مش شايف غير شوية استمارات في صفحة التصفح. السويتش بقى
// معناه "إخفاء" والافتراضي بقى الظهور، فالسكربت ده بيحط public: true
// على كل الاستمارات الموجودة مرة واحدة.
//
// التشغيل:
//   node scripts/make-forms-public.js --dry-run   // بيعد بس من غير تعديل
//   node scripts/make-forms-public.js             // بينفّذ التعديل
//
// بيقرا نفس MONGODB_URI اللي التطبيق بيقراه (من .env أو من متغيرات البيئة).
// آمن إنه يتشغل أكتر من مرة: بيعدّل اللي قيمته مش true بس.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Male = require('../models/male');
const Female = require('../models/female');

const dryRun = process.argv.includes('--dry-run');

const run = async () => {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI مش مضبوط. حطه في .env أو في متغيرات البيئة.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('متصل بقاعدة البيانات');

  const filter = { public: { $ne: true } };

  for (const [label, Model] of [['الولاد', Male], ['البنات', Female]]) {
    const total = await Model.countDocuments({});
    const pending = await Model.countDocuments(filter);

    if (dryRun) {
      console.log(`${label}: إجمالي ${total} استمارة، محتاجة تعديل ${pending} (dry run، مفيش تعديل)`);
      continue;
    }

    const result = await Model.updateMany(filter, { $set: { public: true } });
    console.log(`${label}: إجمالي ${total} استمارة، اتعدل ${result.modifiedCount}، الباقي كان ظاهر بالفعل`);
  }

  await mongoose.disconnect();
  console.log(dryRun ? 'خلصت (dry run)' : 'خلص الترحيل');
};

run().catch(async (error) => {
  console.error('فشل الترحيل:', error.message);
  try { await mongoose.disconnect(); } catch (_) { /* ignore */ }
  process.exit(1);
});
