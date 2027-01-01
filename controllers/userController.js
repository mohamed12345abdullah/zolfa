const User = require("../models/user");
const Male = require("../models/male");
const Female = require("../models/female");
const Request = require("../models/request");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const auth = require("../middlewares/jwt");
const Guest = require("../models/guest");
const { hideAccountContacts, hideAccountContactsInList } = require("../utils/userView");
const { assertBirthDateNotFuture, toFormError } = require("../utils/formValidation");
const  sendEmail  = require("../utils/sendEmail");
const { pluralize } = require("mongoose");



const viewUser = asyncHandler(async (req, res) => {
    const {ip,page}= req.body;

    const guest = await Guest.findOne({ip})
    if (!guest) {
        const newGuest = await Guest.create({ip,views:[{page,count:1}]})
        return res.status(200).json({
            success: true,
            message: 'تم إضافة المستخدم بنجاح'
        });
    }
    
    const view = guest.views.find((view) => view.page === page);
    if (view) {
        view.count++;
    } else {
        guest.views.push({ page, count: 1 });
    }
    await guest.save();
    res.status(200).json({
        success: true,
        message: 'تم تحديث بيانات المستخدم بنجاح'
    });
});


const getViews = asyncHandler(async (req, res) => {
    // get the sum of views for all pages
    const allViews = await Guest.aggregate([
        {
            $unwind: "$views"
        },
        {
            $group: {
                _id: "$views.page",
                count: { $sum: "$views.count" }
            }
        }
    ]);
    const views = allViews.map((view) => ({
        page: view._id,
        count: view.count
    }));
   
    const gests = await Guest.find({});

    // بنرجّع العدد بس، مش قائمة الـ IPs نفسها
    res.status(200).json({
        success: true,
        views,
        noOfGuests:gests.length
    });
});


const showAllUsers = asyncHandler(async (req, res) => {
    const { status, page } = req.params;
    const limit = 10;
    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const skip = (pageNumber - 1) * limit;

    // النوع والدفع والبحث بقت بتتحسب في الداتابيز على كل الأعضاء، مش في
    // المتصفح على الصفحة الحالية. ده اللي كان بيخلي الفلتر يعرض صف واحد
    // في صفحة 1 ورقم صفحات غلط في الفوتر.
    const scope = buildAdminScope(req.query);
    const match = { role: 'user', ...scope };
    if (['pending', 'approved', 'rejected'].includes(status)) {
        match.status = status;
    }

    const [facet] = await User.aggregate([
        { $match: match },
        // ترتيب ثابت علشان الصفحات ميتكررش فيها عضو أو يغيب عضو
        { $sort: { createdAt: -1, _id: 1 } },
        {
            $facet: {
                ids: [{ $skip: skip }, { $limit: limit }, { $project: { _id: 1 } }],
                total: [{ $count: 'value' }]
            }
        }
    ]);

    const ids = (facet?.ids || []).map((row) => row._id);
    const numberOfUsers = facet?.total?.[0]?.value || 0;

    const users = ids.length
        ? await User.find({ _id: { $in: ids } })
            .select('-password -authToken')
            .populate('profileRef')
        : [];

    const byId = new Map(users.map((user) => [String(user._id), user]));
    const orderedUsers = ids.map((id) => byId.get(String(id))).filter(Boolean);

    // عدادات الكروت: على نفس النطاق المفلتر (النوع/الدفع/البحث) بس من غير
    // فلتر الحالة، لأن الكروت نفسها هي تقسيم الحالات.
    const counts = await countAdminCards(scope);

    res.status(200).json({
        success: true,
        users: hideAccountContactsInList(orderedUsers, req.user),
        numberOfUsers,
        total: numberOfUsers,
        page: pageNumber,
        limit,
        totalPages: Math.max(1, Math.ceil(numberOfUsers / limit)),
        hasMore: skip + orderedUsers.length < numberOfUsers,
        counts
    });
});


// ================= قايمة الاستمارات المعتمدة =================
// الصفحة دي بتعرض استمارات الجنس التاني، وطول الوقت كانت بتجيب أول 10
// استمارات بس، والفلترة والترتيب بيحصلوا في المتصفح على العشرة دول —
// يعني الفلتر كان بيشتغل جوه الصفحة الحالية بس، والعدد اللي بيظهر
// ("عرض 10 نتيجة") مش عدد النتائج الحقيقية.
//
// دلوقتي الفلترة والترتيب بيحصلوا في الداتابيز على كل الاستمارات،
// والرد بيرجّع صفحة واحدة + العدد الكلي للنتائج المطابقة.

const PROFILE_MODELS = { Male, Female };
const MAX_FILTER_TEXT = 80;
const DEFAULT_PAGE_LIMIT = 10;

// بنهرب أي حرف خاص في الـ regex قبل ما نحطه في بحث "يحتوي على"
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const readFilterText = (value) =>
    typeof value === "string" ? value.trim().slice(0, MAX_FILTER_TEXT) : "";

const readFilterNumber = (value) => {
    if (value === undefined || value === null || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const readFilterBoolean = (value) => {
    if (value === true || value === "true") return true;
    if (value === false || value === "false") return false;
    return null;
};

// ================= فلاتر صفحة مراجعة الأعضاء =================
// نفس فكرة فلاتر الاستمارات: كل قيمة بتتحقق قبل ما تتحط في الاستعلام،
// وأي قيمة مش معروفة بتتشال بدل ما تسبب خطأ.
const buildAdminScope = (query = {}) => {
    const scope = {};

    const gender = readFilterText(query.gender);
    if (gender === 'Male' || gender === 'Female') scope.profileModel = gender;

    const paid = readFilterBoolean(query.paid);
    if (paid !== null) scope.paid = paid;

    const search = readFilterText(query.search);
    if (search) {
        const regex = { $regex: escapeRegex(search), $options: 'i' };
        scope.$or = [{ name: regex }, { email: regex }];
    }

    return scope;
};

// عدادات الكروت اللي فوق الجدول. بتتحسب على كل النطاق المطابق في
// الداتابيز، مش على الصفوف اللي في الصفحة الحالية.
const countAdminCards = async (scope = {}) => {
    const [cards] = await User.aggregate([
        { $match: { role: 'user', ...scope } },
        {
            $group: {
                _id: null,
                all: { $sum: 1 },
                pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
                approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } },
                rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
                paid: { $sum: { $cond: [{ $eq: ['$paid', true] }, 1, 0] } }
            }
        }
    ]);

    return {
        all: cards?.all || 0,
        pending: cards?.pending || 0,
        approved: cards?.approved || 0,
        rejected: cards?.rejected || 0,
        paid: cards?.paid || 0
    };
};

// تاريخ اليوم من غير جزء الوقت، علشان حدود العمر تبقى دقيقة
const startOfToday = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

// أول يوم ميلاد ممكن لصاحب عمر معين: العمر = عدد السنوات الكاملة
const birthDateForMinAge = (age) => {
    const date = startOfToday();
    date.setFullYear(date.getFullYear() - age);
    return date;
};

// آخر يوم ميلاد ممكن لصاحب عمر معين
const birthDateForMaxAge = (age) => {
    const date = birthDateForMinAge(age + 1);
    date.setDate(date.getDate() + 1);
    return date;
};

// فلتر الاستمارة: الحقول مختلفة بين استمارة الولد والبنت، فبنبني
// الفلتر حسب الجنس اللي بنعرضه
const buildProfileFilter = (gender, query = {}) => {
    const filter = {};
    // الفلتر بيتم بعد $lookup، فالاستمارة بقت جوه حقل profile
    const field = (path) => `profile.${path}`;

    const ageMin = readFilterNumber(query.ageMin);
    const ageMax = readFilterNumber(query.ageMax);
    if (ageMin !== null || ageMax !== null) {
        const birthDate = {};
        if (ageMin !== null) birthDate.$lte = birthDateForMinAge(ageMin);
        if (ageMax !== null) birthDate.$gte = birthDateForMaxAge(ageMax);
        filter[field("basicInfo.birthDate")] = birthDate;
    }

    const nationality = readFilterText(query.nationality);
    if (nationality) filter[field("basicInfo.nationality")] = nationality;

    const education = readFilterText(query.education);
    if (education) filter[field("educationAndWork.education")] = education;

    const city = readFilterText(query.city);
    if (city) {
        filter[field("residence.city")] = { $regex: escapeRegex(city), $options: "i" };
    }

    const maritalStatus = readFilterText(query.maritalStatus);
    if (maritalStatus) filter[field("maritalInfo.maritalStatus")] = maritalStatus;

    const expatriate = readFilterText(query.expatriate);
    if (expatriate) filter[field("residence.expatriate")] = expatriate;

    const quran = readFilterNumber(query.quran);
    if (quran !== null && quran > 0) {
        filter[field("religionAndHealth.quranMemorization")] = { $gte: quran };
    }

    // الحقول دي موجودة في استمارة الولد بس
    if (gender === "Male") {
        const bearded = readFilterBoolean(query.bearded);
        if (bearded !== null) filter[field("religionAndHealth.bearded")] = bearded;

        const smoker = readFilterBoolean(query.smoker);
        if (smoker !== null) filter[field("religionAndHealth.smoker")] = smoker;
    }

    // والحقول دي في استمارة البنت بس
    if (gender === "Female") {
        const hijab = readFilterText(query.hijab);
        if (hijab) filter[field("hijab")] = hijab;

        const working = readFilterBoolean(query.working);
        if (working !== null) filter[field("educationAndWork.isWorking")] = working;
    }

    return filter;
};

// ترتيب النتائج. السن بيتحسب في الداتابيز بـ $dateDiff، وتاريخ الميلاد
// اللي في المستقبل (سجل قديم غلط) بيتحط في الآخر بدل ما يطلع الأول.
const buildSortStage = (sort) => {
    if (sort === "age_desc") {
        return { $sort: { _sortAge: -1, _id: 1 } };
    }
    if (sort === "quran_desc") {
        return { $sort: { "profile.religionAndHealth.quranMemorization": -1, _id: 1 } };
    }
    // الافتراضي: الأصغر سنًا الأول
    return { $sort: { _sortAge: 1, _id: 1 } };
};

// السجل اللي تاريخ ميلاده في المستقبل مالوش عمر صالح. بنخليه يروح
// آخر الترتيب في الاتجاهين: رقم كبير في الترتيب التصاعدي، وصغير في التنازلي.
const invalidAgeSortValue = (sort) => (sort === "age_desc" ? -9999 : 9999);

const getApprovedUsers = asyncHandler(async (req, res) => {
    const userData = req.user;

    if (userData.profileModel == null) {
        return res.status(400).json({
            success: false,
            message: 'this user does not have a profile data'
        });
    }

    // المستخدم بيشوف الجنس التاني
    const gender = userData.profileModel === "Male" ? "Female" : "Male";
    const Profile = PROFILE_MODELS[gender];

    const page = Math.max(1, parseInt(req.params.page, 10) || 1);
    const requestedLimit = parseInt(req.query.limit, 10) || DEFAULT_PAGE_LIMIT;
    const limit = Math.min(50, Math.max(1, requestedLimit));
    const skip = (page - 1) * limit;

    const profileFilter = buildProfileFilter(gender, req.query);
    const sort = readFilterText(req.query.sort);
    const sortStage = buildSortStage(sort);

    // صفحة واحدة + العدد الكلي في نفس الاستعلام
    const [facet] = await User.aggregate([
        { $match: { status: 'approved', role: 'user', profileModel: gender } },
        {
            $lookup: {
                from: Profile.collection.name,
                localField: 'profileRef',
                foreignField: '_id',
                as: 'profile'
            }
        },
        { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },
        // قائمة التصفح بتحترم سويتش "إخفاء استمارتي": الاستمارة اللي
        // صاحبها قافله مش بتظهر لحد. الافتراضي بقى ظاهرة، فاللي مش
        // بيلمس السويتش بيفضل ظاهر زي الأول.
        { $match: { 'profile.public': true } },
        { $match: profileFilter },
        {
            $addFields: {
                _age: {
                    $dateDiff: {
                        startDate: '$profile.basicInfo.birthDate',
                        endDate: '$$NOW',
                        unit: 'year'
                    }
                }
            }
        },
        {
            $addFields: {
                _sortAge: {
                    $cond: [{ $lt: ['$_age', 0] }, invalidAgeSortValue(sort), '$_age']
                }
            }
        },
        sortStage,
        {
            $facet: {
                ids: [{ $skip: skip }, { $limit: limit }, { $project: { _id: 1 } }],
                total: [{ $count: 'value' }]
            }
        }
    ]);

    const ids = (facet?.ids || []).map((row) => row._id);
    const numberOfUsers = facet?.total?.[0]?.value || 0;

    // بنجيب المستخدمين بالـ populate المعتاد (نفس شكل الرد القديم)
    const users = ids.length
        ? await User.find({ _id: { $in: ids } })
            .select('-password -authToken')
            .populate('profileRef')
        : [];

    // الترتيب اللي طلع من الداتابيز هو اللي بنحترمه
    const byId = new Map(users.map((user) => [String(user._id), user]));
    const orderedUsers = ids.map((id) => byId.get(String(id))).filter(Boolean);

    // الإيميل والتليفون بتوع الحساب بيتشالوا لأي حد غير الأدمن/المدير/صاحب الحساب.
    res.status(200).json({
        success: true,
        users: hideAccountContactsInList(orderedUsers, req.user),
        numberOfUsers,
        total: numberOfUsers,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(numberOfUsers / limit)),
        hasMore: skip + orderedUsers.length < numberOfUsers
    });
});

// const uploadFileToGoogleDrive = asyncHandler(async (req, res) => {
//     const { file } = req;
//     const {fileId,fileUrl}=req;
//     const {name}=req.body;
//     if (!file) {
//         return res.status(400).json({
//             success: false,
//             message: 'No file uploaded'
//         });
//     }
//     res.status(200).json({
//         success: true,
//         fileUrl,
//         fileId,
//         name
//     });
// });



const deleteUser = asyncHandler(async (req, res) => {
    const { phone } = req.params;

    const user = await User.findOne({phone})
        .select("profileModel profileRef requestsSent requestsReceived");

    if (!user) {
        return res.status(404).json({
            success: false,
            message: "User not found"
        });
    }

    const requestIds = [
        ...new Set([
            ...user.requestsSent.map(id => id.toString()),
            ...user.requestsReceived.map(id => id.toString())
        ])
    ];

    // Fetch related requests
    const requests = await Request.find({
        _id: { $in: requestIds }
    }).select("from to");

    // Group requests by other user
    const updates = new Map();

    for (const request of requests) {
        const otherUserId =
            request.from.toString() === user._id.toString()
                ? request.to.toString()
                : request.from.toString();

        if (!updates.has(otherUserId)) {
            updates.set(otherUserId, []);
        }

        updates.get(otherUserId).push(request._id);
    }

    // Build bulk operations
    const operations = Array.from(updates, ([userId, ids]) => ({
        updateOne: {
            filter: { _id: userId },
            update: {
                $pull: {
                    requestsSent: { $in: ids },
                    requestsReceived: { $in: ids }
                }
            }
        }
    }));

    // Execute cleanup
    if (operations.length) {
        await User.bulkWrite(operations);
    }

    // Delete all related requests
    await Request.deleteMany({
        _id: { $in: requestIds }
    });

    // Delete profile
    if (user.profileRef) {
        if (user.profileModel === "Male") {
            await Male.findByIdAndDelete(user.profileRef);
        } else {
            await Female.findByIdAndDelete(user.profileRef);
        }
    }

    // Delete user
    await User.findByIdAndDelete(user._id);

    return res.status(200).json({
        success: true,
        message: "User deleted successfully"
    });
});


const getUserById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const user = await User.findById(id).populate('profileRef');
    if(!user){
        return res.status(404).json({
            success: false,
            message: 'user not found'
        });
    }
    // نفس قاعدة /api/users/approved: الإيميل والتليفون للأدمن والمدير
    // وصاحب الحساب بس، وأي حد تاني بيشوف الاستمارة من غيرهم.
    res.status(200).json({
        success: true,
        user: hideAccountContacts(user, req.user),
        message: 'user found successfully'
    });
})

const getMyData = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id)
        .select("name email phone profileModel profileRef")
        .populate({
            path: "profileRef",
            // public بيرجع لصاحب الاستمارة بس (الرد ده بتاعه)، علشان سويتش
            // "اسمح بعرض استمارتي" يقرا قيمته الحالية. باقي الردود لسه
            // بتشيله.
            select: "-deleted -requestsSent -requestsReceived"
        });

    if (!user) {
        throw new AppError("user not found", 404);
    }

    res.status(200).json({
        success: true,
        user
    });
});

const updateMyData = asyncHandler(async (req, res) => {
    const profileData = req.body.profile;
    if (!profileData || typeof profileData !== "object" || Array.isArray(profileData)) {
        throw new AppError("بيانات الملف الشخصي غير صالحة", 400);
    }

    const user = await User.findById(req.user._id);
    if (!user) {
        throw new AppError("user not found", 404);
    }

    const Profile = user.profileModel === "Male"
        ? Male
        : user.profileModel === "Female"
            ? Female
            : null;

    if (!Profile || !user.profileRef) {
        throw new AppError("لا يوجد ملف شخصي لتعديله", 400);
    }

    const profile = await Profile.findById(user.profileRef);
    if (!profile) {
        throw new AppError("الملف الشخصي غير موجود", 404);
    }

    const protectedFields = new Set([
        "deleted",
        "requestsSent",
        "requestsReceived",
        "_id",
        "__v",
        "createdAt",
        "updatedAt"
    ]);
    // public مش حقل استمارة عادي: بيتعدل من سويتش "اسمح بعرض استمارتي"
    // في صفحة الإعدادات بس، فبنفصله عن باقي الحقول وبنقبل boolean صريح
    const flagFields = new Set(["public"]);
    const editableFields = Object.keys(Profile.schema.obj)
        .filter(field => !protectedFields.has(field) && !flagFields.has(field));
    const submittedFields = Object.keys(profileData);
    const invalidFields = submittedFields
        .filter(field => !editableFields.includes(field) && !flagFields.has(field));

    if (invalidFields.length) {
        throw new AppError("تتضمن البيانات حقولاً غير قابلة للتعديل", 400);
    }
    if (!submittedFields.length) {
        throw new AppError("لا توجد بيانات لتحديثها", 400);
    }

    // تاريخ الميلاد في المستقبل بيترفض هنا كمان: الحفظ بيمشي على
    // validators الموديل، بس الرسالة بتطلع عربية و 400 بدل 500
    assertBirthDateNotFuture(profileData);

    if (submittedFields.includes("public")) {
        if (typeof profileData.public !== "boolean") {
            throw new AppError("قيمة خيار عرض الاستمارة غير صالحة", 400);
        }
        profile.set("public", profileData.public);
    }

    submittedFields
        .filter(field => editableFields.includes(field))
        .forEach(field => profile.set(field, profileData[field]));

    try {
        await profile.save();
    } catch (error) {
        throw toFormError(error);
    }

    const updatedUser = await User.findById(user._id)
        .select("name email phone profileModel profileRef")
        .populate({
            path: "profileRef",
            select: "-deleted -requestsSent -requestsReceived"
        });

    res.status(200).json({
        success: true,
        user: updatedUser,
        message: "تم تحديث بياناتك بنجاح"
    });
});

const updatePaid = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { paid } = req.body;
    const user = await User.findByIdAndUpdate(id, {paid});
    res.status(200).json({
        success: true,
        user
    });
})

const updateStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    const user = await User.findByIdAndUpdate(id, {status});
    res.status(200).json({
        success: true,
        user
    });
})


const assignAdmin = asyncHandler(async(req,res)=>{
    console.log("assigning admin");
    const phone = req.body.phone;
    const user = await User.findOne({phone});
    if(!user){
        return res.status(404).json({
            success: false,
            message: 'User not found'
        });
    }
    user.role = 'admin';
    await user.save();
    res.status(200).json({
        success: true,
        user,
        message: 'Admin role assigned successfully'
    });
})


module.exports = {
    viewUser,
    getViews,
    showAllUsers,
    // uploadFileToGoogleDrive
    deleteUser,
    getUserById,
    getMyData,
    updateMyData,
    updatePaid,
    updateStatus,
    assignAdmin,
    getApprovedUsers
}
