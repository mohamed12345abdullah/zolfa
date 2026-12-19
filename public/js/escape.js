/* ================= هروب النصوص (HTML escaping) =================
   دالة واحدة بتستخدمها كل الصفحات قبل ما تحط أي قيمة جوه HTML.
   الهدف: أي بيانات جاية من المستخدم (اسم، مدينة، نبذة، ملاحظات...)
   تتعرض كنص عادي، مش ككود.

   قبل كده dashboard.html و profile.html كانوا بيحطوا القيم زي ما هي جوه
   innerHTML، فأي حد يقدر يحط <img src=x onerror=...> في استمارته، والكود
   ده بيشتغل في جلسة أي حد يفتح الصفحة — بما فيهم الأدمن.

   الاستخدام: window.ZolfaEsc.esc(value)
*/
(function (global) {
  'use strict';

  const REPLACEMENTS = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
    '`': '&#96;'
  };

  // أي قيمة (نص، رقم، null، undefined) بترجع كنص آمن للعرض
  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"'`]/g, function (ch) {
      return REPLACEMENTS[ch];
    });
  }

  // أرقام التليفون في الروابط (زي wa.me): أرقام بس، مفيش أي حاجة تانية
  function digits(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/[^0-9]/g, '');
  }

  // معرّفات (زي _id بتاع الاستمارة) لما تتحط جوه onclick="fn('...')":
  // حروف وأرقام وشرطة بس، فأي حاجة تانية بتتشال. الـ ObjectId بيمر زي ما هو.
  function id(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/[^A-Za-z0-9_-]/g, '');
  }

  global.ZolfaEsc = { esc: esc, digits: digits, id: id };
})(window);
