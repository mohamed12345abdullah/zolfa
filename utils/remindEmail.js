
const remindEmail = ({ name, url }) => {

    console.log(name,url);
    
    return `
  
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>تذكير بطلب تواصل - زلفي</title>
</head>

<body style="margin:0; padding:0; background-color:#f4f6f8; font-family:Tahoma, Arial, sans-serif;">

    <table width="100%" cellpadding="0" cellspacing="0" border="0"
        style="background-color:#f4f6f8; padding:35px 15px;">
        <tr>
            <td align="center">

                <table width="100%" cellpadding="0" cellspacing="0" border="0"
                    style="max-width:560px; background:#ffffff; border-radius:12px; overflow:hidden;">

                    <!-- Header -->
                    <tr>
                        <td align="center"
                            style="padding:30px 20px; background:#16a34a;">
                            <h1 style="margin:0; color:#ffffff; font-size:30px;">
                                زلفي
                            </h1>
                            <p style="margin:8px 0 0; color:#eafff0; font-size:14px;">
                                فرص جديدة تبدأ بتواصل
                            </p>
                        </td>
                    </tr>

                    <!-- Content -->
                    <tr>
                        <td style="padding:35px 30px; text-align:right;">

                            <h2 style="margin:0 0 22px; color:#1f2937; font-size:22px;">
                                لديك طلب تواصل بانتظار ردك!
                            </h2>

                            <p style="color:#4b5563; font-size:15px; line-height:2;">
                             أهلًا بك ${name}
                            </p>

                            <p style="color:#4b5563; font-size:15px; line-height:2;">
                                نود تذكيرك بأن هناك شخصًا قام بإرسال طلب تواصل إليك
                                عبر منصة <strong>زلفي</strong>، ولم يتلقَّ ردك حتى الآن.
                            </p>

                            <p style="color:#4b5563; font-size:15px; line-height:2;">
                                ربما تكون هذه فرصة جديدة للتعارف والتواصل،
                                لذلك ندعوك لمراجعة الطلب والرد عليه عندما يكون لديك وقت.
                            </p>

                            <!-- Button -->
                            <table width="100%" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                    <td align="center" style="padding:25px 0;">
                                        <a href="${url}"
                                            style="display:inline-block;
                                            background:#16a34a;
                                            color:#ffffff;
                                            text-decoration:none;
                                            padding:14px 32px;
                                            border-radius:7px;
                                            font-size:15px;
                                            font-weight:bold;">
                                            مراجعة طلبات التواصل
                                        </a>
                                    </td>
                                </tr>
                            </table>

                            <p style="color:#6b7280; font-size:14px; line-height:2;">
                                شكرًا لكونك جزءًا من مجتمع زلفي ❤️
                            </p>

                            <p style="color:#374151; font-size:14px; line-height:2;">
                                مع تحياتنا،<br>
                                <strong>فريق زلفي</strong>
                            </p>

                        </td>
                    </tr>

                    <!-- Footer -->
                    <tr>
                        <td align="center"
                            style="background:#f9fafb; padding:22px; border-top:1px solid #eeeeee;">

                            <p style="margin:0; color:#9ca3af; font-size:12px;">
                                هذه رسالة تلقائية من منصة زلفي.
                            </p>

                            <p style="margin:10px 0 0; color:#9ca3af; font-size:12px;">
                                © زلفي - جميع الحقوق محفوظة
                            </p>

                        </td>
                    </tr>

                </table>

            </td>
        </tr>
    </table>

</body>
</html>

    `;
};

module.exports = remindEmail;
