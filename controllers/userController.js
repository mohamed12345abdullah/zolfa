const User = require("../models/user");
const Male = require("../models/male");
const Female = require("../models/female");
const Request = require("../models/request");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const auth = require("../middlewares/jwt");
const Guest = require("../models/guest");
const { hideAccountContacts, hideAccountContactsInList } = require("../utils/userView");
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
    const limit=10;
    let users;
    let numOfUsers = 0;
    if(status=='all'){
        users = await User.find({role:'user'},{'password':0,'authToken':0}).populate('profileRef')
        .limit(limit)
        .skip((page-1)*limit)
        numOfUsers = await User.countDocuments({role:'user'});
    }else{
        users = await User.find({status,role:'user'},{'password':0,'authToken':0}).populate('profileRef')
        .limit(limit)
        .skip((page-1)*limit)
        numOfUsers = await User.countDocuments({status,role:'user'});
    }
    // .populate('profi')
    res.status(200).json({
        success: true,
        users,
        numberOfUsers: numOfUsers
    }); 
});


const getApprovedUsers = asyncHandler(async (req, res) => {
    console.log("getApprovedUsers");
    const userData = req.user;
    let gender;
    const limit=10;
    const page = req.params.page || 1;
    // console.log(userData);
    if( userData.profileModel == null){
        console.log('this user does not have a profile data');
        return res.status(400).json({
            success: false,
            message: 'this user does not have a profile data'
        });
    }
    if(userData.profileModel == "Male"){
        gender = "Female";
    }else{
        gender = "Male";
    }
    const users = await User.find({status:'approved',role:'user',profileModel:gender},{'password':0,'authToken':0}).populate('profileRef')
    .limit(limit)
    .skip((page-1)*limit)
    ;
    const numberOfUsers = await User.countDocuments({status:'approved',role:'user',profileModel:gender});

    // الإيميل والتليفون بتوع الحساب كانوا بيرجعوا مع كل مستخدم في الصفحة،
    // لأي حد داخل. بقوا بيتشالوا لأي حد غير الأدمن/المدير/صاحب الحساب.
    res.status(200).json({
        success: true,
        users: hideAccountContactsInList(users, req.user),
        numberOfUsers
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

    if (submittedFields.includes("public")) {
        if (typeof profileData.public !== "boolean") {
            throw new AppError("قيمة خيار عرض الاستمارة غير صالحة", 400);
        }
        profile.set("public", profileData.public);
    }

    submittedFields
        .filter(field => editableFields.includes(field))
        .forEach(field => profile.set(field, profileData[field]));
    await profile.save();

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
