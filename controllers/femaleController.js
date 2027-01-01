
const Female = require('../models/female');
const User = require('../models/user');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { readPagination, paginationMeta } = require('../utils/pagination');
const { isPrivileged } = require('../utils/userView');
const { assertBirthDateNotFuture, toFormError } = require('../utils/formValidation');

// الاستمارة مالهاش حقل "صاحب" جوه الموديل، فالعلاقة موجودة في User.profileRef.
// الدالة دي بتتأكد إن المستخدم الحالي هو صاحب الاستمارة أو أدمن،
// ولو مش كده بترفض العملية قبل أي تعديل أو حذف.
const findOwnedFemaleForm = async (formId, currentUser) => {
    const female = await Female.findById(formId);

    if (!female) {
        throw new AppError('الاستمارة غير موجودة', 404);
    }

    // الأدمن مسموح له يدير أي استمارة
    if (currentUser.role === 'admin') {
        return female;
    }

    const owner = await User.findOne({ profileRef: female._id }, { _id: 1 });

    if (!owner || !owner._id.equals(currentUser._id)) {
        throw new AppError('غير مصرح لك بالوصول إلى هذه الاستمارة', 403);
    }

    return female;
};

const addFemaleForm = asyncHandler(async (req, res) => {

    const femaleData = req.body;

    const user = await User.findById(req.user._id).populate('profileRef');
    if( user.profileRef ){
        return res.status(400).json({
            success: false,
            message: "لديك استمارة مسجّلة بالفعل، مش ممكن إنشاء استمارة تانية بنفس الحساب"
        });
    }
    assertBirthDateNotFuture(femaleData);

    let female;
    try {
        female = await Female.create(femaleData);
    } catch (error) {
        throw toFormError(error);
    }

    user.profileRef = female._id;
    user.profileModel = "Female";
    await user.save();
    
    res.status(201).json({
        user,
        success: true,
        message: "Female form created successfully"
    });
});
 
const editFemaleForm = asyncHandler(async (req, res) => {
    // صاحب الاستمارة أو الأدمن بس
    await findOwnedFemaleForm(req.params.id, req.user);

    const femaleData = req.body;

    // الحذف له مسار مخصص، ومش مسموح يتغير من هنا
    delete femaleData.deleted;
    delete femaleData._id;

    assertBirthDateNotFuture(femaleData);

    let female;
    try {
        female = await Female.findByIdAndUpdate(req.params.id, femaleData, {
            new: true,
            runValidators: true
        });
    } catch (error) {
        throw toFormError(error);
    }
    res.status(200).json({
        success: true,
        message: "Female form updated successfully",
        female
    });
});

const deleteFemaleForm = asyncHandler(async (req, res) => {
    // صاحب الاستمارة أو الأدمن بس
    await findOwnedFemaleForm(req.params.id, req.user);

    const female = await Female.findByIdAndUpdate(req.params.id, { deleted: true }, { new: true });
    res.status(200).json({
        success: true,
        message: "Female form deleted successfully",
        female
    });
});

const getFemaleForm = asyncHandler(async (req, res) => {
    // ملحوظة: findById التاني بتاعه projection مش شرط،
    // فكان بيرجّع الاستمارات المحذوفة. هنا بقى بنستثني المحذوف فعلاً.
    const female = await Female.findOne({ _id: req.params.id, deleted: { $ne: true } });
    res.status(200).json({
        success: true,
        message: "Female form fetched successfully",
        female
    });
});
const getFemaleForms = asyncHandler(async (req, res) => {
    const pagination = readPagination(req.query);

    // flag الـ public بقى بيتحترم: المستخدم العادي بيشوف الاستمارات اللي
    // صاحبها سامح بعرضها، واستمارته هو. الأدمن والمدير بيشوفوا الكل.
    const filter = { deleted: { $ne: true } };
    if (!isPrivileged(req.user)) {
        filter.$or = [{ public: true }, { _id: req.user.profileRef }];
    }

    const [females, total] = await Promise.all([
        Female.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit),
        Female.countDocuments(filter)
    ]);

    res.status(200).json({
        success: true,
        message: "Female forms fetched successfully",
        females,
        ...paginationMeta(pagination, females.length, total)
    });
});


module.exports = {
    addFemaleForm,
    editFemaleForm,
    deleteFemaleForm,
    getFemaleForm,
    getFemaleForms
};