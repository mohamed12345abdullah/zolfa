const User = require('../models/user');
const Request = require('../models/request');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const sendEmail = require('../utils/sendEmail');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { generateToken, verifyToken, generateChangePasswordToken, verifyChangePasswordToken } = require('../middlewares/jwt');
const path = require('path');
const fs = require('fs').promises;
const Logger = require('../utils/logger');
const normalizePhone = require('../utils/normalizePhone');



const emailORphone=(data)=>{
    if(data.includes("@")){
        return "email"
    }
    else{
        return "phone"
    }
}

const sendVerificationEmail = async (email, name, verificationUrl) => {
    try {
        let emailTemplate = await fs.readFile(
            path.join(__dirname, '../public/email/verification.html'),
            'utf8'
    );
    
    emailTemplate = emailTemplate
        .replace(/\{\{name\}\}/g, name)
        .replace(/\{\{verificationUrl\}\}/g, verificationUrl)
        .replace(/\{\{logoUrl\}\}/g, `${process.env.BASE_URL}/images/logo.png`)
        .replace(/\{\{year\}\}/g, new Date().getFullYear().toString());

    await sendEmail({
        email,
        subject: 'Verify your email address',
        html: emailTemplate
    }); 
    return true;
    } catch (error) {
        Logger.error('Error sending verification email', error);
        return new AppError('Failed to send verification email. Please try again', 500);
    }
};  

const sendVerificationChangePasswordEmail = async (email, name, verificationUrl) => {
    try {
        let emailTemplate = await fs.readFile(
            path.join(__dirname, '../public/email/verificationChangePassword.html'),
            'utf8'
    );
    
    emailTemplate = emailTemplate
        .replace(/\{\{name\}\}/g, name)
        .replace(/\{\{verificationUrl\}\}/g, verificationUrl)
        .replace(/\{\{year\}\}/g, new Date().getFullYear().toString());

    await sendEmail({
        email,
        subject: 'Verify your email address to change password',
        html: emailTemplate
    }); 
    return true;
    } catch (error) {
        Logger.error('Error sending verification email', error);
        return new AppError('Failed to send verification email. Please try again', 500);
    }
};  

// بترجع صفحة من مجلد email/responses بعد استبدال القيم اللي جوها
const renderEmailPage = async (res, fileName, replacements = {}) => {
    let html = await fs.readFile(
        path.join(__dirname, `../public/email/responses/${fileName}`),
        'utf8'
    );
    Object.entries(replacements).forEach(([key, value]) => {
        html = html.replace(key, value);
    });
    return res.end(html);
};

const authController = {
    // تسجيل مستخدم جديد
    // register: asyncHandler(async (req, res) => {
    //     const { email, password, name ,phone} = req.body;
    //     const existingUser = await User.findOne({ email });
    //     if (existingUser ) {
    //         throw new AppError('user already exists  ', 400);
    //     }
    //     // إنشاء المستخدم الجديد
    //     const verificationToken =await generateToken({ email , name ,password,phone}  , '30m');

    //     const verificationUrl = `${process.env.BASE_URL}/api/auth/verify-email/${verificationToken}`;
        
       
    //     const emailSent = await sendVerificationEmail(email, name, verificationUrl);
    //     if (emailSent instanceof AppError) {
    //         throw emailSent;
    //     }

    //     res.status(201).json({
    //         success: true,
    //         message: 'تم إنشاء الحساب بنجاح. من فضلك تحقق من بريدك الإلكتروني (بما في ذلك قسم الرسائل غير المهمة) لتفعيل الحساب.'
    //     });

    // }),

register: asyncHandler(async (req, res) => {
    const { email, password, name ,phone, age} = req.body;

    // العمر بيتبعت من فورم التسجيل. لو جاي، لازم يكون رقم صحيح بين 18 و 100؛
    // ولو مش جاي (نسخة قديمة من الصفحة في كاش المتصفح مثلًا) بنكمل من غيره
    // بدل ما نكسر التسجيل.
    let parsedAge;
    if (age !== undefined && age !== null && String(age).trim() !== '') {
        parsedAge = Number(age);
        if (!Number.isInteger(parsedAge) || parsedAge < 18 || parsedAge > 100) {
            throw new AppError('العمر لازم يكون رقم صحيح بين 18 و 100', 400);
        }
    }

    const existingUser = await User.findOne({ $or: [{ email }, { phone }] });
    if (existingUser ) {
        throw new AppError('user already exists  ', 400);
    }
    // إنشاء المستخدم الجديد
    const verificationToken =await generateToken({ email , name ,password,phone}  , '30m');

    const verificationUrl = `${process.env.BASE_URL}/api/auth/verify-email/${verificationToken}`;
   
   
    // const emailSent = await sendVerificationEmail(email, name, verificationUrl);
    // if (emailSent instanceof AppError) {
    //     throw emailSent;
    // }

    // إنشاء المستخدم الجديد
    const hashedPassword=bcrypt.hashSync(password, 10); 

    const user = await User.create({
        email,
        password:hashedPassword,
        name,
        phone,
        age: parsedAge,
        isVerified: false
    });

    res.status(201).json({
        success: true,
        message: 'تم إنشاء الحساب بنجاح. من فضلك تحقق من بريدك الإلكتروني (بما في ذلك قسم الرسائل غير المهمة) لتفعيل الحساب.'
    });

}),




    // تسجيل الدخول
    login: asyncHandler(async (req, res) => {
        let { email, password ,rememberMe } = req.body;  
        const type=emailORphone(email);
        if(type=="phone"){
            email = normalizePhone(email);
        }
        let user = await User.findOne({ [type]: email })
        .select('+password')
        .populate('profileRef')
        .populate('requestsReceived')
  
        if (!user ) {
            throw new AppError('user not found', 401);
        }
        if (!(await user.comparePassword(password)) ) {
            throw new AppError('wrong password', 401);
        }
        
        // إنشاء توكن جديد وتحديث التوكن القديم
        const authToken = generateToken({ id: user._id },rememberMe?  '':'1d');
        user.authToken = authToken;
        await user.save();

        // التوكن بيتحفظ في الداتابيز (user.authToken) لكن مش بيرجع جوه
        // بيانات المستخدم. الرد فيه التوكن في الحقل token فوق، والحقل
        // اللي جوه user بيتشال هنا زي ما بنشيل الهاش بالظبط
        user.authToken = undefined;
        if (!user) throw new AppError('User not found', 404);
        
        if(user.profileModel == 'Male' || user.profileModel == 'Female'){
            await user.populate('profileRef')
                    // .populate('requestsReceived');
        }

        // بنشيل الهاش من الأوبجكت قبل ما يترجع في الـ response
        user.password = undefined;

        // الرد ده بيخص المستخدم نفسه (هو اللي سجل دخول دلوقتي)، فبنقول
        // لميدلوير redactProfiles إن اللي بيشوف الرد هو صاحب الاستمارة،
        // علشان يشوف بياناته كاملة زي ما هي
        res.locals.profileViewer = user;

        res.status(200).json({
            success: true,
            token: authToken,
            user,
            message: 'تم تسجيل الدخول بنجاح'
        });
    }),

    // تفعيل الحساب
    verifyEmail: asyncHandler(async (req, res) => {
        const { token } = req.params;

        try {
            // التحقق من التوكن
            const decoded = verifyToken(token);
            if( !decoded){
                throw new AppError('Invalid token', 401);
            }
            const { email} = decoded;
            const existingUser=await User.findOne({email});
            
            if (!existingUser) {
                throw new AppError('user not found', 404);
            }

            existingUser.isVerified = true;
            await existingUser.save();
            
            // قراءة صفحة النجاح
            let successHtml = await fs.readFile(
                path.join(__dirname, '../public/email/responses/success.html'),
                'utf8'
            );
            successHtml = successHtml.replace('{{message}}', 'تم التحقق من بريدك الإلكتروني بنجاح');
            
            // إرسال صفحة النجاح
            res.send(successHtml);

        } catch (error) {
            // في حالة وجود خطأ في التوكن
            const errorHtml = await fs.readFile(
                path.join(__dirname, '../public/email/responses/error.html'),
                'utf8'
            );
            
            // إرسال صفحة الخطأ مع رسالة الخطأ
            res.send(
                errorHtml.replace('{{errorMessage}}', error.message )
            );
        }
    }),



    verifyToken:asyncHandler(async (req, res) => {
        const userId = req.user._id;
        let user = await User.findById(userId)
        .populate('profileRef');
        
        if (!user) throw new AppError('User not found', 404);
        


        
        res.status(200).json({ 
            success: true,
            user,
            message: 'token is valid'
        });
    }),

    requestChangePassword: asyncHandler(async (req, res) => {
        const { email } = req.body;
    
        const user = await User.findOne({ email });
        if (!user) {
            // علشان ما نديش معلومة أصلاً لو الإيميل موجود ولا لأ
            return res.status(200).json({
                success: true,
                message: 'if email is valid we will send you a verification link'
            });
        }
    
        // نولد توكن خاص بتغيير الباسورد (سر تاني + صلاحية 15 دقيقة + غرض محدد)
        const verificationToken = generateChangePasswordToken(email);
    
        // نحفظ في الداتا بيز إن فيه توكن مستخدم
        user.resetPasswordTokenUsed = false;
        await user.save();
    
        const verificationUrl = `${process.env.BASE_URL}/api/auth/verifyChangePassword?token=${verificationToken}`;
    
        const emailSent = await sendVerificationChangePasswordEmail(email, user.name, verificationUrl);
        if (emailSent instanceof AppError) {
            throw emailSent;
        }
    
        res.status(200).json({
            success: true,
            message: 'if email is valid we will send you a verification link'
        });
    }),
    


    verifyChangePassword: asyncHandler(async (req, res) => {
        const { token } = req.query;

        let decoded;
        try {
            decoded = verifyChangePasswordToken(token);
        } catch (error) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'رابط غير صالح أو منتهي الصلاحية'
            });
        }

        // حماية إضافية: لو مفيش إيميل جوه التوكن مش بنكمل
        // (قبل كده كان findOne({ email: undefined }) بيرجع أول مستخدم في الداتابيز)
        if (!decoded.email) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'رابط غير صالح أو منتهي الصلاحية'
            });
        }

        const { email } = decoded;
        const user = await User.findOne({ email });

        if (!user || user.resetPasswordTokenUsed) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'رابط غير صالح أو منتهي الصلاحية'
            });
        }

        // نعرض صفحة تغيير الباسورد
        return renderEmailPage(res, 'changePasswordPage.html', {
            '{{verificationUrl}}': `${process.env.BASE_URL}/api/auth/changePassword?token=${token}`
        });
    }),
    

    changePassword: asyncHandler(async (req, res) => {
        const { token } = req.query;

        let decoded;
        try {
            decoded = verifyChangePasswordToken(token);
        } catch (error) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'رابط غير صالح أو منتهي الصلاحية'
            });
        }

        if (!decoded.email) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'رابط غير صالح أو منتهي الصلاحية'
            });
        }

        const { email } = decoded;
        const user = await User.findOne({ email });

        if (!user || user.resetPasswordTokenUsed) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'رابط غير صالح أو منتهي الصلاحية'
            });
        }

        const { password, confirmPassword } = req.body;

        if (!password || password.length < 8) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'كلمة المرور لازم تكون 8 حروف أو أكتر'
            });
        }

        if (password !== confirmPassword) {
            return renderEmailPage(res, 'error.html', {
                '{{errorMessage}}': 'كلمات المرور غير متطابقة'
            });
        }

        user.password = bcrypt.hashSync(password, 10);
        user.resetPasswordTokenUsed = true;
        await user.save();

        return renderEmailPage(res, 'success.html', {
            '{{message}}': 'تم تغيير كلمة المرور بنجاح'
        });
    }),
    


};


const sendEmailtoAllUsers =asyncHandler(async (subject, message) => {
    console.log('sendEmailtoAllUsers');
    const users = await User.find({email:'mohamed12345abdullah@gmail.com'});
    // console.log(users.length);
    const html=`
    <div>
        <h1> easy register and login </h1>
        <p>now you can login to your account with one click by clicking on continue with google or continue with facebook</p>
        <button> <a href="https://zolfa.vercel.app/login"> go to log in page </a></button>
    </div>
    `
    for (const user of users) {
        console.log(user.email);
        await sendEmail(
            {
                email: user.email,
                subject,
                message,
                html
            }
        );
    }
});
// sendEmailtoAllUsers('easy register and login', 'now you can login to your account with one click by clicking on continue with google or continue with facebook');





module.exports = authController; 