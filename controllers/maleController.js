
const Male = require('../models/male');
const User = require('../models/user');
const asyncHandler = require('../utils/asyncHandler');
const { readPagination, paginationMeta } = require('../utils/pagination');
const { isPrivileged } = require('../utils/userView');
const { assertBirthDateNotFuture, toFormError } = require('../utils/formValidation');

const addMaleForm = asyncHandler(async (req, res) => {

    const maleData = req.body;
    const user = await User.findById(req.user.id).populate('profileRef');
    if( user.profileRef ){
        return res.status(400).json({
            success: false,
            message: "لديك استمارة مسجّلة بالفعل، مش ممكن إنشاء استمارة تانية بنفس الحساب"
        });
    }
    assertBirthDateNotFuture(maleData);

    let male;
    try {
        male = await Male.create(maleData);
    } catch (error) {
        throw toFormError(error);
    }
    user.profileRef = male._id;
    user.profileModel = "Male";

    

    await user.save();

    res.status(201).json({
        user,
        success: true,
        message: "Male form created successfully"
    });
});
 
const editMaleForm = asyncHandler(async (req, res) => {
    const maleData = req.body;
    assertBirthDateNotFuture(maleData);

    let male;
    try {
        male = await Male.findByIdAndUpdate(req.params.id, maleData, {
            new: true,
            runValidators: true
        });
    } catch (error) {
        throw toFormError(error);
    }
    res.status(200).json(male);
});

const deleteMaleForm = asyncHandler(async (req, res) => {
    const male = await Male.findByIdAndUpdate(req.params.id, { deleted: true });
    res.status(200).json(male);
});

const getMaleForm = asyncHandler(async (req, res) => {
    const male = await Male.findById(req.params.id, { deleted: false });
    res.status(200).json(male);
});
const getMaleForms = asyncHandler(async (req, res) => {
    const pagination = readPagination(req.query);

    // المسار ده للأدمن والمدير (شوف routes/male.js)، فبيشوفوا كل الاستمارات.
    // لو اتفتح لمستخدم عادي يوم، هيشوف اللي public بس.
    const filter = {};
    if (!isPrivileged(req.user)) {
        filter.public = true;
    }

    const [males, total] = await Promise.all([
        Male.find(filter).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit),
        Male.countDocuments(filter)
    ]);

    res.status(200).json({
        males,
        success: true,
        message: "Male forms fetched successfully",
        ...paginationMeta(pagination, males.length, total)
    });
});


module.exports = {
    addMaleForm,
    editMaleForm,
    deleteMaleForm,
    getMaleForm,
    getMaleForms
};