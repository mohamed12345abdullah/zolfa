#!/usr/bin/env node
// ================= تنضيف بيانات الاستمارات =================
// الجنسية والمدينة بقوا enum في الموديلات، وباقي الحقول اللي ليها enum
// كانت بتتخزن بأي تهجئة. الداتا القديمة فيها قيم كتير مش مطابقة، وده معناه:
//
//   1) فلتر التصفح بيرجع صفر لبعض القيم (مثلاً "مصرى" مش موجودة في الـ enum).
//   2) أي حفظ من صفحة التعديل بيرفض الاستمارة كلها برسالة "الجنسية غير صالحة".
//
// السكربت ده بيقرا القيم المسموحة من الموديلات نفسها (مش من قايمة مكتوبة هنا)،
// وبيصلّح القيم اللي تقدر تتطابق بشكل مؤكد، ويسيب الباقي زي ما هو مع تقرير.
//
// التشغيل:
//   node scripts/normalize-forms.js                  // dry run: بيطبع بس، مش بيكتب
//   node scripts/normalize-forms.js --apply          // بينفّذ التعديل
//   node scripts/normalize-forms.js --out report.json   // بيحفظ التقرير JSON
//   node scripts/normalize-forms.js --from-json users.json   // تجربة على نسخة JSON
//
// --from-json بيقرا نسخة من الـ API (مصفوفة users وفيها profileRef) بدل الداتابيز،
// وبيبقى للقراءة بس — مفيد إنك تجرب قبل ما تلمس أي حاجة.
//
// آمن إنه يتشغل أكتر من مرة: التشغيل التاني مش بيلاقي حاجة يعدّلها.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const fs = require('fs');
const mongoose = require('mongoose');

const Female = require('../models/female');
const Male = require('../models/male');
const User = require('../models/user');
const { isAtLeast18 } = require('../utils/formValidation');

// ------------------------------------------------------------------
// الحجج
// ------------------------------------------------------------------
const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(name);
const flagValue = (name) => {
    const index = argv.indexOf(name);
    if (index === -1) return null;
    const value = argv[index + 1];
    return value && !value.startsWith('--') ? value : null;
};

const APPLY = hasFlag('--apply');
const FROM_JSON = flagValue('--from-json');
const OUT_FILE = flagValue('--out');

const MODELS = [
    { name: 'Female', Model: Female, label: 'البنات' },
    { name: 'Male', Model: Male, label: 'الولاد' }
];

// ------------------------------------------------------------------
// قراءة الـ enums من الموديلات نفسها
// ------------------------------------------------------------------
// بنلف على كل path في الـ schema، وأي path فيه enum (حتى لو [String])
// بيتحسب. كده أي enum جديد يتضاف للموديل بيتغطى تلقائيًا.
const enumFieldsOf = (Model) => {
    const fields = [];
    Model.schema.eachPath((pathName, type) => {
        const options = type.options || {};
        let values = null;

        // Mongoose بيحط قيم الـ enum في enumValues للـ String،
        // و options.enum للـ [String]. بنجرب الاتنين.
        if (Array.isArray(type.enumValues)) {
            values = type.enumValues;
        } else if (Array.isArray(options.enum)) {
            values = options.enum;
        } else if (type.caster && Array.isArray(type.caster.enumValues)) {
            values = type.caster.enumValues;
        } else if (type.caster && type.caster.options && Array.isArray(type.caster.options.enum)) {
            values = type.caster.options.enum;
        }

        if (!values || !values.length) return;

        fields.push({
            path: pathName,
            values,
            isArray: type.instance === 'Array',
            required: Boolean(type.isRequired)
        });
    });
    return fields;
};

// ------------------------------------------------------------------
// توحيد النص للمقارنة
// ------------------------------------------------------------------
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g;
const INVISIBLE = /[\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
const PUNCTUATION = /[.،,;:!?()\[\]{}"'«»؟…]/g;

const collapseSpaces = (value) =>
    String(value).replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();

// مفتاح المقارنة: شيل التشكيل والتطويل، وحّد أ/إ/آ مع ا، وى مع ي،
// وة مع ه، وشيل علامات الترقيم. كله lowercase للحروف اللاتينية.
const normalizeKey = (value) =>
    collapseSpaces(value)
        .replace(ARABIC_MARKS, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ئ/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ة/g, 'ه')
        .replace(PUNCTUATION, ' ')
        .replace(/[\/\\_\-|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

// ------------------------------------------------------------------
// خرائط يدوية للقيم اللي مش هتتطابق لوحدها
// ------------------------------------------------------------------
// [المفتاح بعد التوحيد, القيمة في الـ enum, محتاج مراجعة؟]
// "محتاج مراجعة" معناها إن التحويل فيه اجتهاد (محافظة → عاصمتها، أو اسم
// مركز → المحافظة) فبيتطبع في التقرير بعلامة عشان تشوفه.
const GENDERED_NATIONALITIES = [
    ['مصرية', 'مصري'],
    ['سورية', 'سوري'],
    ['سعودية', 'سعودي'],
    ['فلسطينية', 'فلسطيني'],
    ['أردنية', 'أردني'],
    ['عراقية', 'عراقي'],
    ['يمنية', 'يمني'],
    ['سودانية', 'سوداني'],
    ['ليبية', 'ليبي'],
    ['تونسية', 'تونسي'],
    ['جزائرية', 'جزائري'],
    ['مغربية', 'مغربي'],
    ['لبنانية', 'لبناني'],
    ['إماراتية', 'إماراتي'],
    ['كويتية', 'كويتي'],
    ['قطرية', 'قطري'],
    ['بحرينية', 'بحريني'],
    ['عمانية', 'عماني'],
    ['تركية', 'تركي']
];

const NATIONALITY_ALIASES = {
    Male: [
        ...GENDERED_NATIONALITIES.map(([female, male]) => [female, male, false]),
        ['مصر', 'مصري', false],
        ['م', 'مصري', false],
        ['مصوي', 'مصري', false],
        ['egyptian', 'مصري', false]
    ],
    Female: [
        ...GENDERED_NATIONALITIES.map(([female, male]) => [male, female, false]),
        ['مصر', 'مصرية', false],
        ['م', 'مصرية', false],
        ['مصوي', 'مصرية', false],
        ['egyptian', 'مصرية', false]
    ]
};

const CITY_ALIASES = [
    ['قاهره', 'القاهرة', false],
    ['اسكندريه', 'الإسكندرية', false],
    // محافظات الـ enum مفيهوش اسمها، فبتروح لعاصمتها
    ['الدقهليه', 'المنصورة', true],
    ['الشرقيه', 'الزقازيق', true],
    ['المنوفيه', 'شبين الكوم', true],
    ['القليوبيه', 'بنها', true],
    // مراكز ومدن تابعة
    ['ديروط', 'أسيوط', true],
    ['ابوتيج', 'أسيوط', true],
    ['منفلوط', 'أسيوط', true],
    ['ساحل سليم', 'أسيوط', true],
    ['ملوي', 'المنيا', true],
    ['بني مزار', 'المنيا', true],
    ['العدوه', 'المنيا', true],
    ['دسوق', 'كفر الشيخ', true],
    ['العاشر من رمضان', 'الزقازيق', true]
];

// كلمات بتتقسم عندها المدينة: "محافظة أسيوط / مركز منفلوط" → أسيوط + منفلوط
const CITY_SPLIT_WORDS = /(محافظة|محافظه|مركز|مدينة|مدينه|قرية|قريه|نفسها)/g;

const buildAliasMap = (entries, field, values) => {
    const map = new Map();
    for (const [key, value, review] of entries) {
        if (!values.includes(value)) {
            console.warn(`تحذير: ${field} — القيمة "${value}" مش في الـ enum، هتتشال من الخرائط`);
            continue;
        }
        map.set(normalizeKey(key), { value, review: Boolean(review) });
    }
    return map;
};

const getPath = (object, dottedPath) =>
    dottedPath.split('.').reduce((current, key) => (current && typeof current === 'object' ? current[key] : undefined), object);

const setPath = (object, dottedPath, value) => {
    const keys = dottedPath.split('.');
    const last = keys.pop();
    let current = object;
    for (const key of keys) {
        if (!current[key] || typeof current[key] !== 'object') current[key] = {};
        current = current[key];
    }
    current[last] = value;
};

const unsetPath = (object, dottedPath) => {
    const keys = dottedPath.split('.');
    const last = keys.pop();
    let current = object;
    for (const key of keys) {
        if (!current || typeof current !== 'object') return;
        current = current[key];
    }
    if (current && typeof current === 'object') delete current[last];
};

// ------------------------------------------------------------------
// المطابقة
// ------------------------------------------------------------------
const prepareField = (field, model) => {
    const index = new Map();
    for (const value of field.values) index.set(normalizeKey(value), value);

    const aliasEntries =
        field.path === 'basicInfo.nationality' ? NATIONALITY_ALIASES[model] :
        field.path === 'residence.city' ? CITY_ALIASES : [];

    return {
        ...field,
        index,
        aliases: buildAliasMap(aliasEntries, field.path, field.values),
        tokenize: field.path === 'residence.city'
    };
};

const splitCityTokens = (value) =>
    String(value)
        .replace(CITY_SPLIT_WORDS, ' | ')
        .split(/[\/\\,،\-_|]+/)
        .map((token) => collapseSpaces(token))
        .filter(Boolean);

const ageInYears = (date) => {
    const today = new Date();
    let age = today.getFullYear() - date.getFullYear();
    const monthDiff = today.getMonth() - date.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < date.getDate())) age -= 1;
    return age;
};

// بيرجع:
//   { kind: 'ok' }
//   { kind: 'change', to, review, how }
//   { kind: 'unset' }              // القيمة فاضية والحقل مش مطلوب
//   { kind: 'unmapped', reason }
//   { kind: 'skip' }               // مش نص، مش شغلنا
const matchValue = (raw, field) => {
    if (typeof raw !== 'string') return { kind: 'skip' };

    const clean = collapseSpaces(raw);
    if (!clean) {
        return field.required
            ? { kind: 'unmapped', reason: 'فاضي والحقل مطلوب' }
            : { kind: 'unset' };
    }

    // مطابقة حرفية
    if (field.values.includes(clean)) {
        return clean === raw ? { kind: 'ok' } : { kind: 'change', to: clean, review: false, how: 'مسافات زيادة' };
    }

    // مطابقة بعد التوحيد (همزات، ى/ي، ة/ه، حروف كبيرة/صغيرة)
    const key = normalizeKey(clean);
    if (field.index.has(key)) {
        return { kind: 'change', to: field.index.get(key), review: false, how: 'تهجئة' };
    }

    // الخرائط اليدوية
    if (field.aliases.has(key)) {
        const alias = field.aliases.get(key);
        return { kind: 'change', to: alias.value, review: alias.review, how: alias.review ? 'اجتهاد' : 'تهجئة' };
    }

    // المدينة ممكن تكون مكتوبة مع المحافظة أو المركز أو كلمة زيادة
    if (field.tokenize) {
        const found = new Set();
        const addIfMatch = (piece) => {
            const pieceKey = normalizeKey(piece);
            if (field.index.has(pieceKey)) found.add(field.index.get(pieceKey));
            else if (field.aliases.has(pieceKey)) found.add(field.aliases.get(pieceKey).value);
        };

        for (const token of splitCityTokens(clean)) addIfMatch(token);

        // لو لسه مفيش، نجرب كل كلمة لوحدها ("أسيوط ابنوب"، "أسيوط المحافظة")
        if (!found.size) {
            for (const word of clean.split(' ')) addIfMatch(word);
        }

        if (found.size === 1) {
            return { kind: 'change', to: [...found][0], review: true, how: 'جزء من النص' };
        }
        if (found.size > 1) {
            return { kind: 'unmapped', reason: `أكتر من مدينة في النص: ${[...found].join(' / ')}` };
        }
    }

    return { kind: 'unmapped', reason: 'مفيش تطابق' };
};

const matchArray = (raw, field) => {
    if (!Array.isArray(raw)) return { kind: 'unmapped', reason: 'مش قائمة' };
    if (!raw.length) return field.required ? { kind: 'unmapped', reason: 'قائمة فاضية' } : { kind: 'ok' };

    const next = [];
    const bad = [];
    let changed = false;

    for (const item of raw) {
        const result = matchValue(item, { ...field, required: true });
        if (result.kind === 'ok') {
            next.push(item);
        } else if (result.kind === 'change') {
            next.push(result.to);
            changed = true;
        } else {
            bad.push(String(item));
        }
    }

    if (bad.length) return { kind: 'unmapped', reason: `قيم مش متطابقة: ${bad.join(' / ')}` };
    return changed ? { kind: 'change', to: next, review: false, how: 'تهجئة' } : { kind: 'ok' };
};

// ------------------------------------------------------------------
// قراءة البيانات
// ------------------------------------------------------------------
const loadFromDb = async () => {
    const records = [];

    for (const { name, Model } of MODELS) {
        const profiles = await Model.find({}).lean();
        const ids = profiles.map((profile) => profile._id);
        const users = await User.find({ profileRef: { $in: ids } })
            .select('name status profileRef')
            .lean();
        const userByProfile = new Map(users.map((user) => [String(user.profileRef), user]));

        for (const profile of profiles) {
            records.push({
                model: name,
                profile,
                user: userByProfile.get(String(profile._id)) || null
            });
        }
    }

    const usersWithoutProfile = await User.countDocuments({ profileRef: null });
    return { records, usersWithoutProfile };
};

const loadFromJson = (file) => {
    const users = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(users)) throw new Error('الملف المفروض يكون مصفوفة users');

    const records = [];
    let usersWithoutProfile = 0;

    for (const user of users) {
        if (!user || typeof user !== 'object') continue;
        const profile = user.profileRef;
        if (!profile || typeof profile !== 'object') {
            usersWithoutProfile += 1;
            continue;
        }
        const model = user.profileModel === 'Male' ? 'Male' : 'Female';
        records.push({ model, profile, user });
    }

    return { records, usersWithoutProfile };
};

// ------------------------------------------------------------------
// التحليل (بيشتغل على الذاكرة، مش بيكتب حاجة)
// ------------------------------------------------------------------
const analyze = (records) => {
    const fieldReports = new Map();
    const patches = [];
    const underage = [];
    const futureBirthDates = [];
    const missingBirthDate = [];
    const orphanProfiles = [];

    for (const record of records) {
        const { model, profile, user } = record;
        const fields = PREPARED_FIELDS[model];

        if (!user) orphanProfiles.push({ model, profileId: String(profile._id) });

        const set = {};
        const unset = [];

        for (const field of fields) {
            const raw = getPath(profile, field.path);
            if (raw === undefined || raw === null) continue;

            const result = field.isArray ? matchArray(raw, field) : matchValue(raw, field);

            if (result.kind === 'ok' || result.kind === 'skip') continue;

            const reportKey = `${model}.${field.path}`;
            if (!fieldReports.has(reportKey)) {
                fieldReports.set(reportKey, { model, path: field.path, values: field.values, changes: new Map(), unmapped: new Map() });
            }
            const report = fieldReports.get(reportKey);

            if (result.kind === 'unset') {
                unset.push(field.path);
                const entry = report.changes.get(raw) || { to: '(تشال)', count: 0, review: false, how: 'فاضي' };
                entry.count += 1;
                report.changes.set(raw, entry);
                continue;
            }

            if (result.kind === 'unmapped') {
                const entry = report.unmapped.get(raw) || { count: 0, reason: result.reason };
                entry.count += 1;
                report.unmapped.set(raw, entry);
                continue;
            }

            // change
            set[field.path] = result.to;

            const shown = field.isArray ? JSON.stringify(raw) : raw;
            const entry = report.changes.get(shown) || {
                to: field.isArray ? JSON.stringify(result.to) : result.to,
                count: 0,
                review: result.review,
                how: result.how
            };
            entry.count += 1;
            report.changes.set(shown, entry);
        }

        if (Object.keys(set).length || unset.length) {
            patches.push({ model, profileId: String(profile._id), set, unset });
        }

        // ---------------- السن ----------------
        const birthDate = getPath(profile, 'basicInfo.birthDate');
        const profileName = getPath(profile, 'basicInfo.name') || '(من غير اسم)';

        if (!birthDate) {
            missingBirthDate.push({
                model,
                profileId: String(profile._id),
                profileName,
                userId: user ? String(user._id) : null,
                userName: user ? user.name : null,
                status: user ? user.status : null
            });
            continue;
        }

        const date = new Date(birthDate);
        if (Number.isNaN(date.getTime())) {
            missingBirthDate.push({
                model,
                profileId: String(profile._id),
                profileName,
                userId: user ? String(user._id) : null,
                userName: user ? user.name : null,
                status: user ? user.status : null,
                reason: 'تاريخ ميلاد غير صالح'
            });
            continue;
        }

        // تاريخ في المستقبل = بيانات غلط (مش سن صغير)، بنفصله في التقرير
        if (date.getTime() > Date.now()) {
            futureBirthDates.push({
                model,
                profileId: String(profile._id),
                profileName,
                birthDate: String(birthDate),
                userId: user ? String(user._id) : null,
                userName: user ? user.name : null,
                status: user ? user.status : null,
                willReject: Boolean(user) && user.status !== 'rejected'
            });
            continue;
        }

        if (!isAtLeast18(date)) {
            underage.push({
                model,
                profileId: String(profile._id),
                profileName,
                birthDate: date.toISOString().slice(0, 10),
                age: ageInYears(date),
                userId: user ? String(user._id) : null,
                userName: user ? user.name : null,
                status: user ? user.status : null,
                willReject: Boolean(user) && user.status !== 'rejected'
            });
        }
    }

    return { fieldReports, patches, underage, futureBirthDates, missingBirthDate, orphanProfiles };
};

// ------------------------------------------------------------------
// فحص idempotency + فحص الـ validation بعد التعديل (في الذاكرة)
// ------------------------------------------------------------------
// نسخة من الاستمارة من غير ما نلمس الأنواع الخاصة (Date، ObjectId)
const deepClone = (value) => {
    if (Array.isArray(value)) return value.map(deepClone);
    const isPlainObject =
        value && typeof value === 'object' && (value.constructor === Object || value.constructor === undefined);
    if (!isPlainObject) return value;

    const copy = {};
    for (const [key, item] of Object.entries(value)) copy[key] = deepClone(item);
    return copy;
};

const simulate = (records, patches) => {
    const byId = new Map(patches.map((patch) => [patch.profileId, patch]));
    return records.map((record) => {
        const patch = byId.get(String(record.profile._id));
        const profile = deepClone(record.profile);
        if (patch) {
            for (const [fieldPath, value] of Object.entries(patch.set)) setPath(profile, fieldPath, value);
            for (const fieldPath of patch.unset) unsetPath(profile, fieldPath);
        }
        return { ...record, profile };
    });
};

const validateRecords = (records) => {
    const problems = [];
    for (const record of records) {
        const { Model } = MODELS.find((item) => item.name === record.model);
        const doc = new Model(record.profile);
        const error = doc.validateSync();
        if (!error) continue;
        problems.push({
            model: record.model,
            profileId: String(record.profile._id),
            profileName: getPath(record.profile, 'basicInfo.name') || '(من غير اسم)',
            errors: Object.values(error.errors).map((item) => `${item.path}: ${item.message}`)
        });
    }
    return problems;
};

// ------------------------------------------------------------------
// الطباعة
// ------------------------------------------------------------------
const line = (text = '') => console.log(text);

const printFieldReports = (fieldReports, records) => {
    const models = [...new Set(records.map((record) => record.model))];

    for (const model of models) {
        const count = records.filter((record) => record.model === model).length;
        const label = MODELS.find((item) => item.name === model).label;
        line('');
        line(`=== ${label} (${model}) — ${count} استمارة ===`);

        const reports = [...fieldReports.values()].filter((report) => report.model === model);
        if (!reports.length) {
            line('  كل القيم مطابقة.');
            continue;
        }

        for (const report of reports) {
            const total = [...report.changes.values()].reduce((sum, item) => sum + item.count, 0);
            const unmappedTotal = [...report.unmapped.values()].reduce((sum, item) => sum + item.count, 0);
            line('');
            line(`• ${report.path} — هيتعدل ${total}${unmappedTotal ? `، مش متطابق ${unmappedTotal}` : ''}`);

            const changes = [...report.changes.entries()].sort((a, b) => b[1].count - a[1].count);
            for (const [from, item] of changes) {
                const mark = item.review ? '  ← راجعها' : '';
                const shownFrom = from.startsWith('[') ? from : `"${from}"`;
                line(`   ${String(item.count).padStart(4)}  ${shownFrom}  →  ${item.to}${mark}`);
            }

            for (const [value, item] of [...report.unmapped.entries()].sort((a, b) => b[1].count - a[1].count)) {
                line(`   ${String(item.count).padStart(4)}  "${value}"  ✗  (${item.reason}) — سيبتها زي ما هي`);
            }
        }
    }
};

const printAge = (underage, futureBirthDates, missingBirthDate) => {
    line('');
    line('=== السن ===');

    if (!underage.length) {
        line('  مفيش استمارات تحت 18.');
    } else {
        line(`  تحت 18: ${underage.length}`);
        for (const item of underage) {
            const action = item.willReject ? 'هيتحول rejected' : `سايبه (${item.status})`;
            line(`   ${item.age} سنة | ${item.profileName} | ${item.model} | ${item.birthDate} | ${action}`);
        }
    }

    if (futureBirthDates.length) {
        line(`  تاريخ ميلاد في المستقبل (بيانات غلط): ${futureBirthDates.length}`);
        for (const item of futureBirthDates) {
            const action = item.willReject ? 'هيتحول rejected' : `سايبه (${item.status})`;
            line(`   ${item.profileName} | ${item.model} | ${item.birthDate} | ${action}`);
        }
    }

    if (missingBirthDate.length) {
        line(`  من غير تاريخ ميلاد (سايبها زي ما هي): ${missingBirthDate.length}`);
        for (const item of missingBirthDate) {
            line(`   ${item.profileName} | ${item.model}${item.reason ? ` | ${item.reason}` : ''}`);
        }
    }
};

const printSummary = (analysis, records, secondPass, validationProblems, usersWithoutProfile) => {
    const changedProfiles = analysis.patches.length;
    const rejectCount =
        analysis.underage.filter((item) => item.willReject).length +
        analysis.futureBirthDates.filter((item) => item.willReject).length;
    const unmappedCount = [...analysis.fieldReports.values()]
        .reduce((sum, report) => sum + [...report.unmapped.values()].reduce((inner, item) => inner + item.count, 0), 0);

    line('');
    line('=== الملخص ===');
    line(`  الاستمارات: ${records.length} | هتتعدل: ${changedProfiles} | هتتحول rejected: ${rejectCount}`);
    line(`  قيم مش متطابقة وسايبها زي ما هي: ${unmappedCount}`);
    if (usersWithoutProfile) line(`  مستخدمين من غير استمارة: ${usersWithoutProfile}`);
    if (analysis.orphanProfiles.length) line(`  استمارات من غير مستخدم: ${analysis.orphanProfiles.length}`);

    for (const report of analysis.fieldReports.values()) {
        const total = [...report.changes.values()].reduce((sum, item) => sum + item.count, 0);
        if (total) line(`   ${report.model}.${report.path}: ${total}`);
    }

    line('');
    if (secondPass.patches.length === 0) {
        line('  فحص التاني (بعد التعديل في الذاكرة): صفر تغييرات — السكربت idempotent.');
    } else {
        line(`  ⚠ فحص التاني لسه بيلاقي ${secondPass.patches.length} استمارة هتتعدل — فيه حاجة مش ثابتة، بلاش --apply.`);
    }

    if (validationProblems.length) {
        line('');
        line(`  بعد التنضيف: ${validationProblems.length} استمارة لسه مش هتعدي الـ validation:`);
        for (const problem of validationProblems.slice(0, 15)) {
            const shown = problem.errors.slice(0, 4).join(' | ');
            const more = problem.errors.length > 4 ? ` | و${problem.errors.length - 4} كمان` : '';
            line(`   ${problem.profileName} (${problem.model}): ${shown}${more}`);
        }
        if (validationProblems.length > 15) line(`   ... و${validationProblems.length - 15} كمان (شوف تقرير الـ --out)`);
    } else {
        line('  بعد التنضيف: كل الاستمارات بتعدي الـ validation.');
    }
};

// ------------------------------------------------------------------
// التنفيذ
// ------------------------------------------------------------------
const PREPARED_FIELDS = Object.fromEntries(
    MODELS.map(({ name, Model }) => [name, enumFieldsOf(Model).map((field) => prepareField(field, name))])
);

const run = async () => {
    let records;
    let usersWithoutProfile = 0;
    let connected = false;

    if (FROM_JSON) {
        if (APPLY) {
            console.error('--from-json للقراءة بس. شيل --apply، أو شغّل من غير --from-json على الداتابيز.');
            process.exit(1);
        }
        const loaded = loadFromJson(FROM_JSON);
        records = loaded.records;
        usersWithoutProfile = loaded.usersWithoutProfile;
        line(`قراءة من ملف: ${FROM_JSON}`);
    } else {
        if (!process.env.MONGODB_URI) {
            console.error('MONGODB_URI مش مضبوط. حطه في .env أو في متغيرات البيئة.');
            process.exit(1);
        }
        await mongoose.connect(process.env.MONGODB_URI);
        connected = true;
        line('متصل بقاعدة البيانات');
        const loaded = await loadFromDb();
        records = loaded.records;
        usersWithoutProfile = loaded.usersWithoutProfile;
    }

    line(APPLY ? 'الوضع: تنفيذ (--apply)' : 'الوضع: تجربة (dry run) — مفيش أي تعديل');

    const analysis = analyze(records);

    printFieldReports(analysis.fieldReports, records);
    printAge(analysis.underage, analysis.futureBirthDates, analysis.missingBirthDate);

    // فحص إن السكربت مش هيلف في حلقة: بنعيد التحليل على نسخة معدّلة في الذاكرة
    const secondPass = analyze(simulate(records, analysis.patches));
    const validationProblems = validateRecords(simulate(records, analysis.patches));

    printSummary(analysis, records, secondPass, validationProblems, usersWithoutProfile);

    if (OUT_FILE) {
        const report = {
            generatedAt: new Date().toISOString(),
            mode: APPLY ? 'apply' : 'dry-run',
            source: FROM_JSON || 'database',
            totals: {
                profiles: records.length,
                profilesToChange: analysis.patches.length,
                usersWithoutProfile,
                orphanProfiles: analysis.orphanProfiles.length,
                underage: analysis.underage.length,
                futureBirthDates: analysis.futureBirthDates.length,
                toReject:
                    analysis.underage.filter((item) => item.willReject).length +
                    analysis.futureBirthDates.filter((item) => item.willReject).length,
                missingBirthDate: analysis.missingBirthDate.length,
                validationProblems: validationProblems.length
            },
            fields: [...analysis.fieldReports.values()].map((report) => ({
                model: report.model,
                path: report.path,
                changes: [...report.changes.entries()].map(([from, item]) => ({ from, ...item })),
                unmapped: [...report.unmapped.entries()].map(([value, item]) => ({ value, ...item }))
            })),
            patches: analysis.patches,
            underage: analysis.underage,
            futureBirthDates: analysis.futureBirthDates,
            missingBirthDate: analysis.missingBirthDate,
            validationProblems
        };
        fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
        line('');
        line(`التقرير اتحفظ في: ${OUT_FILE}`);
    }

    if (!APPLY) {
        line('');
        line('مفيش حاجة اتكتبت. لو التقرير عاجبك: node scripts/normalize-forms.js --apply');
    } else {
        let changedProfiles = 0;
        let rejectedUsers = 0;

        for (const patch of analysis.patches) {
            const { Model } = MODELS.find((item) => item.name === patch.model);
            const update = {};
            if (Object.keys(patch.set).length) update.$set = patch.set;
            if (patch.unset.length) update.$unset = Object.fromEntries(patch.unset.map((fieldPath) => [fieldPath, '']));
            await Model.updateOne({ _id: patch.profileId }, update);
            changedProfiles += 1;
        }

        for (const item of [...analysis.underage, ...analysis.futureBirthDates]) {
            if (!item.userId || !item.willReject) continue;
            await User.updateOne({ _id: item.userId }, { $set: { status: 'rejected' } });
            rejectedUsers += 1;
        }

        line('');
        line(`اتعدل ${changedProfiles} استمارة، واتحول ${rejectedUsers} مستخدم لـ rejected.`);

        // تحقق بعد الكتابة: نقرا تاني من نفس المصدر ونشوف فاضل إيه
        if (!FROM_JSON) {
            const reloaded = await loadFromDb();
            const after = analyze(reloaded.records);
            line(`بعد الكتابة: ${after.patches.length} استمارة لسه محتاجة تعديل، ${after.fieldReports.size} حقل فيه قيم مش متطابقة.`);
        }
    }

    if (connected) await mongoose.disconnect();
};

run().catch(async (error) => {
    console.error('فشل السكربت:', error.message);
    if (error.stack) console.error(error.stack);
    try { await mongoose.disconnect(); } catch (_) { /* ignore */ }
    process.exit(1);
});
