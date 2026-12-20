# -*- coding: utf-8 -*-
"""يسحب الموديل المفتوح (بدون أي تعديل عليه) ويرفع عرض المشروع ثلاثي الأبعاد، ثم يفتح رابطه وينسخه."""
import io
import json
import os
import re
import time

from pyrevit import revit, forms, script
from System.Diagnostics import Process, ProcessStartInfo

import nitaq_showcase as sc

doc = revit.doc
out = script.get_output()

cfg = sc.config()
if not cfg:
    forms.alert(u'الجهاز ده لسه مش متجهّز لرفع العروض.\n\nشغّل ملف التثبيت install.ps1 من فولدر إضافة نطاق، '
                u'وحط مفتاح المهندس اللي استلمته.', title=u'تحديث العرض', exitscript=True)

digits = re.findall(r'\d+', doc.Title)
slug = forms.ask_for_string(
    default='villa-' + digits[0] if digits else 'villa',
    prompt=u'اسم المشروع في الرابط (حروف إنجليزية صغيرة وأرقام وشرطات):',
    title=u'تحديث العرض')
if not slug:
    script.exit()
slug = slug.strip().lower()
if not re.match(r'^[a-z0-9-]{1,60}$', slug):
    forms.alert(u'الاسم يكون حروف إنجليزية صغيرة وأرقام وشرطات فقط، مثل villa-4067.', exitscript=True)

work = os.path.join(sc.WORK, slug)
if not os.path.isdir(work):
    os.makedirs(work)
export_path = os.path.join(work, 'export.json')

# The ceiling the presentation opens with (the client can still switch): ours, or the one modelled
# in Revit. The last choice for this project comes first.
CEIL_OURS, CEIL_REVIT = u'السقف المحسّن (سقف مودرن بسيط)', u'السقف الأصلي (زي الريفيت)'
ceil_file = os.path.join(work, 'ceiling.txt')
last_ceil = io.open(ceil_file, encoding='utf-8').read().strip() if os.path.isfile(ceil_file) else ''
pick = forms.CommandSwitchWindow.show(
    [CEIL_REVIT, CEIL_OURS] if last_ceil == 'revit' else [CEIL_OURS, CEIL_REVIT],
    message=u'السقف اللي يظهر أول ما العرض يفتح:')
if not pick:
    script.exit()
ceiling = 'revit' if pick == CEIL_REVIT else 'cove'
with io.open(ceil_file, 'w', encoding='utf-8') as f:
    f.write(u'revit' if ceiling == 'revit' else u'cove')

# With or without the NITAQ brand (logo, name, WhatsApp, link preview). Last choice first.
BRAND_ON, BRAND_OFF = u'بشعار نطاق', u'من غير أي حاجة تخص نطاق'
brand_file = os.path.join(work, 'brand.txt')
last_brand = io.open(brand_file, encoding='utf-8').read().strip() if os.path.isfile(brand_file) else ''
pick = forms.CommandSwitchWindow.show(
    [BRAND_OFF, BRAND_ON] if last_brand == 'nobrand' else [BRAND_ON, BRAND_OFF],
    message=u'العرض يظهر بشعار نطاق ولا من غيره؟')
if not pick:
    script.exit()
brand = 'nobrand' if pick == BRAND_OFF else 'brand'
with io.open(brand_file, 'w', encoding='utf-8') as f:
    f.write(u'nobrand' if brand == 'nobrand' else u'brand')

# Curtains at the windows or not. Last choice first.
CURT_ON, CURT_OFF = u'بستائر على الشبابيك', u'من غير ستائر'
curt_file = os.path.join(work, 'curtains.txt')
last_curt = io.open(curt_file, encoding='utf-8').read().strip() if os.path.isfile(curt_file) else ''
pick = forms.CommandSwitchWindow.show(
    [CURT_OFF, CURT_ON] if last_curt == 'nocurtains' else [CURT_ON, CURT_OFF],
    message=u'نحط ستائر على الشبابيك؟')
if not pick:
    script.exit()
curtains = 'nocurtains' if pick == CURT_OFF else 'curtains'
with io.open(curt_file, 'w', encoding='utf-8') as f:
    f.write(u'nocurtains' if curtains == 'nocurtains' else u'curtains')
# Hidden LED along the ceiling steps (a design choice, not in Revit). Last choice first.
COVE_OFF, COVE_ON = u'من غير إضاءة مخفية', u'بإضاءة مخفية في حواف السقف'
cove_file = os.path.join(work, 'coveled.txt')
last_cove = io.open(cove_file, encoding='utf-8').read().strip() if os.path.isfile(cove_file) else ''
pick = forms.CommandSwitchWindow.show(
    [COVE_ON, COVE_OFF] if last_cove == 'coveled' else [COVE_OFF, COVE_ON],
    message=u'نحط إضاءة مخفية (LED) في حواف السقف؟')
if not pick:
    script.exit()
coveled = 'coveled' if pick == COVE_ON else 'nocoveled'
with io.open(cove_file, 'w', encoding='utf-8') as f:
    f.write(coveled)
mesh_path = os.path.join(work, 'mesh.json')


def run_node(args):
    info = ProcessStartInfo(sc.node(), args)
    info.WorkingDirectory = sc.TOOLS
    info.UseShellExecute = False
    info.CreateNoWindow = True
    info.RedirectStandardOutput = True
    info.RedirectStandardError = True
    p = Process.Start(info)
    o = p.StandardOutput.ReadToEnd()
    e = p.StandardError.ReadToEnd()
    p.WaitForExit()
    return p.ExitCode, o, e


started = time.time()
try:
    with forms.ProgressBar(title=u'تحديث العرض: قراءة الغرف والمستويات…') as bar:
        bar.update_progress(1, 4)
        data = sc.run_export(doc, 'showcase_export.py', {})
        text = json.dumps(data, ensure_ascii=False)
        with io.open(export_path, 'w', encoding='utf-8') as f:
            f.write(text if isinstance(text, type(u'')) else text.decode('utf-8'))
        bar.title = u'تحديث العرض: قراءة المجسّم والفرش والأبواب…'
        bar.update_progress(2, 4)
        kinds = {f['id']: f['kind'] for f in data['furniture'] if f['kind'] != 'plant' or f['bb']}
        stats = sc.run_export(doc, 'showcase_export_mesh.py', {'out': mesh_path, 'furnitureKinds': kinds})
        bar.title = u'تحديث العرض: تجهيز العرض…'
        bar.update_progress(3, 4)
        config = os.path.join(work, slug + '.config.json')
        code, o, e = run_node(u'showcase_build.mjs "{}" {} "{}" "{}" "{}" {} {} {} {}'.format(
            export_path, slug, config if os.path.isfile(config) else '-', mesh_path, work, ceiling, brand, curtains, coveled))
        if code != 0:
            raise Exception(u'تجهيز العرض:\n' + o + e)
        # Check before upload: errors stop it, warnings are the engineer's call.
        bar.title = u'تحديث العرض: فحص قبل الرفع…'
        if os.path.isfile(os.path.join(sc.TOOLS, 'showcase_check.mjs')):
            code, o, e = run_node(u'showcase_check.mjs {} "{}"'.format(slug, work))
            last = [l for l in o.splitlines() if l.strip().startswith('{')]
            report = json.loads(last[-1]) if last else {'ok': False, 'errors': [{'ar': e or o}], 'warnings': [], 'stats': {}}
        else:  # installed before the check existed: upload as before
            report = {'ok': True, 'errors': [], 'warnings': [], 'stats': {}}
        st = report.get('stats') or {}
        out.print_md(u'**فحص قبل الرفع:** {} دور، {} غرفة، {} اسم فراغ، {} مشهد، {} قطعة فرش، {} م.ب، {} ألف مثلث'.format(
            st.get('levels', '?'), st.get('rooms', '?'), st.get('labels', '?'), st.get('views', '?'), st.get('furniture', '?'),
            st.get('binMB', '?'), int((st.get('triangles') or 0) / 1000)))
        for x in report.get('errors', []):
            out.print_md(u'- ❌ ' + x.get('ar', ''))
        for x in report.get('warnings', []):
            out.print_md(u'- ⚠️ ' + x.get('ar', ''))
        if not report.get('ok'):
            raise Exception(u'الفحص قبل الرفع لقى مشاكل لازم تتصلح الأول (التفاصيل فوق).')
        if report.get('warnings') and not forms.alert(
                u'الفحص لقى {} ملاحظة (التفاصيل في نافذة pyRevit). ترفع برضه؟'.format(len(report['warnings'])),
                title=u'تحديث العرض', yes=True, no=True):
            raise Exception(u'اتلغى الرفع بعد الفحص.')
        change = forms.ask_for_string(default='', prompt=u'إيه اللي اتغيّر في النسخة دي؟ (اختياري، بيظهر للعميل جنب رقم النسخة)',
                                      title=u'تحديث العرض') or u''
        change = change.replace(u'"', u"'").strip()[:200]
        bar.title = u'تحديث العرض: الرفع على السحابة…'
        bar.update_progress(4, 4)
        code, o, e = run_node(u'showcase_publish.mjs upload {} "{}" "" "{}"'.format(slug, work, change))
        last = [l for l in o.splitlines() if l.strip().startswith('{')]
        res = json.loads(last[-1]) if last else {'ok': False, 'error': e or o}
        if not res.get('ok'):
            raise Exception(u'الرفع:\n' + (res.get('error') or e or o))
except Exception as err:
    out.print_md(u'**تعذّر تحديث العرض**\n\n```\n{}\n```'.format(err))
    forms.alert(u'تعذّر تحديث العرض. التفاصيل في نافذة pyRevit.', exitscript=True)

link = res['link']
if brand == 'nobrand':  # the brand-free page: its link preview carries nothing of NITAQ
    link = link.replace(u'/showcase/?', u'/showcase/view.html?')
try:
    from System.Windows.Forms import Clipboard
    Clipboard.SetText(link)
    copied = u' (اتنسخ، تقدر تلصقه مباشرة)'
except Exception:
    copied = u''
Process.Start(link)
out.print_md(u'**تم تحديث عرض {}** (نسخة {}) في {:.0f} ثانية: {} عنصر.\n\nالرابط{}:\n\n{}'.format(
    slug, res.get('version'), time.time() - started, (stats or {}).get('elements', '?'), copied, link))
