const User = require("../models/user");
const Male = require("../models/male");
const Female = require("../models/female");
const Request = require("../models/request");
const Guest = require("../models/guest");
const { CITIES } = require("../utils/formOptions");


const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const auth = require("../middlewares/jwt");
const  sendEmail  = require("../utils/sendEmail");

// ================= رسم الأعمار والمحافظات =================
// الرسمين على الأعضاء المعتمدين بس. الاستمارة بتتجاب من موديلها
// (males أو females) لأن profileRef بيشاور على موديل مختلف حسب الجنس.
const AGE_BUCKET_LABELS = [
  { key: 18, label: '18 – 20' },
  { key: 21, label: '21 – 25' },
  { key: 26, label: '26 – 30' },
  { key: 31, label: '31 – 35' },
  { key: 36, label: '36 – 40' },
  { key: 41, label: '41+' }
];

const getApplicantsCharts = async () => {
  const [result] = await User.aggregate([
    { $match: { role: 'user', status: 'approved' } },
    {
      $lookup: {
        from: Male.collection.name,
        localField: 'profileRef',
        foreignField: '_id',
        as: 'maleProfile'
      }
    },
    {
      $lookup: {
        from: Female.collection.name,
        localField: 'profileRef',
        foreignField: '_id',
        as: 'femaleProfile'
      }
    },
    {
      $addFields: {
        profile: {
          $ifNull: [
            { $arrayElemAt: ['$maleProfile', 0] },
            { $arrayElemAt: ['$femaleProfile', 0] }
          ]
        }
      }
    },
    {
      $addFields: {
        // العمر بعدد السنوات الكاملة. تاريخ ميلاد في المستقبل بيدي رقم
        // سالب، فبيتشال من الرسم بدل ما يطلع في أول عمود.
        age: {
          $dateDiff: {
            startDate: '$profile.basicInfo.birthDate',
            endDate: '$$NOW',
            unit: 'year'
          }
        }
      }
    },
    {
      $facet: {
        ages: [
          { $match: { age: { $gte: 0 } } },
          {
            $bucket: {
              groupBy: '$age',
              boundaries: [18, 21, 26, 31, 36, 41, 200],
              default: 'other',
              output: { count: { $sum: 1 } }
            }
          }
        ],
        cities: [
          { $match: { 'profile.residence.city': { $nin: [null, ''] } } },
          { $group: { _id: '$profile.residence.city', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } }
        ]
      }
    }
  ]);

  const buckets = result?.ages || [];
  const ages = AGE_BUCKET_LABELS.map((bucket) => ({
    label: bucket.label,
    count: buckets.find((row) => row._id === bucket.key)?.count || 0
  }));

  // سجل قديم بتاريخ ميلاد أقل من 18 سنة بيتجمع في عمود لوحده
  const under18 = buckets.find((row) => row._id === 'other')?.count || 0;
  if (under18) ages.unshift({ label: 'أقل من 18', count: under18 });

  const found = new Map((result?.cities || []).map((row) => [row._id, row.count]));
  // كل محافظات الـ enum بتظهر، واللي مفيش فيها حد بتطلع بصفر
  const cities = CITIES
    .map((city) => ({ city, count: found.get(city) || 0 }))
    .sort((a, b) => b.count - a.count || CITIES.indexOf(a.city) - CITIES.indexOf(b.city));

  return {
    ages,
    cities,
    agesTotal: ages.reduce((sum, row) => sum + row.count, 0),
    citiesTotal: cities.reduce((sum, row) => sum + row.count, 0)
  };
};

const getStatistics=asyncHandler(async(req,res)=>{

const stats = await User.aggregate([
  {
    $facet: {
      totalUsers: [
        { $match: { role: 'user' } },
        { $count: 'count' }
      ],

      pendingUsers: [
        { $match: { role: 'user', status: 'pending' } },
        { $count: 'count' }
      ],

      approvedUsers: [
        { $match: { role: 'user', status: 'approved' } },
        { $count: 'count' }
      ],

      rejectedUsers: [
        { $match: { role: 'user', status: 'rejected' } },
        { $count: 'count' }
      ],

      admins: [
        { $match: { role: 'admin' } },
        { $count: 'count' }
      ],

      males: [
        { $match: { profileModel: 'Male' } },
        { $count: 'count' }
      ],

      females: [
        { $match: { profileModel: 'Female' } },
        { $count: 'count' }
      ]
    }
  }
]);

const requests = await Request.countDocuments();
const admins=await User.find({role:'admin'},{name:1,phone:1,email:1});
const charts = await getApplicantsCharts();
const result = {
  numberOfUsers: stats[0].totalUsers[0]?.count || 0,
  pendingUsers: stats[0].pendingUsers[0]?.count || 0,
  approvedUsers: stats[0].approvedUsers[0]?.count || 0,
  rejectedUsers: stats[0].rejectedUsers[0]?.count || 0,
  numberOfAdmins: stats[0].admins[0]?.count || 0,
  Males: stats[0].males[0]?.count || 0,
  Females: stats[0].females[0]?.count || 0,
  requests,
  admins,
  // رسم أعمار المتقدمين ورسم المحافظات
  applicantAges: charts.ages,
  applicantCities: charts.cities,
  applicantAgesTotal: charts.agesTotal,
  applicantCitiesTotal: charts.citiesTotal
};
console.log(result);

    res.status(200).json({
        success: true,
        data:result
    }); 
    
})




module.exports={
  getStatistics
}