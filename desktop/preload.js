'use strict';

// طبقة عزل آمنة: لا نكشف Node للصفحة. نكتفي بتمرير معلومات بسيطة.
const { contextBridge } = require('electron');

// رقم الإصدار يُمرَّر من الـmain عبر additionalArguments (مضمون في النسخة المثبّتة)
const versionArg = process.argv.find((a) => a.startsWith('--nitaq-version='));
const version = versionArg ? versionArg.slice('--nitaq-version='.length) : '';

contextBridge.exposeInMainWorld('nitaqDesktop', {
  isDesktop: true,
  version
});
