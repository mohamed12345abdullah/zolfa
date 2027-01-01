const Male = require('../models/male');
const Female = require('../models/female');

const getFormOptions = (req, res) => {
    res.status(200).json({
        success: true,
        nationalities: Female.schema.path('basicInfo.nationality').enumValues,
        maleNationalities: Male.schema.path('basicInfo.nationality').enumValues,
        femaleNationalities: Female.schema.path('basicInfo.nationality').enumValues,
        cities: Male.schema.path('residence.city').enumValues,
        femaleHijab: Female.schema.path('hijab').enumValues
    });
};

module.exports = { getFormOptions };
