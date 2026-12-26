# -*- coding: utf-8 -*-
"""يسحب الموديل المفتوح (بدون أي تعديل عليه) ويرفع عرض المشروع ثلاثي الأبعاد، ثم يفتح رابطه وينسخه."""
import io
import json
import os
import re
import time
import traceback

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

# Every export choice in one list of ticks (user, 2026-12-20): ticked shows, unticked does not.
# Each project remembers its last ticks (one small file per choice in its work folder).
def last(name, on_value, default):
    f = os.path.join(work, name + '.txt')
    if not os.path.isfile(f):
        return default
    return io.open(f, encoding='utf-8').read().strip() == on_value


def keep(name, value):
    with io.open(os.path.join(work, name + '.txt'), 'w', encoding='utf-8') as f:
        f.write(value)


OPT_CEIL = u'السقف الأصلي زي الريفيت (من غير علامة: السقف المحسّن المودرن)'
OPT_COVE = u'إضاءة مخفية (LED) في حواف السقف'
OPT_CURT = u'ستائر على الشبابيك'
OPT_FURN = u'الفرش ظاهر أول ما العرض يفتح (العميل يقدر يظهره ويخفيه)'
OPT_BRAND = u'شعار نطاق وبيانات التواصل'
choices = [
    forms.TemplateListItem(OPT_CEIL, checked=last('ceiling', u'revit', False)),
    forms.TemplateListItem(OPT_COVE, checked=last('coveled', u'coveled', False)),
    forms.TemplateListItem(OPT_CURT, checked=last('curtains', u'curtains', True)),
    forms.TemplateListItem(OPT_FURN, checked=last('furniture', u'furn', True)),
    forms.TemplateListItem(OPT_BRAND, checked=last('brand', u'brand', True)),
]
ticked = forms.SelectFromList.show(choices, multiselect=True, title=u'تحديث العرض: اللي يظهر في العرض',
                                   button_name=u'تصدير ورفع', width=560, height=420, return_all=True)
if ticked is None:  # closed without exporting
    script.exit()
ticked = set(x.item for x in ticked if x.state)  # the ticks themselves (a highlighted row is not a tick)
ceiling = 'revit' if OPT_CEIL in ticked else 'cove'
coveled = 'coveled' if OPT_COVE in ticked else 'nocoveled'
curtains = 'curtains' if OPT_CURT in ticked else 'nocurtains'
furniture = 'furn' if OPT_FURN in ticked else 'nofurn'
brand = 'brand' if OPT_BRAND in ticked else 'nobrand'
keep('ceiling', u'revit' if ceiling == 'revit' else u'cove')
keep('coveled', coveled)
keep('curtains', curtains)
keep('furniture', furniture)
keep('brand', brand)
mesh_path = os.path.join(work, 'mesh.json')


def run_node(args):
    info = ProcessStartInfo(sc.node(), args)
    info.WorkingDirectory = sc.TOOLS
    info.UseShellExecute = False
    info.CreateNoWindow = True
    info.RedirectStandardOutput = True
    info.RedirectStandardError = True
    # node writes UTF-8; Revit 2026 (.NET 8) reads the console code page and garbled the Arabic
    from System.Text import Encoding
    info.StandardOutputEncoding = Encoding.UTF8
    info.StandardErrorEncoding = Encoding.UTF8
    p = Process.Start(info)
    # both at once: reading one to its end first can hang when node fills the other
    err = p.StandardError.ReadToEndAsync()
    o = p.StandardOutput.ReadToEnd()
    e = err.Result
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
        code, o, e = run_node(u'showcase_build.mjs "{}" {} "{}" "{}" "{}" {} {} {} {} {}'.format(
            export_path, slug, config if os.path.isfile(config) else '-', mesh_path, work, ceiling, brand, curtains, coveled, furniture))
        if code != 0:
            raise Exception(u'تجهيز العرض:\n' + o + e)
        for l in o.splitlines():  # the NQ materials' images (see the "دليل الخامات" button)
            if 'material image' in l:
                out.print_md(u'**خامات NQ:** ' + l.strip())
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
        for x in report.get('notices', []):
            out.print_md(u'- ℹ️ ' + x.get('ar', ''))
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
    # the reason stands in the message itself, and stays in error.txt with the line it came from
    try:
        why = u'%s' % err
    except Exception:
        why = type(err).__name__
    try:
        trace = traceback.format_exc()
        trace = trace if isinstance(trace, type(u'')) else trace.decode('utf-8', 'replace')
        with io.open(os.path.join(work, 'error.txt'), 'w', encoding='utf-8') as f:
            f.write(u'%s\nRevit %s, %s\n\n%s\n\n%s' % (time.strftime('%Y-%m-%d %H:%M'), doc.Application.VersionNumber, doc.ActiveView.Name, why, trace))
    except Exception:
        trace = u''
    out.print_md(u'**تعذّر تحديث العرض**\n\n```\n{}\n\n{}\n```'.format(why, trace))
    forms.alert(u'تعذّر تحديث العرض.\n\n{}'.format(why.strip()[:400] or type(err).__name__),
                sub_msg=u'السبب بالتفصيل محفوظ في:\n' + os.path.join(work, 'error.txt'), exitscript=True)

link = res['link']
if brand == 'nobrand':  # the brand-free page: its link preview carries nothing of NITAQ
    link = link.replace(u'/showcase/?', u'/showcase/view.html?')
try:
    from System.Windows.Forms import Clipboard
    Clipboard.SetText(link)
    copied = u' (اتنسخ، تقدر تلصقه مباشرة)'
except Exception:
    copied = u''
try:  # Revit 2026 (.NET 8) cannot start a URL as a process unless the shell opens it
    web = ProcessStartInfo(link)
    web.UseShellExecute = True
    Process.Start(web)
except Exception:
    pass  # the link is printed below and on the clipboard
out.print_md(u'**تم تحديث عرض {}** (نسخة {}) في {:.0f} ثانية: {} عنصر.\n\nالرابط{}:\n\n{}'.format(
    slug, res.get('version'), time.time() - started, (stats or {}).get('elements', '?'), copied, link))
