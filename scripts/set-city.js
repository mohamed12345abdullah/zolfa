#!/usr/bin/env node
// ================= ضبط مدينة بروفايل =================
// فيه بروفايل معتمد من غير residence.city، فالكارت بيطلع "📍 — · مصرية"
// ومش بيظهر تحت أي محافظة في البحث.
//
// التشغيل:
//   node scripts/set-city.js
//
// لو CITY فاضية السكربت بيطبع المحافظات المسموحة وبس، مش بيكتب حاجة.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');

const Female = require('../models/female');
const User = require('../models/user');
const { CITIES } = require('../utils/formOptions');

// البروفايل اللي من غير مدينة (ده معرف المستخدم زي ما ظاهر في لوحة الإدارة)
const PROFILE_ID = '6af0ed213d4335e9dea6e61b';

// اكتب محافظتها الحقيقية هنا، واحدة من القايمة اللي السكربت بيطبعها
const CITY = 'أخرى';
const findProfile = async () => {
    // المعرف ممكن يكون User أو Female، فبنجرب الاتنين
    const female = await Female.findById(PROFILE_ID).select('_id residence.city').lean();
    if (female) return female;

    const user = await User.findById(PROFILE_ID).select('profileRef profileModel').lean();
    if (!user || user.profileModel !== 'Female') return null;
    return Female.findById(user.profileRef).select('_id residence.city').lean();
};

(async () => {
    if (!CITY) {
        console.log('حدد CITY في أول السكربت، واحدة من دول بالظبط:');
        console.log(CITIES.join(' · '));
        return;
    }

    if (!CITIES.includes(CITY)) {
        console.error(`"${CITY}" مش من قايمة المحافظات. المسموح: ${CITIES.join(' · ')}`);
        process.exitCode = 1;
        return;
    }

    await mongoose.connect(process.env.MONGODB_URI);
    try {
        const profile = await findProfile();
        if (!profile) {
            console.error(`مفيش بروفايل بنت بالمعرف ${PROFILE_ID}`);
            process.exitCode = 1;
            return;
        }

        await Female.updateOne({ _id: profile._id }, { $set: { 'residence.city': CITY } });
        console.log(`تم: ${profile._id} — المدينة بقت ${CITY} (كانت ${profile.residence?.city || 'فاضية'})`);
    } finally {
        await mongoose.disconnect();
    }
})().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
