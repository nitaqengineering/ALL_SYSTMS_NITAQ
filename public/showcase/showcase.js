/* NITAQ Showcase — interactive 3D project viewer.
   Reads window.NITAQ_SHOWCASE (see data/sample-villa.js for the shape). */
(function () {
  'use strict';
  var D = window.NITAQ_SHOWCASE;
  var $ = function (id) { return document.getElementById(id); };
  /* Without the NITAQ brand (user, 2026-12-19: some links go out with nothing that says NITAQ):
     chosen at export (D.brand === false) or by the brand-free page view.html. No logo, no NITAQ
     icon, title, WhatsApp buttons or name; the notes still reach the office through the cloud. */
  var BRAND = !(window.NITAQ_UNBRANDED || (D && D.brand === false));
  if (!BRAND) {
    document.documentElement.classList.add('nobrand');
    var fav = document.querySelector('link[rel~="icon"]'); if (fav) fav.href = 'data:,';
  }
  if (!D || !window.THREE) {
    $('stage').innerHTML = '<div class="err">تعذّر تحميل العرض ثلاثي الأبعاد.</div>';
    return;
  }

  var debugParams = new URLSearchParams(location.search);
  var warmRays = function () {}; // see fast rays below
  var FRESH = debugParams.get('look') !== 'old'; // the 2026-12-23 exterior look (clear day, lit night, garden); ?look=old shows the one before
  /* Fast rays. Three r128 tests a ray against every triangle of every mesh it may touch: dressing five desks
     took 20 s of the 4067 load and each walking frame spent 9 ms on the floor and wall probes. Here a mesh
     that is asked often gets a tree of boxes over its triangles, and three's own raycast then runs on the few
     triangles whose box the ray crosses (through drawRange), so every hit is exactly the one it gave before.
     The tree is rebuilt when the positions or the index change (their version). ?rays=old turns it off. */
  if (debugParams.get('rays') !== 'old') (function () {
    var slowRaycast = THREE.Mesh.prototype.raycast, LEAF = 6, MIN_TRIS = 300, WARM = 3;
    var ball = new THREE.Sphere(), inv = new THREE.Matrix4(), lray = new THREE.Ray(), o = new Float64Array(3), d = new Float64Array(3), stack = [];
    function build(g) {
      var p = g.attributes.position, ix = g.index, n = Math.floor((ix ? ix.count : p.count) / 3);
      var tb = new Float32Array(n * 6), order = new Uint32Array(n), box = [], kid = [], first = [], count = [];
      for (var t = 0; t < n; t++) {
        order[t] = t;
        for (var a = 0; a < 3; a++) { tb[t * 6 + a] = Infinity; tb[t * 6 + 3 + a] = -Infinity; }
        for (var k = 0; k < 3; k++) {
          var v = ix ? ix.getX(t * 3 + k) : t * 3 + k, q = t * 6, x = p.getX(v), y = p.getY(v), z = p.getZ(v);
          if (x < tb[q]) tb[q] = x; if (y < tb[q + 1]) tb[q + 1] = y; if (z < tb[q + 2]) tb[q + 2] = z;
          if (x > tb[q + 3]) tb[q + 3] = x; if (y > tb[q + 4]) tb[q + 4] = y; if (z > tb[q + 5]) tb[q + 5] = z;
        }
      }
      function node(s, e) {
        var id = kid.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], i, a, j;
        for (i = s; i < e; i++) { j = order[i] * 6; for (a = 0; a < 3; a++) { if (tb[j + a] < b[a]) b[a] = tb[j + a]; if (tb[j + 3 + a] > b[a + 3]) b[a + 3] = tb[j + 3 + a]; } }
        for (a = 0; a < 6; a++) box.push(b[a]);
        kid.push(0); first.push(s); count.push(e - s);
        return id;
      }
      var todo = [node(0, n)];
      while (todo.length) {
        var id = todo.pop(), s = first[id], e = s + count[id];
        if (e - s <= LEAF) continue;
        var c = id * 6, ax = 0, w = box[c + 3] - box[c];
        for (a = 1; a < 3; a++) if (box[c + 3 + a] - box[c + a] > w) { w = box[c + 3 + a] - box[c + a]; ax = a; }
        var mid = box[c + ax] + box[c + 3 + ax], i = s, j = e - 1; // twice the middle, against twice the triangle's middle
        while (i <= j) {
          var ti = order[i] * 6;
          if (tb[ti + ax] + tb[ti + 3 + ax] < mid) i++; else { var sw = order[i]; order[i] = order[j]; order[j] = sw; j--; }
        }
        if (i === s || i === e) i = (s + e) >> 1; // all on one side: halve the list
        var l = node(s, i), r = node(i, e); // always one after the other
        kid[id] = l; todo.push(l, r);
      }
      return { box: new Float32Array(box), kid: new Uint32Array(kid), first: new Uint32Array(first), count: new Uint32Array(count), order: order, eps: 1e-5 * Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2], 1e-6) };
    }
    function treeOf(g, now) {
      var p = g.attributes.position, ix = g.index, c = g._rays;
      if (!c || c.p !== p || c.pv !== p.version || c.ix !== ix || c.iv !== (ix ? ix.version : 0)) c = g._rays = { p: p, pv: p.version, ix: ix, iv: ix ? ix.version : 0, asked: 0, tree: null };
      if (!c.tree && (now || ++c.asked > WARM)) c.tree = build(g);
      return c.tree;
    }
    function crosses(T, id, near, far) {
      var c = id * 6, t0 = near, t1 = far;
      for (var a = 0; a < 3; a++) {
        var lo = T.box[c + a] - T.eps, hi = T.box[c + 3 + a] + T.eps;
        if (d[a] === 0) { if (o[a] < lo || o[a] > hi) return false; continue; }
        var u = (lo - o[a]) / d[a], w = (hi - o[a]) / d[a]; if (u > w) { var sw = u; u = w; w = sw; }
        if (u > t0) t0 = u; if (w < t1) t1 = w;
        if (t0 > t1) return false;
      }
      return true;
    }
    function big(m) {
      var g = m.geometry, p = g && g.attributes && g.attributes.position;
      return !!p && !m.isSkinnedMesh && !(g.morphAttributes && g.morphAttributes.position) && (g.index ? g.index.count : p.count) >= MIN_TRIS * 3 && g.drawRange.start === 0 && g.drawRange.count === Infinity;
    }
    THREE.Mesh.prototype.raycast = function (rc, out) {
      if (!big(this)) return slowRaycast.call(this, rc, out);
      var g = this.geometry;
      if (g.boundingSphere === null) g.computeBoundingSphere();
      if (!rc.ray.intersectsSphere(ball.copy(g.boundingSphere).applyMatrix4(this.matrixWorld))) return;
      var T = treeOf(g); if (!T) return slowRaycast.call(this, rc, out);
      inv.copy(this.matrixWorld).invert(); lray.origin.copy(rc.ray.origin).applyMatrix4(inv);
      // the direction is not made unit length: along it the distance stays in world metres, as near and far
      var e = inv.elements, w = rc.ray.direction;
      o[0] = lray.origin.x; o[1] = lray.origin.y; o[2] = lray.origin.z;
      d[0] = e[0] * w.x + e[4] * w.y + e[8] * w.z; d[1] = e[1] * w.x + e[5] * w.y + e[9] * w.z; d[2] = e[2] * w.x + e[6] * w.y + e[10] * w.z;
      var near = rc.near - 1e-3, far = rc.far + 1e-3, hits = [];
      stack.length = 0; stack.push(0);
      while (stack.length) {
        var id = stack.pop(); if (!crosses(T, id, near, far)) continue;
        if (T.kid[id]) stack.push(T.kid[id], T.kid[id] + 1);
        else for (var i = T.first[id], n = i + T.count[id]; i < n; i++) hits.push(T.order[i]);
      }
      if (!hits.length) return;
      hits.sort(function (a, b) { return a - b; }); // three's own order, so equal distances sort as before
      var dr = g.drawRange;
      try {
        for (var h = 0; h < hits.length;) { var s = hits[h], k = h + 1; while (k < hits.length && hits[k] === hits[k - 1] + 1) k++; dr.start = s * 3; dr.count = (k - h) * 3; slowRaycast.call(this, rc, out); h = k; }
      } finally { dr.start = 0; dr.count = Infinity; }
    };
    warmRays = function (meshes) { // the walker's meshes, a few milliseconds at a time, so the first steps never wait
      var list = meshes.filter(big);
      (function next() { var t0 = performance.now(); while (list.length && performance.now() - t0 < 6) treeOf(list.pop().geometry, true); if (list.length) setTimeout(next, 30); })();
    };
  })();
  // Photo materials (textures/, CC0 scans from ambientCG): see photoUpgrade. ?photos=off keeps the drawn patterns.
  var photoDir = new URL('textures/', document.currentScript.src), PHOTOS_ON = debugParams.get('photos') !== 'off';
  var perfEnabled = debugParams.has('debug');
  var perfSamples = [], perfPending = null, perfPanel = null;
  var buildTimes = {};
  function timed(name, fn) { // debug only: where the furniture build spends its time (perf().build)
    if (!perfEnabled) return fn();
    var t0 = performance.now(), out = fn();
    buildTimes[name] = Math.round((buildTimes[name] || 0) + performance.now() - t0);
    return out;
  }
  function perfMark(name) {
    if (perfEnabled) performance.mark('showcase:' + name);
  }
  function perf() {
    var meshes = 0, materials = new Set(), lights = {};
    scene.traverseVisible(function (object) {
      if (object.isMesh) {
        meshes++;
        [].concat(object.material).forEach(function (material) { materials.add(material); });
      }
      if (object.isLight) lights[object.type] = (lights[object.type] || 0) + 1;
    });
    var info = renderer.info, times = perfSamples.slice().sort(function (a, b) { return a - b; });
    return {
      visible: !document.hidden, walk: S.walk, samples: times.length,
      medianMs: times.length ? times[Math.ceil(times.length * 0.5) - 1] : null,
      p95Ms: times.length ? times[Math.ceil(times.length * 0.95) - 1] : null,
      calls: info.render.calls, triangles: info.render.triangles,
      programs: info.programs.length, geometries: info.memory.geometries,
      textures: info.memory.textures, visibleMeshes: meshes, materials: materials.size,
      lights: lights, build: buildTimes, heapBytes: performance.memory ? performance.memory.usedJSHeapSize : null,
      timeline: Object.fromEntries(performance.getEntriesByType('mark').filter(function (entry) {
        return entry.name.startsWith('showcase:');
      }).map(function (entry) { return [entry.name.slice(9), Math.round(entry.startTime)]; }))
    };
  }
  function measurePerf() {
    if (perfPending || !S.walk || !meshReady || document.hidden) return Promise.reject(new Error('Open the loaded viewer in visible walk mode'));
    perfSamples = [];
    return new Promise(function (resolve, reject) { perfPending = { resolve: resolve, reject: reject }; });
  }
  function finishPerfFrame(start) {
    if (!perfPending) return;
    if (start === null) {
      perfPending.reject(new Error('Measurement interrupted'));
      perfPending = null;
      return;
    }
    renderer.getContext().finish();
    perfSamples.push(performance.now() - start);
    if (perfSamples.length === 120) {
      var result = perf();
      perfPending.resolve(result);
      perfPending = null;
      if (perfPanel) {
        perfPanel.textContent = result.calls + ' calls · ' + result.triangles + ' tris · ' +
          result.medianMs.toFixed(1) + ' ms median · ' + result.p95Ms.toFixed(1) + ' ms p95';
      }
    }
  }

  var STR = {
    ar: { k: 'عرض تفاعلي', sample: 'نموذج تجريبي', night: 'مغرب', day: 'نهار', enter: 'ادخل المبنى', explore: 'استكشف المجسم', lang: 'EN', pExt: 'الخارج', pTools: 'الأدوات', pInfo: 'التفاصيل', pBook: 'احجز معاينة', pWalk: 'تجوّل حر', pWalkOff: 'خروج من التجوّل', pRooms: 'الفراغات', menu: 'القائمة', mShow: 'إظهار', mTools: 'أدوات', mSave: 'صور وفيديو', mMore: 'عام', walkSet: 'إعدادات المشي', two: 'خطوط مستقيمة (Two-Point)', fullS: 'ملء الشاشة', langName: 'English', tourG: 'جولة إرشادية', resetV: 'إعادة العرض',
      rotate: 'دوران', walk: 'تجوّل', doll: 'مجسّم', plan: 'مسقط', walls: 'جدران كاملة', reset: 'إعادة', furn: 'الفرش', garden: 'زرع وإنارة مقترحة', palms: 'نخل',
      photo: 'تصدير صورة', photoSize: 'دقة الصورة · الضلع الأطول', photoRender: 'جهّز الصورة', photoSave: 'تنزيل PNG',
      photoClose: 'إغلاق', photoBusy: 'جاري تجهيز الرندر…', photoPreview: 'معاينة الصورة المصدّرة',
      photoError: 'تعذّر تجهيز الصورة. جرّب دقة HD لو كنت مختار 4K.',
      loading: 'جاري تحميل المجسّم…',
      tour: 'جولة', prev: 'السابق', next: 'التالي', tourEnd: 'إنهاء الجولة', play: 'تشغيل تلقائي', pause: 'إيقاف', close: 'إغلاق', tourNone: 'لا توجد محطات للجولة في هذا المشروع',
      measure: 'قياس', measureHint: 'اضغط على نقطتين للقياس', horiz: 'أفقي', vert: 'رأسي',
      note: 'ملاحظة', noteHint: 'اضغط على المكان اللي عايز تعلّق عليه', noteNew: 'ملاحظة جديدة', notePh: 'اكتب ملاحظتك هنا…', noteWho: 'اسمك (اختياري)',
      save: 'حفظ', cancel: 'إلغاء', delete: 'حذف', notes: 'ملاحظاتك', noteSend: 'إرسال الملاحظات لنطاق', noteSendPlain: 'إرسال الملاحظات', noteEmpty: 'اضغط "ملاحظة" ثم المكان في المجسّم لإضافة ملاحظة.',
      noteSaved: 'اتحفظت الملاحظة', noteLocal: 'اتحفظت على الجهاز ده، وهتتبعت لما النت يرجع', noNotes: 'مفيش ملاحظات مفتوحة', noteDone: 'تم', noteReplied: 'رد المكتب', office: 'نطاق', officePlain: 'المكتب',
      versions: 'نسخ التصميم', shareText: 'شوف المنظر ده', copied: 'اتنسخ رابط المنظر', glLost: 'كارت الشاشة وقف العرض.', reload: 'إعادة تحميل',
      facts: 'بيانات المشروع', rooms: 'الفراغات', scenes: 'مشاهد جاهزة', finishes: 'اقتراح الخامات', doorWood: 'خشب الأبواب', fset: 'طقم الفرش', realFurn: 'فرش واقعي بنفس توزيع الموديل', ceiling: 'تصميم السقف والإضاءة', scene: 'مشهد', outside: 'خارجي', exterior: 'خارج المبنى', near: 'قرب', total: 'مجموع الفراغات',
      built: 'المساحة المبنية م²', plot: 'مساحة الأرض م²', beds: 'غرف نوم', baths: 'حمامات',
      floors: 'طوابق', ft: 'قدم²', m: 'م²', cta: 'تواصل مع نطاق',
      hint: 'اسحب للدوران · العجلة للتقريب · اضغط على فراغ للتركيز',
      walkHint: 'WASD للمشي · Q/E لفوق ولتحت · Shift للجري · C للانحناء · M للخريطة', steps: 'أصوات الخطوات', mapN: 'ش', lockOn: 'الماوس للنظر · Esc للخروج', inRoom: 'أنت في', share: 'مشاركة', hintT: 'اسحب للدوران · صباعين للتقريب والتحريك · اضغط مرتين للرجوع', walkHintT: 'الدائرة للمشي · اسحب للنظر حولك · صباعين للتقريب', blocked: 'الطريق مقفول من هنا', farTap: 'اقترب أكثر واضغط على الأرض', eyeH: 'ارتفاع النظر', lens: 'العدسة', pace: 'سرعة المشي', bob: 'حركة طبيعية للرأس', ao: 'ظلال واقعية (جودة عالية)', mUnit: 'م', mm: 'مم', ms: 'م/ث',
      foot: 'المجسّم للتوضيح فقط. المساحات والأبعاد المعتمدة هي الواردة في المخططات الموقّعة.' },
    en: { k: 'Interactive viewing', sample: 'Sample model', night: 'Dusk', day: 'Day', enter: 'Enter the building', explore: 'Explore the model', lang: 'ع', pExt: 'Exterior', pTools: 'Tools', pInfo: 'Details', pBook: 'Book a viewing', pWalk: 'Free walk', pWalkOff: 'Leave walk', pRooms: 'Spaces', menu: 'Menu', mShow: 'Show', mTools: 'Tools', mSave: 'Photos and video', mMore: 'General', walkSet: 'Walk settings', two: 'Straight lines (two-point)', fullS: 'Full screen', langName: 'العربية', tourG: 'Guided tour', resetV: 'Reset view',
      rotate: 'Rotate', walk: 'Walk', doll: 'Dollhouse', plan: 'Floor plan', walls: 'Full walls', reset: 'Reset', furn: 'Furniture', garden: 'Proposed garden and lights', palms: 'Palms',
      photo: 'Export image', photoSize: 'Image resolution · longest side', photoRender: 'Render image', photoSave: 'Download PNG',
      photoClose: 'Close', photoBusy: 'Rendering image…', photoPreview: 'Exported image preview',
      photoError: 'Couldn’t render the image. Try HD if you selected 4K.',
      loading: 'Loading model…',
      tour: 'Tour', prev: 'Back', next: 'Next', tourEnd: 'End tour', play: 'Autoplay', pause: 'Pause', close: 'Close', tourNone: 'No tour stops in this project',
      measure: 'Measure', measureHint: 'Tap two points to measure', horiz: 'level', vert: 'height',
      note: 'Note', noteHint: 'Tap the spot you want to comment on', noteNew: 'New note', notePh: 'Write your note…', noteWho: 'Your name (optional)',
      save: 'Save', cancel: 'Cancel', delete: 'Delete', notes: 'Your notes', noteSend: 'Send notes to NITAQ', noteSendPlain: 'Send notes', noteEmpty: 'Tap "Note", then a spot in the model, to add a note.',
      noteSaved: 'Note saved', noteLocal: 'Saved on this device; it will be sent when you are back online', noNotes: 'No open notes', noteDone: 'Done', noteReplied: 'Office replied', office: 'NITAQ', officePlain: 'Office',
      versions: 'Design versions', shareText: 'Have a look at this view', copied: 'View link copied', glLost: 'The graphics card stopped the viewer.', reload: 'Reload',
      facts: 'Project facts', rooms: 'Spaces', scenes: 'Ready views', finishes: 'Finish options', doorWood: 'Door wood', fset: 'Furniture set', realFurn: 'Realistic furniture in the model layout', ceiling: 'Ceiling and lighting', scene: 'View', outside: 'Outside', exterior: 'Outside the building', near: 'near', total: 'Spaces total',
      built: 'Built-up m²', plot: 'Plot m²', beds: 'Bedrooms', baths: 'Bathrooms',
      floors: 'Floors', ft: 'ft²', m: 'm²', cta: 'Contact NITAQ',
      hint: 'Drag to rotate · scroll to zoom · click a space to focus',
      walkHint: 'WASD to walk · Q/E up and down · Shift to run · C to crouch · M for the map', steps: 'Footsteps', mapN: 'N', lockOn: 'Mouse looks around · Esc to release', inRoom: 'You are in', share: 'Share', hintT: 'Drag to rotate · two fingers to zoom and move · double tap to reset', walkHintT: 'Circle to walk · drag to look · pinch to zoom', blocked: 'The way is blocked here', farTap: 'Move closer and tap the floor', eyeH: 'Eye height', lens: 'Lens', pace: 'Walking speed', bob: 'Natural head motion', ao: 'Realistic shadows (high quality)', mUnit: 'm', mm: 'mm', ms: 'm/s',
      foot: 'Model is illustrative. Approved areas and dimensions are those on the signed drawings.' }
  };
  var FLOOR = { living: 0xC8A57A, dining: 0xC8A57A, majlis: 0xB9905F, bedroom: 0xD2B48C,
    kitchen: 0xD9D6CF, wet: 0xBFC7CF, hall: 0xE3DED3, service: 0xCFCAC0, terrace: 0x9A8F80 };
  var CUT = 1.35, SQFT = 10.7639;

  // Open on the lowest level that has rooms (the ground floor, not a basement).
  var firstRooms = D.levels.findIndex(function (l) { return l.rooms.length; });
  // AO on by default on a desktop (2026-12-05: 9 -> 14 ms a frame measured on 116; perfWatch turns it off past 30 ms); phones keep it off
  // S.ceil: ?ceil= wins, then the ceiling chosen at export (D.ceiling, the Revit button), then ours
  var S = { lang: 'ar', night: false, level: Math.max(firstRooms, 0), full: false, furn: !(D && D.furnHidden === true), garden: FRESH, palms: false, walk: false, two: true, finish: 'warm', ceil: (/[?&]ceil=(revit|cove)(?:&|$)/.exec(location.search) || [0, D && D.ceiling === 'revit' ? 'revit' : 'cove'])[1], realFurn: true, doorWood: 'oak', eye: 1.6, lens: 24, pace: 1.4, bob: true, steps: true, ao: !(window.matchMedia && matchMedia('(pointer: coarse)').matches), auto: false, sel: null, hover: null };
  var MESH = D.mesh; // real Revit geometry (see tools/revit/showcase_export_mesh.py)
  var T = function (k) { return STR[S.lang][k]; };
  var nm = function (o) { return S.lang === 'ar' ? (o.nameAr || o.name) : (o.name || o.nameAr); };
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };

  /* ---------- geometry helpers ---------- */
  function polyInfo(p) {
    var a = 0, cx = 0, cy = 0;
    for (var i = 0; i < p.length; i++) {
      var q = p[(i + 1) % p.length], f = p[i][0] * q[1] - q[0] * p[i][1];
      a += f; cx += (p[i][0] + q[0]) * f; cy += (p[i][1] + q[1]) * f;
    }
    a /= 2;
    if (Math.abs(a) < 1e-6) return { area: 0, c: p[0] };
    return { area: Math.abs(a), c: [cx / (6 * a), cy / (6 * a)] };
  }
  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minZ = 0;
  function grow(poly) {
    poly.forEach(function (p) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    });
  }
  D.levels.forEach(function (L) {
    L.rooms.forEach(function (r) {
      var pi = polyInfo(r.poly);
      r._c = pi.c; if (r.area == null) r.area = pi.area;
      grow(r.poly);
    });
    (L.slabs || []).forEach(function (s) { grow(s.poly); });
    minZ = Math.min(minZ, L.elevation - 0.4);
  });
  (D.site || []).forEach(function (L) { minZ = Math.min(minZ, L.elevation - 0.4); });
  var CX = (minX + maxX) / 2, CY = (minY + maxY) / 2;
  var SIZE = Math.max(maxX - minX, maxY - minY);
  var P = function (x, y, h) { return new THREE.Vector3(x - CX, h || 0, -(y - CY)); };

  /* ---------- scene ---------- */
  var stage = $('stage'), canvas = $('cv');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  if (perfEnabled) renderer.info.autoReset = false;
  var contextLost = false;
  canvas.addEventListener('webglcontextlost', function (event) {
    event.preventDefault();
    contextLost = true;
    var status = $('loading');
    status.hidden = false;
    status.style.backgroundImage = '';
    status.textContent = S.lang === 'ar' ? 'العرض وقف مؤقتًا. جاري استعادة الرسوم…' : 'Rendering paused. Restoring graphics…';
  });
  canvas.addEventListener('webglcontextrestored', function () {
    if (contextLost) location.reload();
  });
  var PR_MAX = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(PR_MAX);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // the sun and the building do not move: redraw on change only
  var shadowDirty = true;
  function dirtyShadow() { shadowDirty = true; if (outEnv) outEnv.at.x = 1e9; } // what changed shows in the glass too
  if (D.mesh) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.82; }
  // Hidden warm LED along every ceiling step: a design choice made at export (Revit button), not in the model; ?debug&coveled=1 to try it
  var COVE_LED = D.coveLed === true || (perfEnabled && debugParams.get('coveled') === '1');
  // Section plane: everything above it is cut away, like a Revit plan cut / section box top.
  renderer.localClippingEnabled = true;
  var cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  var meshGroups = {}, noteLbls = [], edgeQueue = [], capMat = null;
  // Exported surface groups that make up the building (walk mode collides with these):
  // arch = everything else built; wall/ext = interior/facade wall faces; floor/pave = interior
  // floor/open paving tops; ceil = slab and roof undersides.
  var ARCH = ['arch', 'wall', 'ext', 'floor', 'pave', 'ceil']; // 'arch' and 'furn' groups once the Revit geometry has loaded
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
  /* True verticals: an architectural photographer keeps the camera level and shifts the lens instead of tilting
     it. Up to about 11 degrees up or down the view is a lens shift (walls stay upright); past that it
     turns into a real tilt, so looking at the ceiling or the floor works as before. ?shift=off */
  var SHIFT_LENS = !/[?&]shift=off/.test(location.search);
  camera.vShift = 0;
  camera.updateProjectionMatrix = function () {
    THREE.PerspectiveCamera.prototype.updateProjectionMatrix.call(this);
    if (this.vShift) { this.projectionMatrix.elements[9] += this.vShift * this.projectionMatrix.elements[5]; this.projectionMatrixInverse.copy(this.projectionMatrix).invert(); }
  };
  function setShift(v) { if (Math.abs(v - camera.vShift) > 1e-5 || (!v && camera.vShift)) { camera.vShift = v; camera.updateProjectionMatrix(); } }
  /* Two-point perspective (the owner, 2026-12-24: "الواجهة مقلوبة ومش معدولة لما أقرب منها", as Lumion's option): the lens
     takes the whole look up to LENS_MAX, only what is past it tilts, so a facade seen from close by stands
     straight. S.two off: the mild shift above. */
  var LENS_MAX = 0.66; // ~38 degrees; more would stretch the edge of the picture
  function shiftOf(down) { if (SHIFT_LENS && S.two) return Math.max(-LENS_MAX, Math.min(LENS_MAX, down)); var a = Math.min(1, Math.max(0, (Math.abs(down) - 0.2) / 0.35)); return SHIFT_LENS ? down * (1 - a * a * (3 - 2 * a)) : 0; } // the part of the look the lens takes
  function aimWalk(down, yaw, roll) { // down: W.vp, positive looks down
    var s = shiftOf(down); if (S.two) roll = 0; // side steps lean the head: not with straight lines on
    camera.rotation.set(s - down, -yaw, roll, 'YXZ'); setShift(-Math.tan(s));
  }
  function aimOrbit(down) { // the model from outside: straight verticals for a view near the horizon, the usual three-point view from above
    var a = Math.min(1, Math.max(0, (Math.abs(down) - 0.35) / 0.4)), s = SHIFT_LENS && S.two ? down * (1 - a * a * (3 - 2 * a)) : 0;
    if (s) { camera.rotation.order = 'YXZ'; camera.rotation.x += s; }
    setShift(-Math.tan(s));
  }
  function setTwo(on) {
    S.two = on; try { localStorage.setItem('nitaq.two', on ? '1' : '0'); } catch (e) { /* private mode */ }
    renderWalkCtl();
  }
  scene.fog = D.mesh ? new THREE.Fog(new THREE.Color(0xD6E1EA).convertSRGBToLinear(), 1e4, 2e4) : null;

  var hemi = new THREE.HemisphereLight(0xffffff, 0xcfc8bb, 0.85); scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff1dc, 0.75);
  sun.position.set(SIZE * 0.66, SIZE * 0.82, SIZE * 0.55); sun.castShadow = true; // ~44 deg up: long shadows, facades in light
  /* small biases: 2 cm along the normal (with a 0.0005 depth bias, ~5 cm over this 115 m deep
     frustum) let the sun leak in as a bright line where two walls, or a wall and the floor, meet
     (diba, 2026-12-19: "white lines in some corners"). 3 mm and ~6 mm close it without acne. */
  sun.shadow.normalBias = 0.003;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 2;
  var sc = sun.shadow.camera; sc.left = sc.bottom = -SIZE * 1.6; sc.right = sc.top = SIZE * 1.6; sc.far = SIZE * 5;
  sun.shadow.bias = -0.00005; scene.add(sun);
  // Window light indoors: a soft directional light without shadows, from high and to one side.
  // Indoors the sun is blocked by the roof, so without it every surface gets the same even light
  // and furniture reads flat; with it each face of a piece is lit differently (form, depth), at no
  // cost and with no noise. Walk mode, daytime only.
  // a warm afternoon window (was 0xFFF4E6). Keep the comment on its own line: in 0d7cd50 it swallowed the add
  var keyLight = new THREE.DirectionalLight(0xFFEBD4, 0); keyLight.position.set(-0.55, 1, 0.35); scene.add(keyLight);
  // Its counterpart from the opposite side, nearly as strong and as warm: light bounced round a room
  // reaches every wall, so all the walls of a room read as one paint, only a touch apart.
  var fillLight = new THREE.DirectionalLight(0xFFE4C8, 0); fillLight.position.set(0.45, 0.8, -0.55); scene.add(fillLight);
  // Outdoors, the sky opposite the sun: the facades in shade are lit by it, more from above and
  // from the open side than from the ground, so each shaded face, ledge and return reads apart
  // instead of one flat grey (user, 2026-12-05). No shadows; walk mode, daytime, outdoors only.
  var skyFill = new THREE.DirectionalLight(0xCFDCF0, 0); skyFill.position.set(-0.5, 0.9, -0.4); scene.add(skyFill);
  var lamps = new THREE.Group(); lamps.visible = false; scene.add(lamps);

  var ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 8, SIZE * 8), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = minZ; ground.receiveShadow = true; scene.add(ground);

  var mWall = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  var mCap = new THREE.MeshStandardMaterial({ color: 0x101725, roughness: 0.8 });
  var mGlass = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.35, roughness: 0.1 });
  var wallMatsCut = [mWall, mWall, mCap, mWall, mWall, mWall];

  function box(g, x0, x1, y0, y1, t, mat, shadow) {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
    var m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, t), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    m.castShadow = shadow; m.receiveShadow = shadow; g.add(m);
  }
  /* Wall heights come from each wall (w.base / w.h, relative to its level) when the
     data has them; cutAt clips them for the dollhouse view. Opening sills are
     relative to the level, so they are shifted by the wall's base offset. */
  function buildWalls(L, cutAt) {
    var grp = new THREE.Group(), mat = cutAt ? wallMatsCut : mWall;
    (L.walls || []).forEach(function (w) {
      var dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy);
      if (len < 0.01) return;
      var base = w.base || 0, top = w.h || L.height;
      if (cutAt) top = Math.min(top, cutAt - base);
      if (top < 0.01) return;
      var t = Math.max(w.t || 0.2, 0.03), g = new THREE.Group();
      g.position.copy(P(w.a[0], w.a[1], L.elevation + base)); g.rotation.y = Math.atan2(dy, dx);
      if (w.glass) {
        box(g, 0, len, 0, top, 0.05, mGlass, false);
        box(g, 0, len, Math.max(top - 0.06, 0), top, 0.08, mCap, false);
        grp.add(g); return;
      }
      var ops = (w.openings || []).slice().sort(function (a, b) { return a.at - b.at; }), cur = -t / 2;
      ops.forEach(function (o) {
        var l = Math.max(o.at - o.w / 2, 0), r = Math.min(o.at + o.w / 2, len);
        var sill = Math.max((o.type === 'window' ? (o.sill || 0) : 0) - base, 0);
        var head = sill + (o.h || 2.2);
        box(g, cur, l, 0, top, t, mat, true);
        box(g, l, r, 0, Math.min(sill, top), t, mat, true);
        box(g, l, r, head, top, t, mat, true);
        if (o.type === 'window') box(g, l, r, sill, Math.min(head, top), 0.04, mGlass, false);
        cur = r;
      });
      box(g, cur, len + t / 2, 0, top, t, mat, true);
      grp.add(g);
    });
    return grp;
  }

  function shape(poly) {
    var sh = new THREE.Shape();
    poly.forEach(function (p, i) { sh[i ? 'lineTo' : 'moveTo'](p[0] - CX, p[1] - CY); });
    return sh;
  }
  var mSlab = new THREE.MeshStandardMaterial({ color: 0xE6E2D9, roughness: 0.9 });
  var mPave = new THREE.MeshStandardMaterial({ color: 0xCFC9BD, roughness: 0.95 });
  function buildSlabs(L, grp, isSite) {
    (L.slabs || []).forEach(function (s) {
      var d = Math.max(s.d || 0.2, 0.05), drop = isSite ? 0.04 : 0; // site paving sits just under the house floors
      var m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(s.poly), { depth: d, bevelEnabled: false }), isSite ? mPave : mSlab);
      m.rotation.x = -Math.PI / 2; m.position.y = L.elevation + (s.top || 0) - d - drop;
      m.receiveShadow = true; m.castShadow = true; grp.add(m);
    });
  }

  var site = new THREE.Group(); scene.add(site);
  if (!MESH) (D.site || []).forEach(function (L) { buildSlabs(L, site, true); site.add(buildWalls(L, 0)); });

  var floorMeshes = [], levelGroups = [];
  D.levels.forEach(function (L, li) {
    var G = new THREE.Group(); scene.add(G);
    var floors = new THREE.Group(); G.add(floors);
    if (!MESH) buildSlabs(L, floors);
    // The level's floor is its largest slab; smaller ones (planters, podiums, landings) can sit higher.
    var main = (L.slabs || []).reduce(function (m, s) { var a = polyInfo(s.poly).area; return a > m.a ? { a: a, top: s.top || 0 } : m; }, { a: 0, top: 0 });
    var slabTop = main.top;
    L.rooms.forEach(function (r) {
      var geo = new THREE.ExtrudeGeometry(shape(r.poly), { depth: 0.2, bevelEnabled: false });
      // With real geometry the room floor is only a highlight overlay (hover / selection).
      var mat = MESH
        ? new THREE.MeshBasicMaterial({ color: 0xC9A25D, transparent: true, opacity: 0, depthWrite: false })
        : new THREE.MeshStandardMaterial({ color: FLOOR[r.type] || 0xDDD8CC, roughness: 0.75, emissive: 0xC9A25D, emissiveIntensity: 0 });
      var m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2; m.position.y = L.elevation + slabTop + 0.02 - 0.2; m.receiveShadow = true;
      m.userData = { room: r, level: li }; r._mesh = m; floors.add(m); floorMeshes.push(m);
      var lamp = new THREE.PointLight(0xffc98a, 0.9, Math.max(6, Math.sqrt(r.area) * 2.2), 2);
      lamp.position.copy(P(r._c[0], r._c[1], L.elevation + 2.2)); lamp.userData.level = li; lamps.add(lamp);
    });
    var fur = new THREE.Group(); G.add(fur);
    (L.furniture || []).forEach(function (f) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(f.w, f.h, f.d), new THREE.MeshStandardMaterial({ color: f.c || '#EEEDEA', roughness: 0.8 }));
      m.position.copy(P(f.x + f.w / 2, f.y + f.d / 2, L.elevation + f.h / 2));
      m.castShadow = true; m.receiveShadow = true; fur.add(m);
    });
    var cut = MESH ? new THREE.Group() : buildWalls(L, CUT), full = MESH ? new THREE.Group() : buildWalls(L, 0);
    L._slabTop = slabTop;
    G.add(cut); G.add(full);
    levelGroups.push({ G: G, cut: cut, full: full });
  });

  /* ---------- camera / orbit ---------- */
  var HOME = { th: -0.65, ph: 0.82, r: SIZE * 2.9 };
  var cam = { th: HOME.th, ph: HOME.ph, r: HOME.r, t: new THREE.Vector3() };
  var goal = { th: HOME.th, ph: HOME.ph, r: HOME.r, t: new THREE.Vector3() };
  function levelY() { return D.levels[S.level].elevation; }
  function home(ph) { goal.th = HOME.th; goal.ph = ph == null ? HOME.ph : ph; goal.r = HOME.r; goal.t.set(0, levelY(), 0); }
  var ptrs = {}, pinch = 0, moved = 0, mid = null;
  var downAt = 0, lastTap = 0;
  // Orbit glide: a flick keeps turning and slows down, like a game camera (stopped by any press).
  var spin = { th: 0, ph: 0, live: false }, firstSpin = true;
  var MOB = window.matchMedia ? window.matchMedia('(max-width:860px)') : { matches: false };
  canvas.addEventListener('pointerdown', function (e) {
    canvas.setPointerCapture(e.pointerId); ptrs[e.pointerId] = [e.clientX, e.clientY]; moved = 0; downAt = Date.now();
    spin.th = spin.ph = 0; spin.live = true; mid = null;
    $('hint').classList.remove('coach');
    if (S.auto && firstSpin) { firstSpin = false; S.auto = false; syncDock(); } // the opening turn stops at first touch
    if (S.walk) W.target = null; // pressing always stops a glide in progress
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = ptrs[e.pointerId];
    if (!p) { if (S.walk) aimWalkMarker(e); else pick(e); return; }
    var dx = e.clientX - p[0], dy = e.clientY - p[1]; ptrs[e.pointerId] = [e.clientX, e.clientY];
    var ids = Object.keys(ptrs);
    if (ids.length === 2) { // two fingers: pinch to zoom and move together to slide the view
      var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      var m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      moved += 10; spin.live = false;
      if (!S.walk) {
        if (pinch) goal.r = clampR(goal.r * pinch / d);
        if (mid) pan(m[0] - mid[0], m[1] - mid[1]);
      } else if (pinch) zoomLens(d / pinch); // walking: pinch is the lens (14-50 mm)
      pinch = d; mid = m; return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    var touch = e.pointerType === 'touch';
    if (S.walk) { var ls = touch ? 0.0048 : 0.003; W.yaw -= dx * ls; W.pitch = Math.max(-1.2, Math.min(1.2, W.pitch - dy * ls)); return; } // eased in stepWalk
    if (e.shiftKey || e.buttons === 2) pan(dx, dy);
    else {
      var dth = -dx * 0.006, dph = -dy * 0.005;
      goal.th += dth; goal.ph = Math.min(1.45, Math.max(0.02, goal.ph + dph));
      spin.th = spin.th * 0.5 + dth * 0.5; spin.ph = spin.ph * 0.5 + dph * 0.5;
      S.auto = false; syncDock();
    }
  });
  // Slide the view; the centre never leaves the house, so nobody gets lost off the edge.
  function pan(dx, dy) {
    var k = cam.r * 0.0012, right = new THREE.Vector3(Math.cos(cam.th), 0, -Math.sin(cam.th)), fwd = new THREE.Vector3(Math.sin(cam.th), 0, Math.cos(cam.th));
    goal.t.addScaledVector(right, -dx * k).addScaledVector(fwd, -dy * k);
    var lim = SIZE * 0.75;
    goal.t.x = Math.max(-lim, Math.min(lim, goal.t.x)); goal.t.z = Math.max(-lim, Math.min(lim, goal.t.z));
  }
  function up(e) {
    delete ptrs[e.pointerId]; pinch = 0; mid = null;
    if (Object.keys(ptrs).length) { spin.live = false; return; }
    // a flick glides on; a drag that stopped before release does not
    if (!spin.live || Date.now() - lastMove > 80) spin.th = spin.ph = 0;
    spin.live = false;
    if (moved >= 5 || e.type !== 'pointerup') return;
    if (S.walk) { if (Date.now() - downAt < 350) walkTo(e); return; } // a press held to look is not a click
    var now = Date.now();
    if (now - lastTap < 320) { lastTap = 0; S.sel = null; paint(); home(goal.ph); return; } // double tap: back to the whole house
    lastTap = now;
    pick(e); select(S.hover, true);
  }
  var lastMove = 0;
  canvas.addEventListener('pointermove', function () { lastMove = Date.now(); });
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', function () { setHover(null); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  function clampR(r) { return Math.min(SIZE * 7, Math.max(SIZE * 0.5, r)); }
  canvas.addEventListener('wheel', function (e) { e.preventDefault(); if (S.walk) { zoomLens(e.deltaY > 0 ? 0.93 : 1.07); return; } goal.r = clampR(goal.r * (e.deltaY > 0 ? 1.1 : 0.9)); }, { passive: false });
  var lensSync = 0;
  function zoomLens(f) {
    S.lens = Math.max(14, Math.min(50, S.lens * f)); applyLens();
    clearTimeout(lensSync); lensSync = setTimeout(renderWalkCtl, 250); // the slider catches up
  }

  /* ---------- picking / selection ---------- */
  var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    var b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    var hit = ray.intersectObjects(floorMeshes.filter(function (m) { return m.userData.level === S.level; }))[0];
    setHover(hit ? hit.object.userData.room : null);
  }
  function paint() {
    D.levels.forEach(function (L) {
      L.rooms.forEach(function (r) {
        var on = r === S.sel || r === S.hover;
        if (MESH) r._mesh.material.opacity = r === S.sel ? 0.45 : r === S.hover ? 0.25 : 0;
        else r._mesh.material.emissiveIntensity = r === S.sel ? 0.55 : r === S.hover ? 0.3 : 0;
        if (r._lbl) r._lbl.classList.toggle('on', on);
        if (r._li) r._li.classList.toggle('on', r === S.sel);
      });
    });
  }
  function setHover(r) { if (S.hover !== r) { S.hover = r; paint(); } }
  function select(r, focus) {
    S.sel = r === S.sel ? null : r; paint();
    if (!focus) return;
    if (S.walk) { if (S.sel) { placeWalker(P(S.sel._c[0], S.sel._c[1]).x, P(S.sel._c[0], S.sel._c[1]).z); } return; }
    if (S.sel) {
      goal.t.copy(P(S.sel._c[0], S.sel._c[1], levelY()));
      goal.r = clampR(Math.max(Math.sqrt(S.sel.area) * 4.5, SIZE * 0.9));
    } else home(goal.ph);
  }

  /* ---------- UI ---------- */
  // On touch screens the gesture hint shows once per mode for a few seconds, gone at first touch.
  var coached = {}, coachT = 0;
  function coach(k) {
    if (coached[k]) return; coached[k] = 1;
    var el = $('hint'); el.classList.add('coach'); clearTimeout(coachT);
    coachT = setTimeout(function () { el.classList.remove('coach'); }, 6000);
  }
  function syncDock() {
    $('bRotate').classList.toggle('on', S.auto);
    $('bWalls').classList.toggle('on', S.full);
    $('bWalk').classList.toggle('on', S.walk);
    $('app').classList.toggle('walking', S.walk);
    var touch = MOB.matches || matchMedia('(pointer:coarse)').matches;
    $('hint').textContent = S.walk ? T(touch ? 'walkHintT' : 'walkHint') : T(touch ? 'hintT' : 'hint');
    if (touch) coach(S.walk ? 'walk' : 'orbit');
    $('bExterior').hidden = !outsideGround;
    $('bFurn').classList.toggle('on', S.furn); $('bFurn').hidden = !MESH;
    $('bGarden').classList.toggle('on', S.garden); $('bGarden').hidden = !gardenInfo;
    $('bPalms').classList.toggle('on', S.palms); $('bPalms').hidden = !gardenInfo;
    if (!S.walk && roomNowEl) { roomNowEl.hidden = true; roomNowKey = null; }
    if (pbarReady) syncPresent();
  }
  function applyLevel() {
    levelGroups.forEach(function (g, i) {
      g.G.visible = S.walk || i <= S.level;
      var cut = i === S.level && !S.full && !S.walk;
      g.cut.visible = cut; g.full.visible = !cut;
    });
    lamps.children.forEach(function (l) { l.visible = l.userData.level === S.level; });
    site.visible = levelY() >= -0.5; // site paving would cover a basement
    // Cut at plan height on the current level; "full walls" cuts just under the next floor slab.
    var L = D.levels[S.level], next = D.levels[S.level + 1];
    if (capMat) capMat.visible = !S.walk;
    cutPlane.constant = S.walk ? 1e6 : S.full ? (next ? next.elevation - 0.45 : 1e6) : L.elevation + (L._slabTop || 0) + CUT;
    if (meshGroups.furn) meshGroups.furn.visible = S.furn;
    if (kitchenGroup) kitchenGroup.visible = S.furn && S.realFurn;
    applyRealFurniture();
    goal.t.y = levelY();
    dirtyShadow();
  }
  // Sky light from the environment reaches every interior surface equally; in walk mode it is
  // turned down so light comes through the windows (sun, sky) and contrast returns.
  var envK = 1;
  function albedoLum(m) { // how light a surface is: its colour, times its picture's average when it has one
    var l = m.color ? m.color.r * 0.3 + m.color.g * 0.59 + m.color.b * 0.11 : 1;
    if (m.map && m.map.image) {
      if (m.userData.mapLum == null) {
        try { var c = document.createElement('canvas'); c.width = c.height = 16; var x = c.getContext('2d'); x.drawImage(m.map.image, 0, 0, 16, 16);
          var d = x.getImageData(0, 0, 16, 16).data, t = 0; for (var i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; m.userData.mapLum = t / (d.length / 4) / 765; }
        catch (e) { m.userData.mapLum = 1; }
      }
      l *= m.userData.mapLum;
    }
    return l;
  }
  function envScale(k) {
    if (k === envK) return; envK = k;
    scene.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m2) { // multi-material pieces too (a screen, a hob: 2026-12-12)
        if (m2 === glassMat || !m2.isMeshStandardMaterial) return;
        if (m2.userData.env0 == null) m2.userData.env0 = m2.envMapIntensity;
        // a metal is its reflections: brass sabots, taps and handles kept 85% of theirs indoors (at half they read as dark plastic, 2026-12-05)
        // a dark gloss (a glass hob, a screen, a black sink) reflects little of the room light: the
        // bright room in it greyed it out (2026-12-12)
        var dark = k > 0.5 && m2.metalness <= 0.5 && albedoLum(m2) < 0.3; // 0.3: the Revit TV grey (#4A4A4A) stays a black TV
        m2.envMapIntensity = m2.userData.env0 * (m2.metalness > 0.5 ? Math.max(k, 0.85) : dark ? 0.15 : k);
      });
    });
  }
  /* Eye adaptation, as in a game: walking out under the open sky the exposure comes down and the
     haze opens up; stepping back under a roof the eye opens again, over about a second. The sky
     above is tested a few times a second with one ray against the ceilings and roof undersides. */
  var outAmt = 0, outGoal = 0, outT = 0, upRay = new THREE.Raycaster(), UPV = new THREE.Vector3(0, 1, 0), roofList = null;
  function openSkyAbove() {
    if (!roofList) { roofList = []; if (meshGroups.ceil) meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) roofList.push(o); }); }
    upRay.set(camera.position, UPV); upRay.near = 0.05; upRay.far = 40;
    return upRay.intersectObjects(roofList, false).length === 0;
  }
  var HEMI_SKY = new THREE.Color(0xD9E5F2);
  // the warm look that goes with the hidden LED (the owner's AI renders, 2026-12-20): indoors brighter and creamier, whites never grey
  var EX_IN = +(debugParams.get('ex') || 0.82); // 0.86 for a day, with a weaker curve: the owner saw it burnt and pale (2026-12-24); see roomCurve
  // window light (owner, 2026-12-12: "natural light from the windows"): indoors the sun was 1.1, its patches
  // through the glass faint against the room light; at 3.2 they read as real sun on the floor and walls,
  // and the room probe carries their bounce into the room (?sunIn to tune)
  var SUN_IN = +(debugParams.get('sunIn') || 2.8);
  var EX_OUT = +(debugParams.get('exOut') || (FRESH ? 0.56 : 0.5)), SKY_FILL = FRESH ? 0.42 : 0.55; // a clear day: brighter, and a little less fill so the shadows keep their shape
  function dayLight(dt, snap) {
    if (S.night) { scene.fog.near = 25; scene.fog.far = 170; skyFill.intensity = 0; ROOM_U.value = 0; return; }
    outT -= dt;
    if (outT <= 0 || snap) { outT = 0.25; outGoal = meshReady && openSkyAbove() ? 1 : 0; }
    outAmt = snap ? outGoal : outAmt + (outGoal - outAmt) * (1 - Math.exp(-dt * 1.8));
    var o = outAmt; ROOM_U.value = 1 - 0.4 * o; // outdoors part of it: the paving and the deck read flat
    var exIn = EX_IN * (giU.tex.value ? GI_EX : 1); renderer.toneMappingExposure = exIn + (EX_OUT - exIn) * o; // indoors a touch lower (was 0.72): whites stay white, not glare (realism pass, 2026-12-08)
    // the window light leads and the bounce from the far side is softer (0.62 of it, was 0.85): a
    // cushion's top, front and side now read apart, as in the board renders (user, 2026-12-05: more
    // realistic light), while two walls of a room stay close enough to read as one paint
    // the bounce from the far side is 0.45 of the window light (was 0.62): each face of a piece and
    // each wall of a room reads apart, like a photographed interior (realism pass, user 2026-12-08)
    keyLight.intensity = 0.6 + (0.12 - 0.6) * o; fillLight.intensity = keyLight.intensity * (0.45 + 0.4 * o);
    // Under a roof the sun only reaches a room through its windows: its patches are the window light (SUN_IN).
    sun.intensity = SUN_IN + (2.5 - SUN_IN) * o;
    hemi.color.setRGB(1, 0.93, 0.84).lerp(HEMI_SKY, o); // warm bounce under a roof (was neutral: the shade read grey), sky blue only outdoors
    hemi.intensity = 0.11 + (0.24 - 0.11) * o; // less shadowless fill indoors (was 0.14)
    if (giU.tex.value) { hemi.intensity *= GI_HEMI + (1 - GI_HEMI) * o; fillLight.intensity *= GI_HEMI + (1 - GI_HEMI) * o; } // the baked bounce light carries the room's fill
    skyFill.intensity = SKY_FILL * o; edgeFade(o);
    if (roomPr && roomPr.on) { var pk = giU.tex.value ? GI_KEY : PROBE_K.key; keyLight.intensity *= pk; fillLight.intensity *= pk; hemi.intensity *= PROBE_K.hemi; }
    scene.fog.near = 70 - 15 * o; scene.fog.far = 300 - 60 * o;
  }
  /* The facade's outline is firm indoors and faint outdoors: drawn dark at every corner it made the house
     read as a line drawing (the owner, 2026-12-23, after the reference clip; the firm line was asked for on
     2026-12-05, so it is softened, not removed). */
  var edgeMatFacade = null;
  var edgeMats = null; // { arch, ceil, faint }: in a room the light draws the corners (2026-12-24: at 0.6-0.8 every
  // corner was inked, a drawing over a photograph); the lines stay as a hint. The model view keeps them firm.
  function edgeFade(o) {
    if (!edgeMatFacade) return;
    if (!FRESH) { edgeMatFacade.opacity = 0.7; return; }
    edgeMatFacade.opacity = S.walk ? 0.14 + (0.2 - 0.14) * o : 0.4;
    if (edgeMats) { edgeMats.arch.opacity = S.walk ? 0.16 : 0.6; edgeMats.ceil.opacity = S.walk ? 0.24 : 0.8; edgeMats.faint.opacity = S.walk ? 0.12 : 0.28; }
  }
  var lastWalkL = null;
  function applyNight() {
    $('app').classList.toggle('night', S.night);
    hemi.intensity = S.night ? 0.16 : (MESH ? 0.6 : 0.85); sun.intensity = S.night ? 0.05 : (MESH ? 0.9 : 0.75);
    hemi.color.set(S.night ? (MESH && S.walk ? 0xB08A62 : 0x7f93c9) : 0xffffff); lamps.visible = S.night && !MESH; // walking at night: the warm dusk of a lit gallery, not moonlight
    if (MESH) {
      scene.environment = roomPr && roomPr.on && probeWanted() && roomPr.env ? roomPr.env.texture : S.night ? ENV.night : ENV.day; paintSky();
      hemi.intensity = S.night ? (S.walk ? 0.15 : FRESH ? 0.2 : 0.08) : (S.walk ? 0.14 : 0.22);
      // dusk while walking: the rooms are lit by their own warm lamps (a low 2700K glow from above), not grey moonlight
      keyLight.color.set(S.night ? 0xFFC78F : 0xFFEBD4); fillLight.color.set(S.night ? 0xFFD3A6 : 0xFFE4C8); // the bounce off warm floors and walls (was 0xFFF1E2: the shade read grey)
      keyLight.intensity = S.walk ? (S.night ? 0.2 : 0.75) : 0; skyFill.intensity = 0; fillLight.intensity = keyLight.intensity * (S.night ? 0.55 : 0.85); sun.intensity = S.night ? 0.03 : (S.walk ? 2.5 : 1.35);
      sun.color.set(S.walk && !S.night ? 0xFFE6C4 : 0xfff1dc); // warm afternoon sun against a blue sky fill
      if (S.walk && !S.night) { hemi.color.set(0xD9E5F2); hemi.groundColor.set(0xF2E6D6); } // sky above, light bouncing up from the floors
      else hemi.groundColor.set(0xcfc8bb);
      renderer.toneMappingExposure = S.walk ? (S.night ? 1.12 : +(debugParams.get('ex') || 0.84)) : 0.82;
      if (scene.fog) { scene.fog.color.set(S.night ? 0x2A3654 : 0xD6E1EA).convertSRGBToLinear(); if (!S.walk) { scene.fog.near = 1e4; scene.fog.far = 2e4; } }
      if (S.walk) dayLight(0, true); else { edgeFade(0.6); ROOM_U.value = 0; }
      gardenShow();
      if (sunGlow) sunGlow.visible = !S.night;
      envScale(roomPr && roomPr.on && probeWanted() ? PROBE_K.env : S.walk ? 0.5 : 1);
      wallLiftSet();
      if (meshReady) { applyCeiling(); queueGlassEnv(); }
      lightCeilings();
      if (bedGlow) bedGlow.opacity = S.night ? 0.85 : 0.28;
    }
  }
  function renderUI() {
    document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
    var p = D.project, L = D.levels[S.level];
    $('hdMeta').textContent = p.ref || '';
    $('tK').textContent = T('k'); $('tName').textContent = nm(p);
    $('tLoc').textContent = S.lang === 'ar' ? (p.locationAr || p.location || '') : (p.location || '');
    $('tSample').hidden = !D.sample; $('tSample').textContent = T('sample');
    $('iK').textContent = T('k'); $('iName').textContent = nm(p); $('iLoc').textContent = [S.lang === 'ar' ? (p.locationAr || p.location || '') : (p.location || ''), p.ref || ''].filter(Boolean).join(' · ');
    $('iGo').textContent = T('enter'); $('iAlt').textContent = T('explore');
    $('btnNight').textContent = S.night ? T('day') : T('night'); $('btnLang').textContent = T('lang'); $('btnShare').textContent = T('share');
    $('btnPhoto').textContent = $('photoTitle').textContent = T('photo');
    updateVideoControls();
    updateCameraRoute();
    $('photoFrameLabel').textContent = S.lang === 'ar' ? 'نسبة أبعاد الصورة' : 'Aspect ratio';
    $('photoFrameViewport').textContent = S.lang === 'ar' ? 'زي شاشة العرض' : 'Match viewer';
    $('photoPreview').alt = S.lang === 'ar' ? 'معاينة الصورة المُصدّرة' : 'Exported image preview';
    $('photoSizeLabel').textContent = T('photoSize');
    $('photoRender').textContent = T('photoRender'); $('photoSave').textContent = T('photoSave');
    $('photoClose').textContent = T('photoClose'); $('photoPreview').alt = T('photoPreview');
    ['Rotate', 'Walk', 'Doll', 'Plan', 'Walls', 'Furn', 'Garden', 'Palms', 'Reset', 'Exterior'].forEach(function (k) { $('b' + k).textContent = T(k.toLowerCase()); });
    $('kFacts').textContent = T('facts'); $('kRooms').textContent = T('rooms');
    $('cta').textContent = T('cta'); $('foot').textContent = T('foot');
    if (!BRAND) document.title = nm(D.project) + (S.lang === 'ar' ? ' — عرض ثلاثي الأبعاد' : ' — 3D view'); $('totalK').textContent = T('total');

    var all = [].concat.apply([], D.levels.map(function (l) { return l.rooms; }));
    // Room areas only add up to the built-up area when every space is a Revit room.
    var built = p.builtUp || (D.partialRooms ? 0 : all.reduce(function (s, r) { return s + r.area; }, 0));
    var facts = [];
    if (built) facts.push([fmt(built), T('built')]);
    if (p.plotArea) facts.push([fmt(p.plotArea), T('plot')]);
    facts.push([all.filter(function (r) { return r.type === 'bedroom'; }).length, T('beds')],
      [all.filter(function (r) { return r.type === 'wet'; }).length, T('baths')]);
    if (facts.length % 2) facts.push([p.floors || D.levels.length, T('floors')]);
    $('facts').innerHTML = facts.map(function (f) { return '<div class="fact"><b>' + f[0] + '</b><span>' + f[1] + '</span></div>'; }).join('');

    var lv = $('levels'); lv.innerHTML = ''; lv.hidden = D.levels.length < 2;
    D.levels.forEach(function (l) { // lowest floor first, in reading order
      var i = D.levels.indexOf(l), b = document.createElement('button');
      b.className = 'btn' + (i === S.level ? ' on' : ''); b.textContent = nm(l);
      b.onclick = function () { S.level = i; S.sel = null; applyLevel(); renderUI(); paint(); if (S.walk) placeWalker(W.pos.x, W.pos.z); };
      lv.appendChild(b);
    });

    var ul = $('rooms'), lb = $('labels'); ul.innerHTML = ''; lb.innerHTML = '';
    D.levels.forEach(function (l) { l.rooms.forEach(function (r) { r._lbl = r._li = null; }); });
    var sum = 0;
    L.rooms.forEach(function (r) {
      sum += r.area;
      var li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span');
      a.style.fontWeight = 400; a.textContent = nm(r); s.textContent = r.area.toFixed(1) + ' ' + T('m');
      li.appendChild(a); li.appendChild(s);
      li.onclick = function () { select(r, true); };
      li.onmouseenter = function () { setHover(r); }; li.onmouseleave = function () { setHover(null); };
      ul.appendChild(li); r._li = li;
      var d = document.createElement('div'), sm = document.createElement('small');
      d.className = 'lbl'; d.textContent = nm(r); sm.textContent = r.area.toFixed(1) + ' ' + T('m'); d.appendChild(sm);
      lb.appendChild(d); r._lbl = d;
    });
    $('totalV').textContent = fmt(sum) + ' ' + T('m') + ' · ' + fmt(sum * SQFT) + ' ' + T('ft');
    $('totalK').parentNode.hidden = !L.rooms.length;
    if (typeof renderFinishes === 'function' && meshReady) renderFinishes();
    var views = D.views || [], sl = $('scenes');
    $('scenesSec').hidden = !views.length; $('kScenes').textContent = T('scenes'); sl.innerHTML = '';
    views.forEach(function (v, i) {
      var li = document.createElement('li'), a = document.createElement('b'), sp = document.createElement('span');
      var lv = D.levels[sceneLevel(v)];
      a.style.fontWeight = 400; a.textContent = T('scene') + ' ' + (i + 1) + ' · ' + sceneName(v);
      sp.textContent = nm(lv);
      li.appendChild(a); li.appendChild(sp);
      li.onclick = function () { goScene(v); };
      sl.appendChild(li);
    });
    // Plan text notes (spaces with no Revit room): name-only labels, not clickable.
    noteLbls = (L.notes || []).map(function (n) {
      var d = document.createElement('div');
      d.className = 'lbl note'; d.textContent = nm(n); lb.appendChild(d);
      return { el: d, x: n.x, y: n.y };
    });
    syncDock(); paint(); renderWalkCtl(); presentUI();
  }
  function mode(plan) {
    if (S.walk) setWalk(false);
    $('bDoll').classList.toggle('on', !plan); $('bPlan').classList.toggle('on', plan);
    S.auto = false; S.sel = null; home(plan ? 0.02 : HOME.ph); if (plan) goal.th = 0; syncDock(); paint();
  }
  $('bDoll').onclick = function () { mode(false); };
  $('bPlan').onclick = function () { mode(true); };
  $('bReset').onclick = function () { S.full = false; applyLevel(); mode(false); };
  $('bRotate').onclick = function () { if (S.walk) setWalk(false); S.auto = !S.auto; syncDock(); };
  $('bWalk').onclick = function () { fly = null; if (introOn) { hideIntro(); mode(false); return; } if (S.walk) mode(false); else setWalk(true); };
  $('bWalls').onclick = function () { S.full = !S.full; applyLevel(); syncDock(); };
  $('bFurn').onclick = function () { S.furn = !S.furn; applyLevel(); syncDock(); };
  $('bGarden').onclick = function () { S.garden = !S.garden; gardenShow(); syncDock(); dirtyShadow(); };
  $('bPalms').onclick = function () { S.palms = !S.palms; gardenShow(); syncDock(); dirtyShadow(); };
  // Share: see "presentation tools" below (the link opens on the same view).
  $('btnNight').onclick = function () { S.night = !S.night; applyNight(); renderUI(); };
  $('btnLang').onclick = function () { S.lang = S.lang === 'ar' ? 'en' : 'ar'; renderUI(); };

  /* ---------- walk mode ----------
     First-person view at eye height. Drag to look, tap the floor to move there,
     WASD/arrows or the on-screen joystick to walk. Walls block; door leaves and glass
     (surfaces thinner than 8 cm) do not, so the walker passes through closed doors.
     The floor or stair tread under the walker sets its height, so stairs can be climbed. */
  // Eye height and pace come from the walk controls (S.eye, S.pace); 1.4 m/s is an adult's
  // indoor walking pace, Shift doubles it. A stride is ~0.7 m: one head bob per step.
  var EYE = 1.6, CHEST = 1.2, RADIUS = 0.3, MAX_STEP = 0.35, STRIDE = 0.7;
  var W = { pos: new THREE.Vector3(), eye: new THREE.Vector3(), target: null, yaw: 0, pitch: 0.05, floor: 0, keys: {}, joy: [0, 0], turn: 0, glide: 0,
    vel: new THREE.Vector3(), vy: 0, vp: 0.05, phase: 0, amp: 0, bobY: 0, bobX: 0, crouch: false, lift: 0, run: 0, lean: 0, lastStep: 0 };
  var hitN = new THREE.Vector3(), hit = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), tmp = new THREE.Vector3(), org = new THREE.Vector3();
  var solids = [], backs = [];
  function colliders() {
    solids = []; backs = [];
    // Real geometry: the arch group (furniture does not block). Sample model: walls and floors.
    var roots = MESH ? ARCH.map(function (k) { return meshGroups[k]; }) : levelGroups.map(function (g) { return g.full; }).concat(levelGroups.map(function (g) { return g.G.children[0]; }));
    roots.forEach(function (r) {
      if (r) r.traverse(function (o) {
        if (!o.isMesh) return;
        // Raycaster can reject the whole mesh by its local box before scanning triangles.
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        if (o.material.side === THREE.BackSide) backs.push(o); else solids.push(o);
      });
    });
    if (outsideGround) solids.push(outsideGround);
    exteriorGates.forEach(function (gate) { solids.push.apply(solids, gate.steps); });
  }
  function isGlass(o) { return o.material.transparent; }
  // Distance to the first blocking surface along dir from p, or Infinity.
  function blockedAt(p, dir, far) {
    hit.set(p, dir); hit.near = 0; hit.far = far;
    var front = hit.intersectObjects(solids, false);
    for (var i = 0; i < front.length; i++) {
      var f = front[i];
      if (isGlass(f.object)) continue;
      if (backs.length) { // the navy back-face copies tell us where this surface ends
        hit.far = f.distance + 0.5;
        var back = hit.intersectObjects(backs, false).filter(function (b) { return b.distance > f.distance + 0.001; })[0];
        hit.far = far;
        if (back && back.distance - f.distance < 0.08) continue; // a door leaf or thin panel: pass through
      }
      if (f.face) hitN.copy(f.face.normal).transformDirection(f.object.matrixWorld); else hitN.set(0, 0, 0);
      return f.distance;
    }
    return Infinity;
  }
  // Height of the walkable surface under (x, z), searching down from `from`; null if none.
  function floorAt(x, z, from) {
    hit.set(org.set(x, from, z), down); hit.near = 0; hit.far = 6;
    var f = hit.intersectObjects(solids, false).filter(function (h) { return !isGlass(h.object) && h.face && h.face.normal.y > 0; })[0];
    return f ? f.point.y : null;
  }
  /* What a step to (x, z) meets, looking down from just above head height (2 m). Surfaces more
     than KNEE (1.1 m) above the feet are overhead (a dropped ceiling, a bulkhead, a window sill,
     the soffit of a flight above: walls and soffits that the body would hit are the chest ray's
     job) and are looked past. The first surface at or below KNEE decides:
     up to MAX_STEP higher is a tread or threshold, climbed; higher than that (a handrail, the
     side of a flight, a ledge) blocks; more than MAX_DROP lower (the stairwell, a balcony edge)
     blocks: the walker never falls a level. Stairs down are a run of small drops, so they work.
     Nothing found (outside the model): keep the height. */
  /* Villa 116 (user, 2026-12-05: "can't get out by the back corridor", "can't walk under the stair",
     "the roof says the way is closed"): its service corridor and the floor under the stair are 45 cm
     below the house floor, and its roof steps 50 cm between finishes, with no steps modelled. A step
     down of up to 60 cm is taken; a step up of up to 55 cm too, when what it climbs onto is a floor
     (it carries on at that height 45 cm further), not a sill or a ledge. */
  var HEAD = 2.0, KNEE = 1.1, MAX_DROP = 0.6, CRACK = 0.12, BIG_STEP = 0.55;
  function wideAt(x, z, h, dir) { // the surface at h goes on 45 cm further along dir
    if (!dir) return false;
    hit.set(org.set(x + dir.x * 0.45, h + 0.3, z + dir.z * 0.45), down); hit.near = 0; hit.far = 0.6;
    var f = hit.intersectObjects(solids, false).filter(function (q) { return !isGlass(q.object) && q.face && q.face.normal.y > 0.3; })[0];
    return !!f && Math.abs(f.point.y - h) < 0.12; // level or a gentle roof fall
  }
  /* A low planter wall round a terrace (4067: 65 cm over the paving, 10 cm thick; the owner, 2026-12-23: "can't
     get onto the terrace") is stepped over outdoors, up and down, when outdoor ground to stand on follows
     within 1.6 m. A railing, a parapet over a drop, a window (glass in the way) or anything indoors still blocks. */
  var KERB = 0.8;
  function outdoorGround(o) { for (; o; o = o.parent) if (o === meshGroups.pave || o === outsideGround) return true; return false; }
  function overKerb(x, z, top, dir) {
    if (!dir || !MESH || !meshGroups.pave) return false;
    hit.set(org.set(W.pos.x, W.floor + CHEST, W.pos.z), dir); hit.near = 0; hit.far = 1.6;
    if (hit.intersectObjects(solids, false).length) return false; // a wall or a pane ahead
    hit.set(org.set(W.pos.x, W.floor + 0.5, W.pos.z), down); hit.near = 0; hit.far = 1;
    var here = hit.intersectObjects(solids, false)[0]; if (!here || !outdoorGround(here.object)) return false; // standing indoors: a low wall stays a wall
    for (var d = 0.1; d <= 1.6; d += 0.1) {
      hit.set(org.set(x + dir.x * d, top + 0.3, z + dir.z * d), down); hit.near = 0; hit.far = 1.8;
      var f = hit.intersectObjects(solids, false).filter(function (q) { return !isGlass(q.object) && q.face && q.face.normal.y > 0.3; })[0];
      if (f && Math.abs(f.point.y - W.floor) <= MAX_DROP && f.point.y < top - 0.05 && outdoorGround(f.object)) return true;
    }
    return false;
  }
  function probe(x, z, dir) {
    hit.set(org.set(x, W.floor + HEAD, z), down); hit.near = 0; hit.far = 7;
    var hs = hit.intersectObjects(solids, false);
    for (var i = 0; i < hs.length; i++) {
      var f = hs[i];
      if (isGlass(f.object) || !f.face || f.face.normal.y <= 0.3) continue;
      var h = f.point.y;
      if (h - W.floor > KNEE) continue; // overhead
      if (h - W.floor > MAX_STEP && !(h - W.floor <= BIG_STEP && wideAt(x, z, h, dir)) && !(h - W.floor <= KERB && overKerb(x, z, h, dir))) return { ok: false, high: true, h: h };
      if (W.floor - h > MAX_DROP && !(dir && W.floor - h <= KERB && outdoorGround(f.object))) return { ok: false, h: h };
      return { ok: true, f: h };
    }
    if (outsideLimits && (x < outsideLimits.min.x || x > outsideLimits.max.x ||
        z < outsideLimits.min.z || z > outsideLimits.max.z)) return { ok: false };
    return { ok: true, f: null };
  }
  // Models leave hairline gaps (4 cm between a slab edge and the top tread in villa 4067): a drop
  // with solid footing on two opposite sides within 12 cm is a crack to step over, not an edge.
  function stepAt(x, z, dir) {
    var r = probe(x, z, dir);
    if (r.ok || r.high) return r;
    var a = probe(x + CRACK, z), b = probe(x - CRACK, z), c = probe(x, z + CRACK), d = probe(x, z - CRACK);
    var across = (a.ok && a.f != null && b.ok && b.f != null) ? Math.max(a.f, b.f) : (c.ok && c.f != null && d.ok && d.f != null) ? Math.max(c.f, d.f) : null;
    return across == null ? r : { ok: true, f: across };
  }
  function levelFloor() { var L = D.levels[S.level]; return L.elevation + (L._slabTop || 0); }
  // Inside a wall or column: looking out, a back face (the navy copy) comes before any front face.
  var AXES = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(function (d) { return new THREE.Vector3(d[0], 0, d[1]); });
  function insideSolid(x, y, z) {
    if (!backs.length) return false;
    var n = 0;
    AXES.forEach(function (d) {
      hit.set(org.set(x, y, z), d); hit.near = 0; hit.far = 3;
      var b = hit.intersectObjects(backs, false)[0], f = hit.intersectObjects(solids, false)[0];
      if (b && (!f || b.distance < f.distance)) n++;
    });
    return n >= 3;
  }
  function placeWalker(x, z) {
    endArrival(); // a jump elsewhere ends the fly-in (else the camera lands at the old spot, then snaps)
    var base = levelFloor();
    if (outsideGround && !containsPlot(x, z)) base = outsideGround.position.y;
    // Try the spot itself, then rings around it, so a jump never lands inside a wall.
    for (var r = 0; r <= 2.4; r += 0.3) {
      for (var a = 0; a < (r ? 12 : 1); a++) {
        var px = x + r * Math.cos(a * Math.PI / 6), pz = z + r * Math.sin(a * Math.PI / 6);
        var f = floorAt(px, pz, base + 0.6), fl = f != null && base - f < 1.2 ? f : base; // land on the floor, not on a ledge
        if (!insideSolid(px, fl + CHEST, pz)) {
          W.floor = fl; W.pos.set(px, fl, pz); W.target = null; W.lift = 0; W.eye.set(px, fl + EYE, pz);
          return true;
        }
      }
    }
    return false; // nowhere free nearby: stay where we are
  }
  // The direction with the longest clear view from the walker (24 rays at chest height): walk
  // mode opens looking into the room, not at the nearest wall.
  function openView() {
    var best = -1, yaw = -cam.th;
    for (var i = 0; i < 24; i++) {
      var a = i / 24 * Math.PI * 2, d = blockedAt(org.set(W.pos.x, W.floor + CHEST, W.pos.z), tmp.set(Math.sin(a), 0, -Math.cos(a)), 25);
      d = Math.min(d, 25);
      if (d > best + 0.3) { best = d; yaw = a; }
    }
    return yaw;
  }
  function startPoint() {
    var L = D.levels[S.level];
    if (S.sel) return P(S.sel._c[0], S.sel._c[1]);
    var n = (L.notes || [])[0];
    if (n) return P(n.x, n.y);
    var big = L.rooms.slice().sort(function (a, b) { return b.area - a.area; })[0];
    return big ? P(big._c[0], big._c[1]) : new THREE.Vector3();
  }
  /* Ambient occlusion (SSAO) in walk mode on capable screens: soft contact shadows where
     furniture meets the floor, in corners and under shelves. Off in the dollhouse (its section
     cut is not seen by the AO pass) and on phones, and switchable in the walk controls. */
  var composer = null, ssao = null, bloom = null, fxaa = null;
  // Final grade, like a film grade: richer colour, shade a touch cool and light a touch warm
  // (split toning), a filmic contrast curve and a soft vignette.
  /* A room by day lives between a mid grey and white, and a wide open eye with a weak curve left walls burnt,
     nothing dark, the picture pale (the owner, 2026-12-24). Indoors by day a steeper curve turns just under the
     light of the walls (piv, linear): the shade goes deeper (deep), sun patches ease off short of pure white. */
  var ROOM_U = { value: 0 }; // 1 in a room by day, 0.6 outdoors, 0 at night and in the model view
  var GRADE = {
    uniforms: { tDiffuse: { value: null }, vig: { value: +(debugParams.get('vig') || (FRESH ? 0.2 : 0.48)) }, sat: { value: +(debugParams.get('gS') || 1.02) }, con: { value: +(debugParams.get('gC') || 0.55) }, lift: { value: +(debugParams.get('gL') || 0.02) }, warm: { value: COVE_LED ? 1 : 0 }, room: ROOM_U, piv: { value: +(debugParams.get('gP') || 0.55) }, deep: { value: +(debugParams.get('gD') || 0.62) } }, // softer shade, the owner 2026-12-17 (was 0.6 / 0.035) // con was 0.42, lift new: deeper shade and real blacks, the milky haze gone (?gC ?gL ?gS ?vig to tune) // was 0.3: the frame's edges fall off like a real lens
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: ['uniform sampler2D tDiffuse; uniform float vig; uniform float sat; uniform float con; uniform float lift; uniform float warm; uniform float room; uniform float piv; uniform float deep; varying vec2 vUv;',
      'vec3 roomCurve(vec3 x) { vec3 t = max(x - piv, 0.0) / (1.0 - piv); vec3 b = min(x, piv);',
      '  return b * (1.0 - deep * (1.0 - b / piv)) + (1.0 - piv) * t * (1.0 + deep - (deep + 0.06) * t); }',
      'void main() { vec4 c = texture2D(tDiffuse, vUv); vec3 x = c.rgb;',
      'float l = dot(x, vec3(0.2126, 0.7152, 0.0722)); x = mix(vec3(l), x, sat);',
      // the split is a hint only (2026-12-24: at 4-6% the whites went beige and the shade blue, a filter look)
      'x *= mix(vec3(0.99, 0.997, 1.008), vec3(1.022, 1.0, 0.972), smoothstep(0.08, 0.8, l));',
      // warm: a 3000K white balance (cream whites, honey shade, no cool cast) and a gentle lift of the mid-tones
      'x = mix(x, x * vec3(1.008, 1.0, 0.975) * (1.0 + 0.02 * (1.0 - l)), warm);',
      'x = clamp(x, 0.0, 1.0); x = max(x - lift, 0.0) / (1.0 - lift); x = mix(mix(x, x * x * (3.0 - 2.0 * x), con), roomCurve(x), room); vec2 d = vUv - 0.5; x *= 1.0 - vig * dot(d, d) * 1.6;',
      'gl_FragColor = vec4(clamp(x, 0.0, 1.0), c.a); }'].join('\n')
  };
  // Last pass, after FXAA: a light unsharp mask gives back the crispness FXAA takes, and a
  // one-level dither keeps smooth skies and walls free of colour banding.
  // While walking (live: 1, photo export: 0) a trace of film grain. The colour fringing is gone
  // (2026-12-24): red and blue edges on every ceiling line read as a game filter, not as a lens.
  var FINISH = {
    uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) }, amt: { value: 0.2 }, live: { value: 0 }, time: { value: 0 } },
    vertexShader: GRADE.vertexShader,
    fragmentShader: ['uniform sampler2D tDiffuse; uniform vec2 texel; uniform float amt; uniform float live; uniform float time; varying vec2 vUv;',
      'float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'void main() { vec4 c = texture2D(tDiffuse, vUv);',
      'vec3 n = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb +',
      '  texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;',
      'float g = h(gl_FragCoord.xy + fract(time) * 97.0) - 0.5; float lum = dot(c.rgb, vec3(0.3, 0.59, 0.11));',
      'vec3 x = c.rgb + (c.rgb - n * 0.25) * amt + (h(gl_FragCoord.xy) - 0.5) * (1.5 / 255.0) + g * live * (2.0 / 255.0) * (1.0 - lum * 0.6);',
      'gl_FragColor = vec4(clamp(x, 0.0, 1.0), c.a); }'].join('\n')
  };
  // Bloom: at night the lamps; by day only what is truly bright (sun on glass and stone, windows
  // seen from inside) gets a soft glow.
  function bloomFor(b) {
    if (!b) return;
    b.enabled = true;
    if (S.night) { b.strength = 0.32; b.threshold = 0.95; b.radius = 0.45; }
    else { b.strength = 0.08; b.threshold = 0.95; b.radius = 0.6; b.enabled = S.ao; } // a slow device (AO turned off) keeps day bloom off too
  }
  // Walk mode post-processing: full-resolution render, ambient occlusion computed at HALF
  // resolution from a normals+depth pass and multiplied over it (one extra scene draw, a quarter of
  // the shading cost of full-resolution SSAO), bloom at night, grade, gamma, FXAA. The AO switch
  // (on by default, turned off automatically on slow devices) removes the AO step.
  var compLite = null, compAO = null, aoHalf = null, aoSkip = null, aoSkipT = 0;
  var AO_MIX = {
    uniforms: { tDiffuse: { value: null }, tAO: { value: null }, strength: { value: +(debugParams.get('aoK') || 0.65) }, cap: { value: +(debugParams.get('aoCap') || 0.28) }, tNormal: { value: null }, downV: { value: new THREE.Vector3(0, -1, 0) } }, // softer shade, the owner 2026-12-17 "خفف الظل" (was 1.3 / 0.42); effects pass 2026-12-12 (was 0.65 / 0.24): furniture sits on the floor, sofas shade the wall behind
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform sampler2D tAO; uniform sampler2D tNormal; uniform vec3 downV; uniform float strength; uniform float cap; varying vec2 vUv;\nvoid main() { vec4 c = texture2D(tDiffuse, vUv); float ao = texture2D(tAO, vUv).r; float oc = max(0.0, (1.0 - ao) - 0.12) / 0.88; vec3 nv = texture2D(tNormal, vUv).xyz * 2.0 - 1.0; oc *= 1.0 - smoothstep(0.55, 0.85, dot(normalize(nv), downV)); gl_FragColor = vec4(c.rgb * (1.0 - min(cap, oc * strength)), c.a); }'
  };
  function halfAOPass() {
    var sa = new THREE.SSAOPass(scene, camera, 2, 2);
    sa.kernelRadius = +(debugParams.get('aoR') || 0.7); sa.minDistance = 0.00008; sa.maxDistance = +(debugParams.get('aoMax') || 0.005); // was 0.4 / 0.0025: a wider soft shade, still no halos // keep the effect near surface contacts
    sa.normalMaterial.flatShading = true; sa.normalMaterial.needsUpdate = true;
    var dt = new THREE.DepthTexture(); dt.type = renderer.capabilities.isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType; // 16-bit depth blotches flat floors
    sa.normalRenderTarget.depthTexture = dt; sa.ssaoMaterial.uniforms.tDepth.value = dt; // depth from the normals pass: no beauty pass
    var mix = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(AO_MIX.uniforms), vertexShader: AO_MIX.vertexShader, fragmentShader: AO_MIX.fragmentShader });
    var FSQ = (THREE.Pass && THREE.Pass.FullScreenQuad) || THREE.FullScreenQuad, quad = new FSQ(mix);
    var pass = Object.assign(Object.create(THREE.Pass.prototype), { enabled: true, needsSwap: true, clear: false, renderToScreen: false });
    pass.render = function (r, writeBuffer, readBuffer) {
      var u = sa.ssaoMaterial.uniforms;
      u.cameraNear.value = camera.near; u.cameraFar.value = camera.far;
      // SSAOPass copies these in its own render(), which this pass never calls: without them the shader
      // ran on the library's defaults (an 8 m radius, 80 cm minimum step), so the option darkened
      // little and only far away. Now the creases between cushions, under seats and round legs darken.
      u.kernelRadius.value = sa.kernelRadius; u.minDistance.value = sa.minDistance; u.maxDistance.value = sa.maxDistance;
      u.cameraProjectionMatrix.value.copy(camera.projectionMatrix); u.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
      // glows, washes and contact decals are see-through light, not surfaces: drawn as solids in the normals
      // pass, a spot's 45 cm halo hanging past a bulkhead edge shaded the wall below in arcs (diba, 2026-12-19)
      var now = performance.now();
      if (!aoSkip || now - aoSkipT > 2000) {
        aoSkip = []; aoSkipT = now;
        scene.traverse(function (o) { var m = o.material; if ((o.isMesh || o.isSprite) && m && !Array.isArray(m) && m.depthWrite === false && (m.blending === THREE.AdditiveBlending || m.opacity < 0.3 || m === curtainMat)) aoSkip.push(o); });
      }
      var shown = aoSkip.filter(function (o) { return o.visible; });
      shown.forEach(function (o) { o.visible = false; });
      sa.renderOverride(r, sa.normalMaterial, sa.normalRenderTarget, 0x7777ff, 1.0);
      shown.forEach(function (o) { o.visible = true; });
      sa.renderPass(r, sa.ssaoMaterial, sa.ssaoRenderTarget);
      sa.renderPass(r, sa.blurMaterial, sa.blurRenderTarget);
      // a second blur (back into the ssao target) so the sampling noise cannot show as clouds
      mix.uniforms.tDiffuse.value = readBuffer.texture; mix.uniforms.tAO.value = sa.blurRenderTarget.texture;
      // no screen-space shade on faces looking down (diba, 2026-12-19): on a wide ceiling seen at a glance and at
      // bulkheads modelled as undersides only, SSAO drew arcs and patches that are not there
      mix.uniforms.tNormal.value = sa.normalRenderTarget.texture; mix.uniforms.downV.value.set(0, -1, 0).transformDirection(camera.matrixWorldInverse);
      r.setRenderTarget(this.renderToScreen ? null : writeBuffer); quad.render(r);
    };
    pass.setSize = function (w, h) {
      var scale = Math.min(0.5, 1080 / Math.max(w, h));
      sa.setSize(Math.max(2, Math.floor(w * scale)), Math.max(2, Math.floor(h * scale)));
    };
    pass.sa = sa;
    return pass;
  }
  function buildComposer(withAO) {
    var c = new THREE.EffectComposer(renderer);
    c.addPass(new THREE.RenderPass(scene, camera));
    if (withAO && THREE.SSAOPass && THREE.Pass && ((THREE.Pass && THREE.Pass.FullScreenQuad) || THREE.FullScreenQuad)) { aoHalf = halfAOPass(); c.addPass(aoHalf); }
    var bl = THREE.UnrealBloomPass ? new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 0.88) : null;
    if (bl) c.addPass(bl);
    c.addPass(new THREE.ShaderPass(THREE.GammaCorrectionShader));
    var gp = new THREE.ShaderPass(GRADE); gp.uniforms.room = ROOM_U; c.addPass(gp); // the pass copies its uniforms: this one is shared
    var fx = THREE.FXAAShader ? new THREE.ShaderPass(THREE.FXAAShader) : null; if (fx) c.addPass(fx);
    var fin = new THREE.ShaderPass(FINISH); c.addPass(fin);
    c._bloom = bl; c._fxaa = fx; c._fin = fin;
    return c;
  }
  function useAO() {
    if (!S.walk || !MESH || !THREE.EffectComposer || !THREE.RenderPass) return false;
    if (S.ao) { if (!compAO) { compAO = buildComposer(true); composer = compAO; sizeAO(); } composer = compAO; }
    else { if (!compLite) { compLite = buildComposer(false); composer = compLite; sizeAO(); } composer = compLite; }
    bloom = composer._bloom; fxaa = composer._fxaa;
    bloomFor(bloom);
    return true;
  }
  function sizeAO() {
    if (!composer) return;
    var w = stage.clientWidth, h = stage.clientHeight, r = renderer.getPixelRatio();
    [compLite, compAO].forEach(function (c) { if (c) sizeComposer(c, w, h, r); });
  }
  function sizeComposer(c, w, h, ratio) {
    c.setPixelRatio(ratio);
    c.setSize(w, h);
    if (c._fxaa) c._fxaa.material.uniforms.resolution.value.set(1 / (w * ratio), 1 / (h * ratio));
    if (c._fin) c._fin.material.uniforms.texel.value.set(1 / (w * ratio), 1 / (h * ratio));
  }
  var videoRecorder = null, videoLimit = null;
  function videoText(ar, en) { return S.lang === 'ar' ? ar : en; }
  function updateVideoControls() {
    var btn = $('btnVideo'), recording = !!videoRecorder;
    btn.hidden = typeof MediaRecorder !== 'function' || typeof renderer.domElement.captureStream !== 'function';
    btn.disabled = recording ? videoRecorder.state === 'inactive' : (!!D.mesh && !meshReady) || !!photoPending;
    btn.setAttribute('aria-pressed', String(recording));
    btn.textContent = recording ? videoText('إيقاف وتنزيل', 'Stop and download') : videoText('تسجيل فيديو', 'Record video');
    $('btnPhoto').disabled = recording || (!!D.mesh && !meshReady);
  }
  $('btnVideo').onclick = function () {
    if (videoRecorder) {
      if (videoRecorder.state !== 'inactive') videoRecorder.stop();
      updateVideoControls();
      return;
    }
    var stream, recorder, chunks = [], failed = false;
    function closeCapture() {
      clearTimeout(videoLimit);
      if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      videoRecorder = null;
      updateVideoControls();
    }
    function showFailure() {
      failed = true;
      $('videoStatus').textContent = videoText('تعذّر حفظ الفيديو', 'Could not save video');
      $('btnVideo').textContent = videoText('أعد محاولة التسجيل', 'Retry recording');
      say(videoText('تعذّر حفظ الفيديو', 'Could not save video'));
    }
    try {
      stream = renderer.domElement.captureStream(30);
      var mime = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(function (type) {
        return MediaRecorder.isTypeSupported(type);
      });
      var options = { videoBitsPerSecond: 6000000 };
      if (mime) options.mimeType = mime;
      recorder = new MediaRecorder(stream, options);
      recorder.ondataavailable = function (event) { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = function () { closeCapture(); showFailure(); };
      recorder.onstop = function () {
        if (failed) return;
        closeCapture();
        if (!chunks.length) { showFailure(); return; }
        var type = recorder.mimeType || chunks[0].type || 'video/webm';
        var href = URL.createObjectURL(new Blob(chunks, { type: type }));
        var link = document.createElement('a');
        link.href = href;
        link.download = (D.project.ref || (BRAND ? 'NITAQ' : 'project')).replace(/[^\w-]+/g, '-') + '-walk.' + (type.includes('mp4') ? 'mp4' : 'webm');
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(href); }, 60000);
        $('videoStatus').textContent = videoText('الفيديو جاهز للتنزيل', 'Video ready to download');
      };
      recorder.start(1000);
      videoRecorder = recorder;
      videoLimit = setTimeout(function () { if (recorder.state !== 'inactive') recorder.stop(); }, 120000);
      $('videoStatus').textContent = videoText('التسجيل شغّال · حد أقصى دقيقتين', 'Recording · two-minute limit');
      updateVideoControls();
    } catch (err) {
      closeCapture();
      showFailure();
      console.warn('Showcase video recording:', err);
    }
  };

  // Model coordinates survive a different viewer origin after a Revit export.
  var routeParams = new URLSearchParams(location.search);
  var routeKey = 'nitaq.cameraRoute.v1.' + (routeParams.get('v') || routeParams.get('p') || D.project.ref || 'sample');
  var routePoints = [], routePlaying = null, routeSaveFailed = false;
  var routeDialog = $('cameraRouteDialog');
  try {
    var savedRoute = JSON.parse(localStorage.getItem(routeKey) || '[]');
    if (Array.isArray(savedRoute)) routePoints = savedRoute.filter(function (point) {
      return Array.isArray(point) && point.length === 7 && point.every(Number.isFinite);
    }).slice(0, 40);
  } catch (_) {}
  function saveCameraRoute() {
    try { localStorage.setItem(routeKey, JSON.stringify(routePoints)); routeSaveFailed = false; }
    catch (_) { routeSaveFailed = true; }
    updateCameraRoute();
  }
  function updateCameraRoute() {
    var t = videoText, ready = !!meshReady && !!MESH;
    $('btnCameraRoute').textContent = routePlaying ? t('إيقاف الجولة', 'Stop tour') : t('مسار الكاميرا', 'Camera route');
    $('btnCameraRoute').classList.toggle('live', !!routePlaying); // playing: its stop button comes out of the menu
    $('btnCameraRoute').disabled = !ready;
    $('cameraRouteHint').textContent = t('أضف نقطة من مكانك واتجاه نظرك في التجوّل. المسار بيتحفظ تلقائيًا في المتصفح.', 'Add your position and view direction in walk mode. The route is saved in this browser.');
    $('cameraRouteStatus').textContent = routePoints.length + t(' نقطة', ' points') + (routeSaveFailed ? t(' · تعذّر الحفظ', ' · Save unavailable') : '');
    $('cameraRouteAdd').textContent = t('أضف نقطة', 'Add point');
    $('cameraRouteUndo').textContent = t('احذف آخر نقطة', 'Remove last point');
    $('cameraRoutePlay').textContent = t('شغّل الجولة', 'Play tour');
    $('cameraRouteRecord').textContent = t('شغّل وسجّل فيديو', 'Play and record');
    $('cameraRouteClose').textContent = t('إغلاق', 'Close');
    $('cameraRouteAdd').disabled = !S.walk || routePoints.length >= 40;
    $('cameraRouteUndo').disabled = !routePoints.length;
    $('cameraRoutePlay').disabled = routePoints.length < 2;
    $('cameraRouteRecord').disabled = routePoints.length < 2 || !!videoRecorder || $('btnVideo').hidden;
  }
  $('btnCameraRoute').onclick = function () {
    if (routePlaying) { stopCameraRoute(); return; }
    updateCameraRoute(); routeDialog.showModal();
  };
  $('cameraRouteAdd').onclick = function () {
    if (!S.walk || routePoints.length >= 40) return;
    routePoints.push([W.pos.x + CX, CY - W.pos.z, W.floor, W.eye.y, W.vy, W.vp, S.lens].map(r3));
    saveCameraRoute(); routeDialog.close();
  };
  $('cameraRouteUndo').onclick = function () { routePoints.pop(); saveCameraRoute(); };
  $('cameraRoutePlay').onclick = function () { startCameraRoute(false); };
  $('cameraRouteRecord').onclick = function () { startCameraRoute(true); };
  function startCameraRoute(record) {
    if (routePoints.length < 2 || !meshReady || (record && videoRecorder)) return;
    var blocked = routePoints.slice(1).some(function (point, i) {
      var from = routePoints[i];
      var start = new THREE.Vector3(from[0] - CX, from[3], CY - from[1]);
      var direction = new THREE.Vector3(point[0] - CX, point[3], CY - point[1]).sub(start);
      var length = direction.length();
      return length > 0.05 && blockedAt(start, direction.divideScalar(length), length) < length - 0.02;
    });
    if (blocked) {
      $('cameraRouteStatus').textContent = videoText('فيه حاجز بين نقطتين. احفظ نقاط عند اللفات والفتحات.', 'A wall blocks part of the route. Save points at turns and openings.');
      return;
    }
    if (!S.walk) setWalk(true);
    if (!S.walk) return;
    endArrival();
    W.keys = {}; W.target = null; W.vel.set(0, 0, 0);
    routeDialog.close();
    routePlaying = { index: 0, elapsed: 0, recorder: null };
    routeFrame(0);
    if (record) {
      $('btnVideo').click();
      if (!videoRecorder) { stopCameraRoute(); return; }
      routePlaying.recorder = videoRecorder;
    }
    updateCameraRoute();
  }
  function stopCameraRoute() {
    var recorder = routePlaying && routePlaying.recorder;
    routePlaying = null;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    W.keys = {}; W.target = null; W.vel.set(0, 0, 0);
    updateCameraRoute();
  }
  function routeFrame(dt) {
    var r = routePlaying, a = routePoints[r.index], b = routePoints[r.index + 1];
    var turn = Math.atan2(Math.sin(b[4] - a[4]), Math.cos(b[4] - a[4]));
    var duration = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1], b[3] - a[3]) / 1.2, Math.abs(turn));
    r.elapsed += dt;
    var p = Math.min(1, r.elapsed / duration), t = p * p * (3 - 2 * p);
    function mix(i) { return a[i] + (b[i] - a[i]) * t; }
    W.floor = mix(2);
    W.pos.set(mix(0) - CX, W.floor, CY - mix(1));
    W.eye.set(W.pos.x, mix(3), W.pos.z);
    W.lift = W.eye.y - W.floor - EYE; W.crouch = false;
    W.yaw = W.vy = a[4] + turn * t; W.pitch = W.vp = mix(5);
    camera.position.copy(W.eye); aimWalk(W.vp, W.vy, 0);
    camera.setFocalLength(mix(6));
    var li = D.levels.indexOf(levelAt(W.floor + 0.2));
    if (li >= 0 && li !== S.level) { S.level = li; applyLevel(); renderUI(); }
    if (p === 1) {
      if (r.index === routePoints.length - 2) stopCameraRoute();
      else { r.index++; r.elapsed = 0; }
    }
  }

  var photoDialog = $('photoDialog'), photoUrl = null, photoPending = false, photoSession = 0;
  function clearPhoto() {
    $('photoPreview').hidden = $('photoSave').hidden = true;
    $('photoPreview').removeAttribute('src'); $('photoSave').removeAttribute('href');
    $('photoStatus').textContent = '';
    if (photoUrl) { URL.revokeObjectURL(photoUrl); photoUrl = null; }
  }
  $('btnPhoto').onclick = function () {
    W.keys = {}; W.joy = [0, 0];
    photoSession++; photoDialog.showModal();
  };
  $('photoClose').onclick = function () { photoDialog.close(); };
  $('photoSize').onchange = $('photoFrame').onchange = clearPhoto;
  photoDialog.addEventListener('close', clearPhoto);
  $('photoRender').onclick = async function () {
    if (photoPending) return;
    photoPending = true; clearPhoto(); updateVideoControls();
    $('photoRender').disabled = $('photoSize').disabled = $('photoFrame').disabled = true;
    $('photoStatus').textContent = T('photoBusy');
    var longSide = +$('photoSize').value, session = photoSession, frame = $('photoFrame').value;
    try {
      // Give the browser a paint to announce progress before submitting the GPU work.
      await new Promise(function (ready) { requestAnimationFrame(function () { requestAnimationFrame(ready); }); });
      if (!photoDialog.open || session !== photoSession) return;
      var size = photoDimensions(stage.clientWidth, stage.clientHeight, longSide, frame);
      var png = await renderPhoto(size.width, size.height);
      if (!photoDialog.open || session !== photoSession) return;
      photoUrl = URL.createObjectURL(png);
      var file = (D.project.ref || (BRAND ? 'NITAQ' : 'project')).replace(/[^\w-]+/g, '-');
      $('photoSave').href = photoUrl; $('photoSave').download = file + '-' + size.width + 'x' + size.height + '.png';
      $('photoPreview').src = photoUrl;
      $('photoStatus').textContent = size.width + ' × ' + size.height + ' px · PNG';
      $('photoPreview').hidden = $('photoSave').hidden = false;
    } catch (err) {
      if (photoDialog.open && session === photoSession) $('photoStatus').textContent = T('photoError');
      console.warn('Showcase image export:', err);
    } finally {
      photoPending = false; updateVideoControls();
      $('photoRender').disabled = $('photoSize').disabled = $('photoFrame').disabled = false;
    }
  };
  function photoDimensions(w, h, longSide, frame) {
    var fixed = { wide: [16, 9], portrait: [4, 5], square: [1, 1] }[frame];
    if (fixed) { w = fixed[0]; h = fixed[1]; }
    var scale = longSide / Math.max(w, h);
    return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
  }
  function renderPhoto(w, h) {
    var gl = renderer.getContext(), limit = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), renderer.capabilities.maxTextureSize);
    var viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if (gl.isContextLost() || w > limit || h > limit || w > viewport[0] || h > viewport[1]) throw new Error('Unsupported image size');
    var size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
    var background = renderer.getClearColor(new THREE.Color()).clone(), alpha = renderer.getClearAlpha();
    var marker = walkMarker.visible, target = renderer.getRenderTarget(), photoComposer = null;
    var originalAspect = camera.aspect;
    try {
      if (S.walk && meshReady && THREE.EffectComposer && THREE.RenderPass && THREE.ShaderPass && THREE.GammaCorrectionShader) {
        if (!compAO) compAO = buildComposer(true);
        photoComposer = compAO;
      }
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setDrawingBufferSize(w, h, 1);
      if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) throw new Error('Image buffer could not be allocated');
      renderer.setRenderTarget(null);
      renderer.setClearColor(new THREE.Color(getComputedStyle(stage).backgroundColor), 1);
      walkMarker.visible = false;
      if (shadowDirty) renderer.shadowMap.needsUpdate = true;
      if (photoComposer) {
        sizeComposer(photoComposer, w, h, 1);
        bloomFor(photoComposer._bloom);
        photoComposer.render();
      } else renderer.render(scene, camera);
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob); else reject(new Error('PNG encoding failed'));
        }, 'image/png');
      });
    } finally {
      camera.aspect = originalAspect;
      camera.updateProjectionMatrix();
      renderer.setDrawingBufferSize(size.x, size.y, ratio);
      renderer.setRenderTarget(target);
      renderer.setClearColor(background, alpha);
      if (photoComposer) sizeComposer(photoComposer, size.x, size.y, ratio);
      walkMarker.visible = marker;
      if (!gl.isContextLost()) { updateFloorRefl(); updateGI(9); if (useAO()) composer.render(); else renderer.render(scene, camera); }
      clock.getDelta(); // Export time must not lower walking quality or move the camera.
    }
  }
  function applyLens() {
    camera.far = S.walk ? 160 : 500; // a tighter depth range in walk mode keeps the AO precise
    if (S.walk) { camera.filmGauge = 36; camera.setFocalLength(S.lens); } else { camera.fov = 32; camera.updateProjectionMatrix(); }
  }
  // Walk controls: eye height, lens, pace and head motion.
  function renderWalkCtl() {
    var box = $('walkctl'); box.innerHTML = '';
    var top = document.createElement('div'), x = document.createElement('button');
    top.className = 'wc-top'; top.textContent = T('walkSet'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', T('close'));
    x.onclick = function () { $('fSet').onclick(); }; top.appendChild(x); box.appendChild(top);
    [['eye', T('eyeH'), 1.0, 1.9, 0.05, T('mUnit'), 2], ['lens', T('lens'), 14, 50, 1, T('mm'), 0], ['pace', T('pace'), 0.6, 2.4, 0.1, T('ms'), 1]].forEach(function (c) {
      var row = document.createElement('label'), name = document.createElement('span'), val = document.createElement('b'), inp = document.createElement('input');
      inp.type = 'range'; inp.min = c[2]; inp.max = c[3]; inp.step = c[4]; inp.value = S[c[0]];
      function show() { val.textContent = (+S[c[0]]).toFixed(c[6]) + ' ' + c[5]; }
      inp.oninput = function () {
        S[c[0]] = +inp.value; show();
        if (c[0] === 'eye') EYE = S.eye;
        if (c[0] === 'lens') applyLens();
      };
      name.textContent = c[1]; show();
      row.appendChild(name); row.appendChild(val); row.appendChild(inp); box.appendChild(row);
    });
    [['two', T('two')], ['bob', T('bob')], ['steps', T('steps')], ['ao', T('ao')]].forEach(function (o) {
      var lab = document.createElement('label'), cb = document.createElement('input');
      lab.className = 'chk'; cb.type = 'checkbox'; cb.checked = S[o[0]];
      cb.onchange = function () { S[o[0]] = cb.checked; if (o[0] === 'ao') aoAuto = false; if (o[0] === 'two') setTwo(cb.checked); };
      if (o[0] === 'ao') aoBox = cb;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + o[1])); box.appendChild(lab);
    });
  }
  function setWalk(on) {
    if (on && MESH && !meshGroups.arch) return; // geometry still loading
    S.walk = on; S.auto = false; lastRoom = null; hudElapsed = 0.05;
    camera.near = on ? 0.05 : 0.1; applyLens();
    applyLevel();
    if (on) {
      $('bDoll').classList.remove('on'); $('bPlan').classList.remove('on');
      colliders();
      var p = startPoint(); placeWalker(p.x, p.z);
      W.yaw = openView(); W.pitch = 0.05; W.keys = {}; W.vy = W.yaw; W.vp = W.pitch; W.vel.set(0, 0, 0);
    } else {
      endArrival(); // Esc, the model button or a scene leave the opening screen and any fly-in with walking
      walkMarker.visible = false; W.joy = [0, 0];
    }
    syncDock();
  }
  // Revit perspective views: the level is the highest one at least 1 m below the camera.
  function sceneLevel(v) {
    var li = 0;
    D.levels.forEach(function (L, i) { if (L.elevation <= v.eye[2] - 1) li = i; });
    return li;
  }
  // Scene label: the space it stands in; else, inside the house, the nearest named space; else outside.
  function sceneName(v) {
    var L = D.levels[sceneLevel(v)], x = v.eye[0], y = v.eye[1], n = nameAt(L, x, y);
    if (n) return n;
    var inside = (L.slabs || []).some(function (sl) { return inPoly(x, y, sl.poly); });
    if (!inside) return T('outside');
    var best = Infinity, name = '';
    L.rooms.map(function (r) { return { x: r._c[0], y: r._c[1], o: r }; })
      .concat((L.notes || []).map(function (n) { return { x: n.x, y: n.y, o: n }; }))
      .forEach(function (c) { var d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y); if (d < best) { best = d; name = nm(c.o); } });
    return name ? T('near') + ' ' + name : T('outside');
  }
  function goScene(v) {
    if (MESH && !meshGroups.arch) return;
    var li = sceneLevel(v);
    if (li !== S.level) { S.level = li; S.sel = null; renderUI(); }
    if (!S.walk) setWalk(true);
    applyLevel();
    var w = P(v.eye[0], v.eye[1]);
    var exterior = outsideGround && !containsPlot(w.x, w.z);
    W.lift = 0; W.crouch = false; // a saved view is at its own eye height, not the Q/E height left from before
    if (exterior) placeWalker(w.x, w.z);
    else {
      W.floor = v.eye[2] - EYE; W.target = null;
      endArrival(); W.pos.set(w.x, W.floor, w.z); W.eye.set(w.x, v.eye[2], w.z);
    }
    W.yaw = Math.atan2(v.dir[0], v.dir[1]);
    W.pitch = -Math.asin(Math.max(-1, Math.min(1, v.dir[2])));
    W.vy = W.yaw; W.vp = W.pitch; W.vel.set(0, 0, 0);
    lastRoom = null;
  }
  /* ---------- arrival (user, 2026-12-08, after the Rivermere / Villa Qamar references) ----------
     The link opens on the house seen from a slow drone orbit, in walk mode's own light and sky, behind
     the project's name. "Enter the villa" flies the camera down to the plot's main gate (the widest gate
     in the boundary wall), stands 5.5 m inside it looking at the house and hands over to walking there;
     with no gate, the first exterior view. "Explore the model" goes to the usual model view. A shared
     view (?at=), ?intro=off or a villa with no outside skips the screen. */
  var Q0 = new URLSearchParams(location.search), fly = null, introOn = false, drone = null,
    introDone = !!(Q0.get('at') || Q0.get('intro') === 'off');
  function houseBox() { // the house itself from its floor slabs (not the plot or the boundary wall)
    var b = new THREE.Box3(), base = D.levels.find(function (l) { return l.elevation >= -0.5; }) || D.levels[0];
    function add(up) { D.levels.forEach(function (L) { if (up ? L.elevation < base.elevation + 1 : L !== base) return; (L.slabs || []).forEach(function (sl) { sl.poly.forEach(function (q) { b.expandByPoint(P(q[0], q[1])); }); }); }); }
    add(true); // the upper floors: the ground floor's slabs can carry the whole site's paving
    if (b.isEmpty()) add(false);
    if (b.isEmpty()) return plotBounds.clone();
    b.min.y = base.elevation; b.max.y = base.elevation + 1; return b;
  }
  var arrDbg = null;
  function arrival() {
    var hb = houseBox(), c = hb.getCenter(new THREE.Vector3()), base = D.levels.find(function (l) { return l.elevation >= -0.5; }) || D.levels[0];
    var gate = exteriorGates.slice().sort(function (a, b) { return (b.max - b.min) - (a.max - a.min); })[0], p, dx, dz, d;
    if (gate) { // 5.5 m in from the plot's main gate, on the house's side, clear of its open leaves
      p = new THREE.Vector3(); var ax = gate.side.axis, al = ax === 'x' ? 'z' : 'x'; p[al] = gate.center;
      p[ax] = gate.side.at + (Math.abs(gate.side.at + 5.5 - c[ax]) < Math.abs(gate.side.at - 5.5 - c[ax]) ? 5.5 : -5.5);
      // from a far gate, land on the way in, about 9 m short of the house (not a long walk across the plot)
      dx = c.x - p.x; dz = c.z - p.z; d = Math.hypot(dx, dz);
      var hs = hb.getSize(new THREE.Vector3()), go = d - (Math.max(hs.x, hs.z) / 2 + 9);
      if (go > 0) { p.x += dx / d * go; p.z += dz / d * go; }
      return { p: p, look: c };
    }
    // no gate: on the line from the house's centre toward the first exterior view, inside the plot, the
    // visitor stands 9 m in front of the first thing of the house that line meets (a bay, a porch)
    var from = exteriorStart(); dx = from.x - c.x; dz = from.z - c.z; d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    var end = 0; for (var s = 0; s < d + 15; s += 0.5) if (containsPlot(c.x + dx * s, c.z + dz * s)) end = s;
    var over = ['ceil', 'arch', 'ext'].map(function (k) { return meshGroups[k]; }).filter(Boolean), y = base.elevation + CHEST;
    function covered(s) { // under the house: a ceiling, roof or balcony above
      upRay.set(new THREE.Vector3(c.x + dx * s, y, c.z + dz * s), UPV); upRay.near = 0.05; upRay.far = 15;
      return upRay.intersectObjects(over, true).some(function (h) { return h.object.isMesh && h.object.visible; });
    }
    // walk in from the plot's edge: walls with open sky behind them (the boundary, garden walls) are
    // crossed and the last one bounds the spot; the house's edge is where a roof or balcony starts
    // overhead; the visitor stands 11 m out from that edge (less where the last wall is nearer)
    var limit = Math.max(4, end - 1.5), at = limit, hits = [];
    for (var k = 0; k < 5; k++) {
      var f = Math.min(at, blockedAt(new THREE.Vector3(c.x + dx * at, y, c.z + dz * at), new THREE.Vector3(-dx, 0, -dz), at)), sh = at - f;
      if (f >= at || covered(sh - 1.2)) break;
      hits.push(+sh.toFixed(1)); limit = sh - 1.2; at = sh - 0.6;
    }
    var edge = 0; for (var s2 = limit; s2 > 0; s2 -= 0.5) if (covered(s2)) { edge = s2; break; }
    at = Math.min(limit, edge + 11);
    arrDbg = { end: end, hits: hits, edge: edge, at: at };
    var q = new THREE.Vector3(c.x + dx * at, 0, c.z + dz * at);
    return { p: isFinite(q.x) && isFinite(q.z) ? q : from, look: c };
  }
  var calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); // no orbit, no flight
  function endArrival() { fly = null; if (introOn) hideIntro(); }
  function groundLevel() {
    var g = D.levels.findIndex(function (l) { return l.elevation >= -0.5; });
    if (g >= 0 && g !== S.level) { S.level = g; S.sel = null; renderUI(); }
  }
  function showIntro() {
    if (introDone || !MESH || S.walk || !outsideGround) return;
    introDone = true;
    groundLevel(); setWalk(true);
    if (!S.walk) return;
    introOn = true; S.auto = false; firstSpin = false;
    $('app').classList.add('introing'); $('intro').hidden = false;
    $('iGo').disabled = $('iAlt').disabled = false; $('iGo').focus({ preventScroll: true }); // keyboard users land on the main choice
    var hb = houseBox(), hs = hb.getSize(new THREE.Vector3()), c = hb.getCenter(new THREE.Vector3()), a = arrival();
    drone = { c: c, r: Math.max(hs.x, hs.z) + 18, h: hb.min.y + 13, look: hb.min.y + 3.5,
      th: Math.atan2(a.p.x - c.x, a.p.z - c.z) + 0.5 }; // starts a little to one side of the gate's view
  }
  function droneFrame(dt) {
    if (!calm) drone.th += dt * 0.045;
    var tall = Math.max(1, 1.3 / camera.aspect), r = drone.r * Math.pow(tall, 0.4); // a phone stands a little further back
    camera.position.set(drone.c.x + Math.sin(drone.th) * r, drone.h, drone.c.z + Math.cos(drone.th) * r);
    camera.lookAt(drone.c.x, drone.look - (tall - 1) * 3, drone.c.z); // and looks lower: the house sits above the title
  }
  function hideIntro() {
    var el = $('intro'); if (el.hidden) return;
    introOn = false;
    $('iGo').disabled = $('iAlt').disabled = true; // no second trip while it fades
    if (el.contains(document.activeElement)) document.activeElement.blur(); // focus is not left on a hidden button
    $('app').classList.remove('introing'); el.classList.add('out');
    setTimeout(function () { el.hidden = true; el.classList.remove('out'); }, 650);
  }
  function enterVilla() {
    hideIntro();
    if (!meshReady) return;
    var from = { p: camera.position.clone(), q: camera.quaternion.clone() }, a = arrival();
    S.auto = false; firstSpin = false;
    if (!S.walk) { groundLevel(); setWalk(true); }
    if (!S.walk || !isFinite(a.p.x) || !isFinite(a.p.z) || !placeWalker(a.p.x, a.p.z)) return; // setWalk's own start stands
    W.yaw = W.vy = Math.atan2(a.look.x - W.pos.x, -(a.look.z - W.pos.z)); W.pitch = W.vp = 0.02;
    W.vel.set(0, 0, 0); W.keys = {}; W.joy = [0, 0]; W.target = null; lastRoom = null;
    var o = new THREE.Object3D(); o.rotation.set(shiftOf(W.vp) - W.vp, -W.vy, 0, 'YXZ');
    var to = W.eye.clone(), mid = from.p.clone().lerp(to, 0.6); mid.y = Math.max(to.y + 3, (from.p.y + to.y) * 0.6);
    if (!calm) fly = { t: 0, dur: 3.6, from: from, to: { p: to, q: o.quaternion.clone() }, mid: mid }; // reduced motion: straight there
  }
  function flyFrame(dt) { // a quadratic arc down to the gate, the view turning to the house as it lands
    fly.t += dt;
    var k = Math.min(1, fly.t / fly.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, u = 1 - e;
    camera.position.set(u * u * fly.from.p.x + 2 * u * e * fly.mid.x + e * e * fly.to.p.x,
      u * u * fly.from.p.y + 2 * u * e * fly.mid.y + e * e * fly.to.p.y, u * u * fly.from.p.z + 2 * u * e * fly.mid.z + e * e * fly.to.p.z);
    var r = Math.min(1, Math.max(0, (k - 0.1) / 0.8)); r = r * r * (3 - 2 * r);
    camera.quaternion.copy(fly.from.q).slerp(fly.to.q, r); if (fly.s0 === undefined) fly.s0 = camera.vShift; setShift(fly.s0 + (-Math.tan(shiftOf(W.vp)) - fly.s0) * r); // lands exactly on the walker's view
    if (k >= 1) { fly = null; W.keys = {}; W.vel.set(0, 0, 0); }
  }
  $('iGo').onclick = enterVilla;
  $('iAlt').onclick = function () { hideIntro(); mode(false); };
  $('bExterior').onclick = function () {
    if (!outsideGround) return;
    if (!S.walk) setWalk(true);
    if (!S.walk) return;
    S.sel = null;
    var eye = exteriorStart();
    if (!placeWalker(eye.x, eye.z)) return;
    W.yaw = W.vy = Math.atan2(-W.pos.x, W.pos.z);
    W.pitch = W.vp = 0;
    W.vel.set(0, 0, 0);
    walkMarker.visible = false; lastRoom = null;
    document.querySelector('.dock').classList.remove('more');
    $('bMore').classList.remove('on');
  };
  // The small dot marks the floor hit. Taps are resolved against the floor itself.
  var walkMarker = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), new THREE.MeshBasicMaterial({ color: 0xC9A25D, transparent: true, opacity: 0.9, depthTest: false }));
  walkMarker.rotation.x = -Math.PI / 2; walkMarker.renderOrder = 10; walkMarker.visible = false; scene.add(walkMarker);
  function floorHit(e) {
    var b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    hit.setFromCamera(ndc, camera); hit.near = 0; hit.far = 60;
    return hit.intersectObjects(solids, false).filter(function (h) { return !isGlass(h.object); })[0];
  }
  function reachable(f) { return f.face.normal.y > 0.6 && f.point.y < W.floor + 5 && f.point.y > W.floor - 5; }
  function aimWalkMarker(e) {
    var f = floorHit(e);
    walkMarker.visible = !!(f && f.face && reachable(f));
    if (walkMarker.visible) walkMarker.position.set(f.point.x, f.point.y + 0.02, f.point.z);
  }
  function walkTo(e) {
    var f = floorHit(e);
    if (!f || !f.face) { say(T('farTap')); return; }
    if (reachable(f)) {
      W.target = f.point.clone();
      walkMarker.position.set(f.point.x, f.point.y + 0.02, f.point.z); walkMarker.visible = true;
    }
    else { // tapped a wall: walk up to just in front of it
      tmp.copy(f.point).sub(W.pos); tmp.y = 0;
      var d = tmp.length(); if (d < 0.6) return;
      W.target = W.pos.clone().addScaledVector(tmp.normalize(), d - 0.5);
    }
    if (W.target) { tmp.copy(W.target).sub(W.pos); tmp.y = 0; W.glide = tmp.length() / 2.2; } // far spots: there in ~2 s
  }
  var move = new THREE.Vector3(), dir = new THREE.Vector3(), levelChanged = false;
  // Short notes over the view (blocked path, unreachable tap); they fade by themselves.
  var sayT = 0;
  function say(msg) {
    var el = $('toast'); el.textContent = msg; el.hidden = false; el.classList.add('on');
    clearTimeout(sayT); sayT = setTimeout(function () { el.classList.remove('on'); }, 1800);
  }
  /* the name of the room the walker is in, over the view (user, 2026-12-20): Revit's room, or for an
     open area its nearest text label within 4 m; a quarter-second check, hidden when not walking */
  var roomNowEl = null, roomNowT = 0, roomNowKey = null;
  function updateRoomNow(dt) {
    if (!roomNowEl) {
      var st = document.querySelector('.stage'); if (!st) return;
      roomNowEl = document.createElement('div'); roomNowEl.className = 'roomnow'; roomNowEl.id = 'roomNow'; roomNowEl.setAttribute('aria-live', 'polite'); roomNowEl.hidden = true; st.appendChild(roomNowEl);
    }
    roomNowT -= dt; if (roomNowT > 0) return; roomNowT = 0.25;
    var name = '';
    if (S.walk && meshReady) {
      var L = levelAt(W.floor + 0.1), x = W.eye.x + CX, y = -W.eye.z + CY;
      var r = allRooms(L).filter(function (q) { return q.poly && inPoly(x, y, q.poly); })[0];
      if (r) name = nm(r);
      else { var bd = 16, bn = null; (L.notes || []).forEach(function (n) { var d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y); if (d < bd) { bd = d; bn = n; } }); if (bn) name = nm(bn); }
    }
    var key = name + '|' + S.lang; if (key === roomNowKey) return; roomNowKey = key;
    roomNowEl.textContent = name; roomNowEl.hidden = !name;
  }
  function stepWalk(dt) {
    var fwd = (W.keys.w || W.keys.arrowup ? 1 : 0) - (W.keys.s || W.keys.arrowdown ? 1 : 0) + W.joy[1];
    var side = (W.keys.d ? 1 : 0) - (W.keys.a ? 1 : 0) + W.joy[0];
    W.yaw += ((W.keys.arrowright ? 1 : 0) - (W.keys.arrowleft ? 1 : 0) + W.turn) * dt * 1.2;
    // Desired velocity: keys at walking pace, or toward a clicked spot, slowing on arrival.
    move.set(0, 0, 0);
    if (fwd || side) {
      W.target = null;
      var sy = Math.sin(W.yaw), cy = Math.cos(W.yaw);
      move.set(sy * fwd + cy * side, 0, -cy * fwd + sy * side);
      if (move.length() > 1) move.normalize();
      move.multiplyScalar(S.pace * (W.crouch ? 0.5 : W.keys.shift ? 2 : 1));
    } else if (W.target) {
      move.copy(W.target).sub(W.pos); move.y = 0;
      var d = move.length();
      if (d < 0.04 && W.vel.length() < 0.15) { W.target = null; move.set(0, 0, 0); }
      else move.multiplyScalar(Math.min(Math.max(S.pace, W.glide), d * 2.2) / Math.max(d, 1e-6)); // ease out
    }
    // Ease velocity toward it: a person speeds up and slows down over ~0.3 s, not instantly.
    W.vel.lerp(move, 1 - Math.exp(-dt * 7));
    move.copy(W.vel).multiplyScalar(dt);
    var len = move.length();
    if (len > 1e-5) {
      dir.copy(move).divideScalar(len);
      var wall = blockedAt(org.set(W.pos.x, W.floor + CHEST, W.pos.z), dir, len + RADIUS);
      if (wall < len + RADIUS) {
        // as in a game: the body slides along the wall instead of stopping dead
        var nx0 = hitN.x, nz0 = hitN.z, nl = Math.hypot(nx0, nz0), slid = false;
        if (nl > 0.3 && !W.target) {
          nx0 /= nl; nz0 /= nl;
          var into = dir.x * nx0 + dir.z * nz0;
          if (into < 0) {
            var sx2 = dir.x - into * nx0, sz2 = dir.z - into * nz0, sl = Math.hypot(sx2, sz2);
            if (sl > 0.05) {
              var slen = len * sl; dir.set(sx2 / sl, 0, sz2 / sl);
              var w2 = blockedAt(org.set(W.pos.x, W.floor + CHEST, W.pos.z), dir, slen + RADIUS);
              if (w2 >= slen + RADIUS) { len = slen; slid = true; var vd = W.vel.x * nx0 + W.vel.z * nz0; if (vd < 0) { W.vel.x -= vd * nx0; W.vel.z -= vd * nz0; } }
            }
          }
        }
        if (!slid) { len = Math.max(0, wall - RADIUS); W.target = null; W.vel.set(0, 0, 0); }
      }
      var nx = W.pos.x + dir.x * len, nz = W.pos.z + dir.z * len;
      var st = stepAt(nx, nz, dir);
      if (st.ok) { W.pos.x = nx; W.pos.z = nz; if (st.f != null) W.floor = st.f; }
      else { W.vel.set(0, 0, 0); if (W.target) { W.target = null; say(T('blocked')); } }
    }
    W.pos.y = W.floor;
    var lv = 0; D.levels.forEach(function (L, i) { if (L.elevation - 0.6 <= W.floor) lv = i; });
    if (lv !== S.level && D.levels[lv].rooms.length + (D.levels[lv].notes || []).length) { S.level = lv; S.sel = null; lastRoom = null; levelChanged = true; }
    // Head: one bob per step and a slight sway every two, scaled by speed and faded in/out.
    var speed = W.vel.length();
    W.amp += ((S.bob ? Math.min(1, speed / 1.4) : 0) - W.amp) * Math.min(1, dt * 5);
    W.phase += speed / STRIDE * Math.PI * dt;
    // a footfall every half bob cycle (each step), heard only while really walking
    var stepN = Math.floor(W.phase / Math.PI);
    if (stepN !== W.lastStep) { W.lastStep = stepN; if (speed > 0.35) footstep(speed); }
    // running: a slightly wider lens; side-stepping: the head leans a little
    var running = W.keys.shift && !W.crouch && speed > S.pace * 1.3 ? 1 : 0;
    W.run += (running - W.run) * Math.min(1, dt * 4);
    var sideV = W.vel.x * Math.cos(W.vy) + W.vel.z * Math.sin(W.vy);
    W.lean += ((S.bob ? -sideV * 0.012 : 0) - W.lean) * Math.min(1, dt * 6);
    W.bobY = 0.022 * W.amp * Math.sin(2 * W.phase); W.bobX = 0.012 * W.amp * Math.sin(W.phase);
    if (S.bob) { // standing still: breathing, which settles once nothing is touched for a while, so the picture can rest
      W.breath = (W.breath || 0) + dt; W.calm = Math.max(0, Math.min(1, (W.calm === undefined ? 1 : W.calm) + (performance.now() - lastTouch < 1500 || W.amp > 0.01 ? dt : -dt)));
      W.bobY += 0.0035 * (1 - W.amp) * W.calm * Math.sin(W.breath * 1.7);
    }
    /* Q / E rise and sink, as in Lumion (user, 2026-12-05): 1 m/s, 3 m/s with Shift; from 40 cm
       over the floor up to 40 m for a look from above. C (crouch) brings the eye back down. */
    var rise = (W.keys.q ? 1 : 0) - (W.keys.e ? 1 : 0);
    if (rise) W.lift = Math.max(0.4 - EYE, Math.min(40, W.lift + rise * dt * (W.keys.shift ? 3 : 1)));
    W.eye.lerp(tmp.set(W.pos.x, W.floor + (W.crouch ? Math.min(EYE, 1.1) : EYE + W.lift), W.pos.z), Math.min(1, dt * 10)); // smooths stairs and crouching too
    // Look: the head turns toward where the pointer drags it, eased.
    var k = 1 - Math.exp(-dt * 14);
    W.vy += (W.yaw - W.vy) * k; W.vp += (W.pitch - W.vp) * k;
  }
  /* Footsteps: synthesised (no sound files): a short filtered noise tap, brighter on stone and
     tiles indoors, duller on the ground outside, louder when running. Starts after the first
     walk gesture (browsers only allow sound after one). */
  var actx = null, noiseBuf = null;
  function footstep(speed) {
    if (!S.steps || !S.walk) return;
    try {
      if (!actx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; actx = new AC(); }
      if (actx.state === 'suspended') actx.resume();
      if (!noiseBuf) { noiseBuf = actx.createBuffer(1, Math.round(actx.sampleRate * 0.12), actx.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
      var out = outsideGround && !containsPlot(W.pos.x, W.pos.z), now = actx.currentTime;
      var src = actx.createBufferSource(), bp = actx.createBiquadFilter(), g = actx.createGain();
      src.buffer = noiseBuf; src.playbackRate.value = 0.85 + Math.random() * 0.3;
      bp.type = 'bandpass'; bp.frequency.value = out ? 700 : 1900 + Math.random() * 500; bp.Q.value = out ? 0.7 : 1.4;
      var vol = Math.min(0.32, 0.1 + speed * 0.06) * (W.crouch ? 0.5 : 1);
      g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + (out ? 0.12 : 0.09));
      src.connect(bp); bp.connect(g); g.connect(actx.destination); src.start(now); src.stop(now + 0.13);
      if (!out) { // the heel's low knock on a hard floor
        var o = actx.createOscillator(), g2 = actx.createGain(); o.frequency.value = 95 + Math.random() * 20;
        g2.gain.setValueAtTime(vol * 0.5, now); g2.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        o.connect(g2); g2.connect(actx.destination); o.start(now); o.stop(now + 0.08);
      }
    } catch (err) { S.steps = false; }
  }
  // Walking is real-time at any frame rate: a long frame is split into short physics steps, so
  // a slow phone neither walks in slow motion nor skips treads.
  var hudElapsed = 0.05;
  function walkFrame(dt) {
    var n = Math.min(12, Math.ceil(dt / 0.034));
    for (var i = 0; i < n; i++) stepWalk(dt / n);
    updateRoomNow(dt);
    if (levelChanged) { levelChanged = false; renderUI(); hudElapsed = 0.05; }
    // Keep canvas and DOM work off the physics cadence. The HUD only needs 20 updates/s.
    hudElapsed += dt;
    if (hudElapsed >= 0.05) {
      hudElapsed %= 0.05;
      showRoom();
      if (map.offsetParent) drawMap();
    }
  }

  /* Mini-map: the level's slab outlines and rooms, north up, with the walker and its view.
     Tapping it moves the walker there. */
  var map = $('map'), mctx = map.getContext('2d'), mapFit = null, mapLevel = -1, mapBig = false, PLAN_PX = 1024;
  /* Two maps, as in a game: the small one is round, centred on the walker and turns with the
     view (ahead is always up, the N mark shows north); M or a tap opens the whole floor, north
     up, with the room names, where a tap moves the walker there. */
  function setMapBig(on) {
    mapBig = !!on; map.classList.toggle('big', mapBig);
    if (mapBig && document.pointerLockElement) document.exitPointerLock();
    var sz = map.clientWidth || 170, dpr = Math.min(window.devicePixelRatio || 1, 2);
    map.width = map.height = Math.round(sz * dpr);
    if (S.walk) drawMap();
  }
  function fitMap() {
    var L = D.levels[S.level], x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    (L.slabs || []).concat(L.rooms).forEach(function (o) {
      o.poly.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    });
    if (!isFinite(x0)) { x0 = minX; x1 = maxX; y0 = minY; y1 = maxY; }
    // the plan image is PLAN_PX square whatever the canvas size; mapFit maps plan metres to its pixels
    var size = PLAN_PX, dpr = 1, pad = 24, cssW = map.clientWidth || 170, cdpr = Math.min(window.devicePixelRatio || 1, 2);
    map.width = map.height = Math.round(cssW * cdpr);
    var k = (size - pad * 2) / Math.max(x1 - x0, y1 - y0, 1);
    mapFit = { k: k * dpr, ox: (size - (x1 - x0) * k) / 2 * dpr, oy: (size - (y1 - y0) * k) / 2 * dpr, x0: x0, y1: y1, dpr: dpr, size: size };
    mapLevel = S.level;
    planImg = MESH && meshReady ? renderPlan() : null;
  }
  // Top-down orthographic render of this level cut at plan height (walls in navy poché,
  // furniture, stairs, doors), the same section the dollhouse uses, so it is the floor's plan.
  var planR = null, planImg = null;
  function renderPlan() {
    var px = PLAN_PX, L = D.levels[S.level], floorY = L.elevation + (L._slabTop || 0);
    if (!planR) {
      planR = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      planR.localClippingEnabled = true; planR.outputEncoding = THREE.sRGBEncoding;
    }
    planR.setPixelRatio(1); planR.setSize(px, px, false);
    var a = fromMap(0, 0), b = fromMap(mapFit.size, mapFit.size);
    var cam = new THREE.OrthographicCamera(a[0] - CX, b[0] - CX, a[1] - CY, b[1] - CY, 0.1, 30 + CUT + 0.6);
    cam.position.set(0, floorY + 30, 0); cam.up.set(0, 0, -1); cam.lookAt(0, floorY, 0);
    var keep = cutPlane.constant, hi = hemi.intensity, si = sun.intensity, lv = lamps.visible;
    cutPlane.constant = floorY + CUT; hemi.intensity = 0.95; sun.intensity = 0.5; lamps.visible = false;
    planR.render(scene, cam);
    var img = document.createElement('canvas'); img.width = img.height = px;
    var ic = img.getContext('2d'); ic.drawImage(planR.domElement, 0, 0);
    wallCut(ic, floorY + CUT);
    cutPlane.constant = keep; hemi.intensity = hi; sun.intensity = si; lamps.visible = lv;
    return img;
  }
  /* The cut walls in solid navy so the map reads as a plan. Revit walls come as open shells (no
     bottom faces), so a top-down render shows nothing inside them: instead each wall's side faces are
     cut at plan height into segments and the band between a face and the facing parallel face
     (4-45 cm away) is filled. Doors and windows are openings in the wall shells, so they stay open. */
  function wallCut(c, y) {
    var segs = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), P = [a, b, d];
    ['wall', 'ext'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) {
      if (!o.isMesh || o.material === glassMat || (o.material && o.material.transparent)) return;
      o.updateMatrixWorld(); var g = o.geometry, pa = g.attributes.position, ix = g.index, n = ix ? ix.count : pa.count;
      for (var i = 0; i < n; i += 3) {
        for (var j = 0; j < 3; j++) P[j].fromBufferAttribute(pa, ix ? ix.getX(i + j) : i + j).applyMatrix4(o.matrixWorld);
        var pts = [];
        for (j = 0; j < 3; j++) { var p0 = P[j], p1 = P[(j + 1) % 3]; if ((p0.y - y) * (p1.y - y) < 0) { var f = (y - p0.y) / (p1.y - p0.y); pts.push([p0.x + (p1.x - p0.x) * f, p0.z + (p1.z - p0.z) * f]); } }
        if (pts.length === 2) segs.push(pts);
      }
    }); });
    if (!segs.length) return;
    // fill each wall between its two faces: for every cut segment, the nearest parallel segment
    // 4-45 cm away (the other face of the same wall) over the stretch where both run
    c.save(); c.fillStyle = c.strokeStyle = '#101725'; c.lineWidth = 1.2; c.lineJoin = 'round';
    function M(x, z) { return toMap(x + CX, -z + CY); }
    var S2 = segs.map(function (sg) { var dx = sg[1][0] - sg[0][0], dz = sg[1][1] - sg[0][1], l = Math.hypot(dx, dz); return { a: sg[0], b: sg[1], l: l, ux: dx / (l || 1), uz: dz / (l || 1) }; }).filter(function (s) { return s.l > 0.01; });
    S2.forEach(function (s) {
      var best = null, bd = 0.45;
      S2.forEach(function (t2) {
        if (t2 === s || Math.abs(s.ux * t2.ux + s.uz * t2.uz) < 0.995) return;
        var d = (t2.a[0] - s.a[0]) * -s.uz + (t2.a[1] - s.a[1]) * s.ux; if (Math.abs(d) < 0.04 || Math.abs(d) > bd) return;
        var p0 = (t2.a[0] - s.a[0]) * s.ux + (t2.a[1] - s.a[1]) * s.uz, p1 = (t2.b[0] - s.a[0]) * s.ux + (t2.b[1] - s.a[1]) * s.uz;
        var lo = Math.max(0, Math.min(p0, p1)), hi = Math.min(s.l, Math.max(p0, p1)); if (hi - lo < 0.02) return;
        bd = Math.abs(d); best = { d: d, lo: lo, hi: hi };
      });
      if (best) {
        var q = [[best.lo, 0], [best.hi, 0], [best.hi, best.d], [best.lo, best.d]].map(function (w) { return M(s.a[0] + s.ux * w[0] - s.uz * w[1], s.a[1] + s.uz * w[0] + s.ux * w[1]); });
        c.beginPath(); c.moveTo(q[0][0], q[0][1]); for (var j = 1; j < 4; j++) c.lineTo(q[j][0], q[j][1]); c.closePath(); c.fill();
      }
      var m0 = M(s.a[0], s.a[1]), m1 = M(s.b[0], s.b[1]); c.beginPath(); c.moveTo(m0[0], m0[1]); c.lineTo(m1[0], m1[1]); c.stroke(); // every face keeps its line
    });
    c.restore();
  }
  function toMap(x, y) { return [mapFit.ox + (x - mapFit.x0) * mapFit.k, mapFit.oy + (mapFit.y1 - y) * mapFit.k]; }
  function fromMap(px, py) { return [(px * mapFit.dpr - mapFit.ox) / mapFit.k + mapFit.x0, mapFit.y1 - (py * mapFit.dpr - mapFit.oy) / mapFit.k]; }
  function drawMap() {
    if (mapLevel !== S.level || !mapFit) fitMap();
    var L = D.levels[S.level], c = mctx, cw = map.width, cdpr = cw / (map.clientWidth || 170);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cw, cw);
    function path(poly) { c.beginPath(); poly.forEach(function (q, i) { var m = toMap(q[0], q[1]); c[i ? 'lineTo' : 'moveTo'](m[0], m[1]); }); c.closePath(); }
    function plan(unit) {
      if (planImg) c.drawImage(planImg, 0, 0);
      else {
        c.lineWidth = unit;
        (L.slabs || []).forEach(function (sl) { path(sl.poly); c.fillStyle = 'rgba(238,237,234,.92)'; c.fill(); c.strokeStyle = '#6E7787'; c.stroke(); });
        L.rooms.forEach(function (r) { path(r.poly); c.strokeStyle = 'rgba(110,119,135,.7)'; c.stroke(); });
      }
    }
    var me = toMap(W.pos.x + CX, -W.pos.z + CY);
    c.fillStyle = '#CFCBC3';
    if (mapBig) { // the whole floor, north up, with the names of the spaces
      c.fillRect(0, 0, cw, cw);
      var s = cw / PLAN_PX, u = 1 / s;
      c.setTransform(s, 0, 0, s, 0, 0); plan(u * cdpr);
      c.font = '600 ' + (12 * cdpr * u) + 'px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      L.rooms.map(function (r) { return { p: r._c, o: r }; }).concat((L.notes || []).map(function (n) { return { p: [n.x, n.y], o: n }; })).forEach(function (q) {
        if (!q.p) return; var m = toMap(q.p[0], q.p[1]), tx = nm(q.o); if (!tx) return;
        c.lineWidth = 3 * cdpr * u; c.strokeStyle = 'rgba(255,255,255,.85)'; c.strokeText(tx, m[0], m[1]); c.fillStyle = '#101725'; c.fillText(tx, m[0], m[1]);
      });
      var a = Math.atan2(Math.cos(W.vy), Math.sin(W.vy)), r = 34 * cdpr * u;
      c.beginPath(); c.moveTo(me[0], me[1]); c.arc(me[0], me[1], r, -a - 0.6, -a + 0.6); c.closePath(); c.fillStyle = 'rgba(201,162,93,.4)'; c.fill();
      c.beginPath(); c.arc(me[0], me[1], 7 * cdpr * u, 0, Math.PI * 2); c.fillStyle = '#C9A25D'; c.fill(); c.strokeStyle = '#101725'; c.lineWidth = 2 * cdpr * u; c.stroke();
      c.setTransform(1, 0, 0, 1, 0, 0);
      return;
    }
    // round minimap: 7 m around the walker, the view direction up
    var R = cw / 2, sc = (R / 7) / mapFit.k, rot = -W.vy;
    c.save(); c.beginPath(); c.arc(R, R, R, 0, Math.PI * 2); c.clip();
    c.fillRect(0, 0, cw, cw);
    c.translate(R, R); c.rotate(rot); c.scale(sc, sc); c.translate(-me[0], -me[1]);
    plan(1 / sc * cdpr);
    c.restore();
    c.save(); c.translate(R, R); // view cone and the walker, always pointing up
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R * 0.55, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); c.closePath(); c.fillStyle = 'rgba(201,162,93,.32)'; c.fill();
    c.beginPath(); c.moveTo(0, -9 * cdpr); c.lineTo(6.5 * cdpr, 7 * cdpr); c.lineTo(0, 3.5 * cdpr); c.lineTo(-6.5 * cdpr, 7 * cdpr); c.closePath();
    c.fillStyle = '#C9A25D'; c.fill(); c.strokeStyle = '#101725'; c.lineWidth = 1.5 * cdpr; c.stroke();
    var nx = Math.sin(rot), ny = -Math.cos(rot), nr = R - 11 * cdpr; // north on the rim
    c.beginPath(); c.arc(nx * nr, ny * nr, 8.5 * cdpr, 0, Math.PI * 2); c.fillStyle = '#101725'; c.fill();
    c.fillStyle = '#fff'; c.font = '700 ' + (10 * cdpr) + 'px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(T('mapN'), nx * nr, ny * nr + 0.5 * cdpr);
    c.restore();
  }
  map.addEventListener('pointerdown', function (e) {
    e.stopPropagation();
    if (!mapFit) return;
    if (!mapBig) { setMapBig(true); return; }
    var b = map.getBoundingClientRect(), k = PLAN_PX / b.width, q = fromMap((e.clientX - b.left) * k, (e.clientY - b.top) * k);
    var w = P(q[0], q[1]);
    if (placeWalker(w.x, w.z)) { W.yaw = openView(); W.vy = W.yaw; W.pitch = W.vp = 0.05; W.vel.set(0, 0, 0); } // arrive looking into the room
    setMapBig(false);
  });
  // Name of the space under the walker: a Revit room, else the nearest plan note within 4 m.
  var lastRoom = null;
  function nameAt(L, x, y) {
    var r = L.rooms.filter(function (r) { return inPoly(x, y, r.poly); })[0], name = '';
    if (r) return nm(r);
    var best = 16;
    (L.notes || []).forEach(function (n) { var d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y); if (d < best) { best = d; name = nm(n); } });
    return name;
  }
  function showRoom() {
    var name = outsideGround && !containsPlot(W.pos.x, W.pos.z) ? T('outside') : nameAt(D.levels[S.level], W.pos.x + CX, -W.pos.z + CY);
    if (name === lastRoom) return;
    lastRoom = name;
    $('here').hidden = !name; $('here').textContent = T('inRoom') + ': ' + name;
  }
  function inPoly(x, y, p) {
    var c = false;
    for (var i = 0, j = p.length - 1; i < p.length; j = i++)
      if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  }
  /* Self-check (?debug, then __walk.audit()): every mistake found so far, measured on the loaded
     villa. All "bad" counts must be 0 after any viewer change; run it on each new villa too.
     - tiles: wall faces tiled although the point in front of them is not in a wet room, kitchen
       or in sight of a basin (tiles showing through a wall: majlis, 2026-11-27);
     - sanitary: wet rooms / bath labels with basins but no WC, or more basins than their size
       allows (a WC read as a basin: guest toilet, 2026-11-27);
     - walking: open floor of each level where a step is refused (stair gap, 2026-11-27);
     - stairs: a Revit "stair" material present but no marble / railing dressing applied;
     - chairs: a dining family's chairs fewer or more than its name says, a dining chair not
       facing its table, a single chair not facing Revit's way (8-chair table showed 4; two bar
       chairs turned round, 2026-11-27). */
  function audit() {
    scene.updateMatrixWorld(true);
    var walls = [], out = { tiles: { checked: 0, tiled: 0, bad: [] }, sanitary: { pieces: sanitaryLog.length, bad: [] }, walking: { checked: 0, bad: [] }, stairs: {} };
    ['wall', 'ext', 'arch'].forEach(function (g) { if (meshGroups[g]) meshGroups[g].traverse(function (o) { if (o.isMesh && o.visible && !o.material.transparent && o.material.side !== THREE.BackSide) walls.push(o); }); });
    var Z = zoneUniforms(), cv = Z.zoneMask.value.image, ctx = cv.getContext('2d'), N = cv.height, img = ctx.getImageData(0, 0, cv.width, N).data;
    function mask(x, z, li) { var px = Math.floor((x - Z.zoneB.value.x) / Z.zoneB.value.z * N + li * N), pz = Math.floor((z - Z.zoneB.value.y) / Z.zoneB.value.z * N), i = (pz * cv.width + px) * 4; return [img[i], img[i + 1], img[i + 2]]; }
    var lv = D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); });
    function li(y) { var k = 0; lv.forEach(function (f, i) { if (i < 4 && f - 0.3 <= y) k = i; }); return k; }
    var rc2 = new THREE.Raycaster(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    function seenByBasin(p, k) {
      return washSpots.some(function (sp) {
        if (li(sp.y + 0.5) !== k) return false;
        var o = new THREE.Vector3(sp.x + sp.fx * 0.3, sp.y + 1.3, sp.z + sp.fz * 0.3), t = new THREE.Vector3(p.x, sp.y + 1.3, p.z), d = t.sub(o), L = d.length();
        if (L > 1.6) return false; rc2.set(o, d.normalize()); rc2.near = 0; rc2.far = Math.max(0.01, L - 0.02); return !rc2.intersectObjects(walls, false).length;
      });
    }
    walls.forEach(function (o) {
      var g = o.geometry, p = g.attributes.position, idx = g.index, cnt = idx ? idx.count : p.count;
      for (var t = 0; t < cnt; t += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); var area = n.length() / 2; if (area < 0.02) continue; n.normalize(); if (Math.abs(n.y) > 0.5) continue;
        var cen = a.clone().add(b).add(c).multiplyScalar(1 / 3), k = li(cen.y); if (cen.y - lv[k] > 3.2) continue; out.tiles.checked++;
        var sp = cen.addScaledVector(n, 0.15), m = mask(sp.x, sp.z, k); if (!(m[2] > 127 && (m[0] > 127 || m[1] > 127))) continue; out.tiles.tiled++;
        // The end of a 10 cm partition butting into a cross wall (villa 4006, between two wet rooms)
        // is a buried strip whose point in front lies in no room: the rooms on either side decide,
        // or the room 30 cm out (a slab edge inside a 20 cm wall).
        var rt = roomTypeAt(sp.x, lv[k] + 0.1, sp.z);
        if (!rt) [[-0.12, 0], [0.12, 0], [0, 0.15]].forEach(function (s) { var r2 = roomTypeAt(sp.x - n.z * s[0] + n.x * s[1], lv[k] + 0.1, sp.z + n.x * s[0] + n.z * s[1]); if (r2 === 'wet' || r2 === 'kitchen') rt = r2; });
        if (rt === 'wet' || rt === 'kitchen' || seenByBasin(sp, k)) continue;
        out.tiles.bad.push(D.levels[k].id + ' ' + sp.x.toFixed(1) + ',' + sp.z.toFixed(1) + ' ' + (rt || '(no room)') + ' facing ' + n.x.toFixed(1) + ',' + n.z.toFixed(1) + ' y ' + (sp.y - lv[k]).toFixed(1));
      }
    });
    // sanitary: group classified pieces by the wet room (or bath label) they stand in
    var groups = {};
    sanitaryLog.forEach(function (q) {
      if (!q.kind) return;
      var L = levelAt(q.y + 0.05), x = q.x + CX, y = -q.z + CY, r = L.rooms.filter(function (r2) { return inPoly(x, y, r2.poly); })[0], key, name, area;
      if (r) { key = L.id + ':' + r.name + '@' + r._c.map(function (v) { return v.toFixed(1); }); name = r.name; area = r.area; }
      else { var best = null, bd = 12; (L.notes || []).forEach(function (q2) { var d2 = (q2.x - x) * (q2.x - x) + (q2.y - y) * (q2.y - y); if (d2 < bd) { bd = d2; best = q2; } }); if (!best) return; key = L.id + ':' + best.name + '@' + best.x.toFixed(1) + ',' + best.y.toFixed(1); name = best.name || ''; area = null; }
      var gr = groups[key] || (groups[key] = { name: name, area: area, basin: 0, wc: 0 }); gr[q.kind]++;
    });
    Object.keys(groups).forEach(function (k) {
      var gr = groups[k], washOnly = /wash|مغسل/i.test(gr.name);
      if (!washOnly && /toil|wc|bath|حمام|دورة/i.test(gr.name) && gr.basin && !gr.wc) out.sanitary.bad.push(k + ': ' + gr.basin + ' basin(s), no WC');
      if (gr.area && gr.basin > Math.max(1, Math.floor(gr.area / 1.5))) /* two basins on a counter need ~3 m2 */ out.sanitary.bad.push(k + ': ' + gr.basin + ' basins in ' + gr.area.toFixed(1) + ' m2');
    });
    out.sanitary.rooms = Object.keys(groups).map(function (k) { return k.split('@')[0] + ' basin ' + groups[k].basin + ' wc ' + groups[k].wc; });
    // walking: every open floor point of each level must accept a step
    var keepF = W.floor;
    if (!solids.length) colliders();
    D.levels.forEach(function (L, k) {
      var fl = lv[k]; if (!L.rooms.length) return;
      for (var x = minX - CX; x <= maxX - CX; x += 0.5) for (var z = -(maxY - CY); z <= -(minY - CY); z += 0.5) {
        var f = floorAt(x, z, fl + HEAD); if (f == null || Math.abs(f - fl) > 0.03) continue; /* open floor: nothing above it up to 2 m (not under a counter) */
        W.floor = f; out.walking.checked++; if (!stepAt(x, z).ok) out.walking.bad.push(L.id + ' ' + x.toFixed(1) + ',' + z.toFixed(1));
      }
    });
    W.floor = keepF;
    var stairLook = (MESH.looks || []).some(function (l) { return /stair/i.test(l.name || ''); });
    out.stairs = { revitStair: stairLook, dressed: stairSwaps.length, bad: stairLook && !stairSwaps.length ? ['stair material found but not dressed'] : [] };
    // chairs
    out.chairs = { placed: chairLog.length, bad: [] };
    var byG = new Map(); chairLog.forEach(function (c) { if (!byG.has(c.G)) byG.set(c.G, []); byG.get(c.G).push(c); });
    (D.furniture || []).forEach(function (f) {
      if (kitchenElements[f.id] || planReplacedIds.has(String(f.id))) return;
      var kind = redressKind(f); if (kind !== 'dining' && kind !== 'chair') return;
      var G = null; byG.forEach(function (list, g) { if (g.userData.elem === f.id) G = g; });
      /* A dining family whose chairs Revit exports on their own: exactly one modern chair per Revit
         chair, each facing the table (villa 4006 showed a second set generated over them), and the
         top reaching each chair (a top cut to a stale "2000x1000" type name left 12 chairs ringing
         a 2 m table). */
      var SG = null; realGroup.children.forEach(function (g) { if (g.userData.elem === f.id && g.userData.sourceChairs) SG = g; });
      if (kind === 'dining' && SG) {
        var mine = byG.get(SG) || [], src0 = SG.userData.sourceChairs;
        if (mine.length !== src0.length) out.chairs.bad.push(f.id + ': ' + mine.length + ' chairs for ' + src0.length + ' Revit chairs');
        src0.forEach(function (c) { if (!elemGroups[c.id] || (S.realFurn && elemGroups[c.id].visible)) out.chairs.bad.push(f.id + ': Revit chair ' + c.id + ' still shown'); });
        var trf = SG.userData.table && SG.userData.table.rect;
        if (trf) mine.forEach(function (c) { var tu = Math.max(trf.u0, Math.min(trf.u1, c.u)) - c.u, tv = Math.max(trf.v0, Math.min(trf.v1, c.v)) - c.v, L = Math.hypot(tu, tv); if (L > 0.01 && (tu * c.fu + tv * c.fv) / L < 0.7) out.chairs.bad.push(f.id + ': a chair not facing the table'); });
        var tr0 = SG.userData.table && SG.userData.table.rect, inv = new THREE.Matrix4().copy(SG.matrix).invert();
        if (!tr0) out.chairs.bad.push(f.id + ': no table top');
        else SG.userData.sourceChairs.forEach(function (c) {
          var q = P((c.bb[0] + c.bb[3]) / 2, (c.bb[1] + c.bb[4]) / 2).applyMatrix4(inv);
          var du = Math.max(tr0.u0 - q.x, 0, q.x - tr0.u1), dv = Math.max(tr0.v0 - q.z, 0, q.z - tr0.v1);
          var deep = Math.min(q.x - tr0.u0, tr0.u1 - q.x, q.z - tr0.v0, tr0.v1 - q.z);
          if (Math.hypot(du, dv) > 0.45) out.chairs.bad.push(f.id + ': Revit chair ' + c.id + ' ' + Math.hypot(du, dv).toFixed(2) + ' m off the table');
          else if (deep > 0.3) out.chairs.bad.push(f.id + ': Revit chair ' + c.id + ' inside the table top');
        });
        return;
      }
      if (!G) { if (kind === 'chair') out.chairs.bad.push(f.id + ' ' + f.name.slice(0, 30) + ': not placed'); return; }
      var list = byG.get(G);
      if (kind === 'dining') {
        var count = diningChairCount(f.name); if (count && count !== list.length) out.chairs.bad.push(f.id + ': ' + list.length + ' chairs, Revit ' + count);
        var tr = G.userData.table && G.userData.table.rect;
        if (tr) list.forEach(function (c) { var tu = Math.max(tr.u0, Math.min(tr.u1, c.u)) - c.u, tv = Math.max(tr.v0, Math.min(tr.v1, c.v)) - c.v, L = Math.hypot(tu, tv) || 1; if ((tu * c.fu + tv * c.fv) / L < 0.7) out.chairs.bad.push(f.id + ': a chair not facing the table'); });
      } else {
        var c = list[0]; if (c.fu < 0.95) out.chairs.bad.push(f.id + ' ' + f.name.slice(0, 30) + ': not facing the Revit direction');
      }
    });
    // Revit chairs of a dining set that were swapped for the modern chair are checked above.
    var chairIds = new Set((D.furniture || []).filter(function (f) { return keepsRevitChair(f) && !replacedChairIds.has(f.id) && !planReplacedIds.has(String(f.id)); }).map(function (f) { return f.id; }));
    var deskIds = new Set((D.furniture || []).filter(function (f) { return keepsRevitDesk(f) && !planReplacedIds.has(String(f.id)); }).map(function (f) { return f.id; }));
    var expectedChairBuckets = MESH.buckets.filter(function (b) { return b.grp === 'furn' && b.opacity === 1 && chairIds.has(b.elem) && !deskIds.has(b.elem); });
    var expectedDeskBuckets = MESH.buckets.filter(function (b) { return b.grp === 'furn' && b.opacity === 1 && deskIds.has(b.elem); });
    var keptChairSources = revitChairSources.filter(function (c) { return !replacedChairIds.has(c.bucket.elem) && !planReplacedIds.has(String(c.bucket.elem)); });
    var keptDeskSources = revitDeskSources.filter(function (c) { return !planReplacedIds.has(String(c.bucket.elem)); });
    out.revitChairs = { kept: new Set(keptChairSources.map(function (c) { return c.bucket.elem; })).size, bad: [] };
    out.revitDesks = { kept: new Set(keptDeskSources.map(function (c) { return c.bucket.elem; })).size, bad: [] };
    if (expectedChairBuckets.length !== keptChairSources.length) out.revitChairs.bad.push('missing source surfaces');
    if (expectedDeskBuckets.length !== keptDeskSources.length) out.revitDesks.bad.push('missing source surfaces');
    keptChairSources.concat(keptDeskSources).forEach(function (c) {
      var position = c.mesh.geometry.attributes.position, id = c.bucket.elem;
      var same = position.count === c.indices.length && c.indices.every(function (v, j) {
        return position.getX(j) === c.position.getX(v) && position.getY(j) === c.position.getY(v) && position.getZ(j) === c.position.getZ(v);
      });
      var chair = chairIds.has(id) && !deskIds.has(id), finish = chair && revitChairFinish(c.bucket);
      if (!same || c.mesh.parent !== elemGroups[id] || elemGroups[id].userData.replaced || !elemGroups[id].visible ||
          (finish && (c.mesh.material !== revitChairMaterial(c.bucket) || !c.mesh.material.userData.triTex))) {
        (chair ? out.revitChairs : out.revitDesks).bad.push(id);
      }
    });
    out.kitchen = { sourceMeshes: kitchenSources.length, triangles: 0, bad: [] };
    kitchenSources.forEach(function (entry, i) {
      var part = entry.part, mesh = part.mesh, cap = part.cap;
      var pos = mesh.geometry.attributes.position, src = entry.source;
      out.kitchen.triangles += entry.indices.length / 3;
      var same = pos.count === entry.indices.length && entry.indices.every(function (v, j) {
        return pos.getX(j) === src.getX(v) && pos.getY(j) === src.getY(v) && pos.getZ(j) === src.getZ(v);
      });
      var visible = !(part.replaced || part.rangeReplacement) || !S.realFurn;
      if (!same || mesh.geometry !== cap.geometry || mesh.parent !== entry.parent ||
          mesh.visible !== visible || cap.visible !== visible || entry.parent.userData.replaced ||
          (part.replaced && (part.role === 'device' ||
            (MESH.furnitureCategories && part.bucket.sourceCategory !== 'casework')))) out.kitchen.bad.push(i);
    });
    var cabinetRuns = kitchenGroup.children.filter(function (g) { return g.userData.kitchenRun; });
    out.kitchen.runs = cabinetRuns.length;
    out.kitchen.appliances = {};
    kitchenParts.forEach(function (part) {
      var kind = part.mesh.userData.appliance;
      if (kind) out.kitchen.appliances[kind] = (out.kitchen.appliances[kind] || 0) + 1;
    });
    out.kitchen.integratedRanges = 0;
    kitchenGroup.children.forEach(function (group) {
      var range = group.userData.integratedRange;
      if (!range) return;
      out.kitchen.integratedRanges++;
      if (range.sources.some(function (part) { return part.rangeReplacement !== group; }) ||
          !range.anchor.equals(new THREE.Vector3().setFromMatrixPosition(group.matrix))) {
        out.kitchen.bad.push('integrated range source or position');
      }
    });
    out.kitchen.sinkAnchors = kitchenPlanAudit.length;
    out.kitchen.sinkRuns = 0;
    out.kitchen.sinkRimGapsMm = [];
    out.kitchen.footprints = [];
    out.kitchen.clearances = 0;
    out.kitchen.infillCells = 0;
    var kitchenMasks = new Set();
    cabinetRuns.forEach(function (group, i) {
      var run = group.userData.kitchenRun, rect = run.rect;
      if (!kitchenMasks.has(run.doorClear)) {
        kitchenMasks.add(run.doorClear);
        out.kitchen.clearances += run.passages;
        out.kitchen.infillCells += run.infill;
      }
      out.kitchen.footprints.push(run.footprint);
      if (run.sink) out.kitchen.sinkRuns++;
      if (run.rimGap != null) {
        out.kitchen.sinkRimGapsMm.push(Math.round(run.rimGap * 1000));
        if (run.rimGap < 0 || run.rimGap > 0.01) out.kitchen.bad.push('sink rim at run ' + i);
      }
      for (var u = rect.i0; u < rect.i1; u++) for (var v = rect.j0; v < rect.j1; v++) {
        if (run.doorClear[u * run.width + v]) { out.kitchen.bad.push('door clearance at run ' + i); return; }
      }
    });
    if (out.kitchen.sinkRuns < out.kitchen.sinkAnchors) out.kitchen.bad.push('missing cabinet under a source sink');
    out.exterior = { checked: 0, bad: [] };
    if (outsideGround) {
      var mid = plotBounds.getCenter(new THREE.Vector3()), start = exteriorStart(), previousFloor = W.floor;
      var grade = outsideGround.position.y;
      W.floor = grade;
      [start, { x: plotBounds.min.x - 3, z: mid.z }, { x: plotBounds.max.x + 3, z: mid.z },
        { x: mid.x, z: plotBounds.min.z - 3 }, { x: mid.x, z: plotBounds.max.z + 3 }].forEach(function (p, i) {
        var step = stepAt(p.x, p.z);
        out.exterior.checked++;
        if (!step.ok || step.f == null || Math.abs(step.f - grade) > 0.04) out.exterior.bad.push(i);
      });
      W.floor = previousFloor;
    }
    out.exterior.gates = exteriorGates.length;
    exteriorGates.forEach(function (gate, i) {
      var axis = gate.side.axis, along = axis === 'x' ? 'z' : 'x';
      var start = new THREE.Vector3(), dir = new THREE.Vector3(), before = W.floor;
      start[along] = gate.center;
      start[axis] = gate.side.at + gate.side.sign * 1.2;
      dir[axis] = -gate.side.sign;
      W.floor = outsideGround.position.y;
      for (var d = 0; d <= 2.4; d += 0.06) {
        var q = start.clone().addScaledVector(dir, d);
        var blocked = blockedAt(q.clone().setY(W.floor + CHEST), dir, 0.26);
        var step = stepAt(q.x, q.z);
        if (!step.ok || blocked < 0.26) { out.exterior.bad.push('gate ' + i + ' at ' + d.toFixed(2)); break; }
        if (step.f != null) W.floor = step.f;
      }
      W.floor = before;
    });
    out.suspendedCeilings = { rooms: suspendedCeilings.length, bad: [] };
    suspendedCeilings.forEach(function (c, i) {
      var y = c.mesh.getWorldPosition(new THREE.Vector3()).y;
      if (Math.abs(c.finishedY - y) > 0.001 ||
          (spotMesh && !spots.some(function (s) { return s.ceiling === c.mesh && Math.abs(s.p.y + 0.012 - y) < 0.001; }))) out.suspendedCeilings.bad.push(i);
    });
    out.floorZones = auditFloorZones();
    out.planRooms = auditPlanRooms();
    out.sourceFurniture = { checked: 0, bad: [] };
    var dressedIds = new Set(realGroup.children.filter(function (g) { return g.visible && g.userData.elem != null; })
      .map(function (g) { return String(g.userData.elem); }));
    if (realGroup.visible) planRooms.forEach(function (p) { p.hidden.forEach(function (id) { dressedIds.add(String(id)); }); }); // furnished from the plan
    realGroup.children.forEach(function (g) { if (g.visible && g.userData.sourceChairs) g.userData.sourceChairs.forEach(function (c) { dressedIds.add(String(c.id)); }); }); // swapped with their table
    Object.keys(elemGroups).forEach(function (id) {
      var g = elemGroups[id];
      out.sourceFurniture.checked++;
      if (g.userData.replaced && !dressedIds.has(id)) out.sourceFurniture.bad.push('missing replacement for ' + id);
    });
    out.woodFinishes = { colors: [], bad: [] };
    var woodTextures = [procFor('wood'), procFor('woodV')], oakColor = new THREE.Color(HONEY_OAK.color).getHexString();
    var bark = new Set(furnMats.filter(function (f) { return f.p.kind === 'bark'; }).map(function (f) { return f.mat; }));
    var woodColors = new Set();
    scene.traverseVisible(function (o) {
      var m = o.material, u = m && m.userData;
      if (o.isMesh && m && m.color && u && !bark.has(m) &&
          woodTextures.indexOf(u.triMapU ? u.triMapU.value : u.triTex) !== -1) woodColors.add(m.color.getHexString());
    });
    out.woodFinishes.colors = Array.from(woodColors);
    out.woodFinishes.bad = out.woodFinishes.colors.filter(function (color) { return color !== oakColor; });
    out.paint = { surfaces: 0, bad: [] };
    var wallScheme = SCHEMES.find(function (sc) { return sc.id === S.finish; });
    finishMeshes.forEach(function (f) {
      if (f.kind !== 'wall' && f.kind !== 'wallReturn') return;
      out.paint.surfaces++;
      var expected = new THREE.Color((wallScheme && wallScheme.wall) || f.color);
      if (!f.m.material.color.equals(expected)) out.paint.bad.push(f.kind);
    });
    out.skirting = { runs: skirtRuns.length, clipped: skippedSkirtSpans, bad: [] };
    if (skirtSupport) skirtRuns.forEach(function (run, index) {
      if (!skirtSupport(run.a, run.b, run.n, run.y, 0.5)) out.skirting.bad.push(index);
    });
    out.seating = auditSeatShapes();
    out.furniturePilot = auditFurniturePilot();
    out.ok = Object.keys(out).every(function (key) { return !out[key].bad || !out[key].bad.length; });
    return out;
  }
  if (perfEnabled) window.__walk = { audit: audit,
    look: function (o) { // try the exposure, window sun and grade without a reload: { ex, exOut, sun, sat, con, lift, vig, hi, bloom, ao }
      if (o.ex != null) EX_IN = o.ex; if (o.exOut != null) EX_OUT = o.exOut; if (o.sun != null) SUN_IN = o.sun; if (o.wall != null) WALL_LIFT = o.wall; if (o.ceil != null) CEIL_LIFT = o.ceil; if (o.key != null) PROBE_K.key = o.key; if (o.env != null) PROBE_K.env = o.env;
      applyNight(); envScale(roomPr && roomPr.on ? PROBE_K.env : 0.5); if (roomPr) roomPr.at.set(1e9, 0, 0);
      [compLite, compAO].forEach(function (c) { if (!c) return; if (o.bloom != null && c._bloom) c._bloom.strength = o.bloom;
        c.passes.forEach(function (q) { var u = q.uniforms || (q.material && q.material.uniforms); if (u && u.con) ['sat', 'con', 'lift', 'vig', 'piv', 'deep'].forEach(function (k) { if (o[k] != null && u[k]) u[k].value = o[k]; }); }); });
      return { ex: renderer.toneMappingExposure, sun: sun.intensity, key: keyLight.intensity, hemi: hemi.intensity };
    },
    gi: function (o) { // try the bake's shares without a reload: { env, lift, key, k, ex }
      if (o.env != null) GI_ENV = o.env; if (o.lift != null) GI_LIFT = o.lift; if (o.key != null) GI_KEY = o.key; if (o.k != null) GI_K = o.k; if (o.ex != null) GI_EX = o.ex / EX_IN;
      applyNight(); if (roomPr) roomPr.at.set(1e9, 0, 0); return { env: GI_ENV, lift: GI_LIFT, key: GI_KEY, k: GI_K, ex: EX_IN * GI_EX, on: !!giU.tex.value };
    }, looks: function () { var out = {}; scene.traverse(function (o) { var b = o.isMesh && o.userData.bk; if (!b) return; var l = lookOf(b), k = b.grp + '|' + (l ? l.name + '|' + (l.cls || '') : '-') + '|' + b.color + '|' + (b.opacity < 1 ? 'glass' : ''); out[k] = (out[k] || 0) + (o.geometry.index ? o.geometry.index.count / 3 : 0); }); return out; }, planSkipped: function () { return planSkipped; }, idless: function () { return idlessLog; }, idlessMap: function (i) { var m = idlessLog[i].map; if (!m) return null; var rows = []; for (var j = 0; j < m.nv; j += 3) { var s = ""; for (var k = 0; k < m.nu; k += 3) { var h = m.H[k * m.nv + j]; s += h > 0.9 ? "#" : h > 0.6 ? "B" : h > 0.3 ? "s" : h > 0.02 ? "." : " "; } rows.push(s); } return rows.join("|"); }, rugs: function () { return rugLog; }, planTry: function (pid) { var e = planSkippedF.filter(function (x) { return x.pid === pid; })[0]; if (!e) return "none"; try { var p = planLiving(e.F); return p ? { s: p.s, c: p.c, Ls: p.Ls, dF: p.dF } : null; } catch (err) { return String(err) + " " + err.stack; } }, planSkippedF: function () { return planSkippedF.map(function (e) { return { pid: e.pid, R: e.F.R, blocked: e.F.blocked.filter(function (b) { return !b.keep; }), kept: e.F.blocked.filter(function (b) { return b.keep; }).length, sides: e.F.sides.map(function (sd) { return { a0: sd.a0, a1: sd.a1, k: sd.samples.map(function (x) { return x.k === 'window' ? 'n' : x.k[0]; }).join("") }; }) }; }); }, planGeo: function () { return { under: underCut.size, fixed: planCuts && planCuts.fixed.length, geo: planLooseGeo.map(function (e) { return [e.g.attributes.position.count, e.removed, e.g.index === e.cut, !!e.orig]; }) }; }, plan: function () { return planRooms.map(function (p) { return { name: p.name, level: p.level, R: p.F.R, O: [p.F.O.x + CX, -p.F.O.z + CY], A: [p.F.A.x, -p.F.A.z], y: p.F.y, sides: p.F.sides.map(function (sd) { return sd.samples.map(function (x) { return x.k === 'window' ? 'n' : x.k[0]; }).join(""); }), loose: p.loose, blocked: p.F.blocked, bed: p.plan.s != null ? { s: p.plan.s, c: p.plan.c, W: p.plan.W, stands: p.plan.stands } : null, hidden: p.hidden.length }; }); }, dining: function () { return diningDbg; }, chairs: function () { return chairLog.map(function (c) { var e = c.G.matrix.elements, p = new THREE.Vector3(c.u, 0, c.v).applyMatrix4(c.G.matrix), d = new THREE.Vector3(c.fu, 0, c.fv).transformDirection(c.G.matrix); return { elem: c.G.userData.elem, kind: c.G.userData.kind, x: +p.x.toFixed(2), z: +p.z.toFixed(2), fx: +d.x.toFixed(2), fz: +d.z.toFixed(2) }; }); }, W: W, mask: function (x, z, li) { var Z = zoneUniforms(), cv = Z.zoneMask.value.image, N = cv.height, px = Math.floor((x - Z.zoneB.value.x) / Z.zoneB.value.z * N + li * N), pz = Math.floor((z - Z.zoneB.value.y) / Z.zoneB.value.z * N); var d = cv.getContext('2d').getImageData(px, pz, 1, 1).data; return [d[0], d[1], d[2]]; }, wash: function () { return washSpots; }, vanities: function () { return vanityLog; }, sanitary: function () { return sanitaryLog; }, sanitarySkip: function () { return sanitarySkip; }, kitchenFromLabel: function () { return kitchenFromLabel; }, kitchenSkipped: function () { return kitchenSkipped; }, kitchenFromEmpty: function () { return kitchenFromEmpty; }, aoPass: function () { return aoHalf; }, arrival: function () { var a = arrival(); return { dbg: arrDbg, p: [a.p.x, a.p.z], look: [a.look.x, a.look.z], gates: exteriorGates.map(function (g) { return { axis: g.side.axis, at: g.side.at, sign: g.side.sign, center: g.center, w: g.max - g.min }; }) }; }, contactMoved: function () { return contactMoved; }, washers: function () { return washCount; }, curtains: function () { return curtainLog; }, curtainProbe: function (px, py, lvl, ax, az) { return curtainProbe && curtainProbe(px, py, lvl, ax, az); }, roomInfo: function (px, py, lvl) { var L = D.levels.filter(function (l) { return l.id === lvl; })[0], rm = allRooms(L).filter(function (r) { return inPoly(px, py, r.poly); })[0], best = null, bd = 1e9; (L.notes || []).forEach(function (n) { var d = (n.x - px) * (n.x - px) + (n.y - py) * (n.y - py); if (d < bd) { bd = d; best = n; } }); return { room: rm ? rm.type + '/' + rm.name : null, label: best ? best.name + '/' + (best.nameAr || '') + ' @' + Math.sqrt(bd).toFixed(1) : null }; }, me: function (yaw) { if (yaw != null) { W.yaw = W.vy = yaw; } return { x: W.pos.x, z: W.pos.z, y: W.floor, yaw: W.yaw, eye: W.eye.y }; }, probeAt: function (eye, at, nx, ny) { camera.position.copy(eye); camera.lookAt(at); camera.updateMatrixWorld(); hit.setFromCamera(new THREE.Vector2(nx, ny), camera); hit.near = 0; hit.far = 80; var h = hit.intersectObjects(scene.children, true).filter(function (x) { return x.object.isMesh && x.object.visible; })[0]; if (!h) return null; var b = h.object.userData.bk, lk = b && lookOf(b), o = h.object, g = ''; while (o) { for (var k in meshGroups) if (meshGroups[k] === o) g = k; o = o.parent; } return { grp: g, look: lk ? lk.name : null, li: b ? b.look : null, rev: b ? b.color : null, col: h.object.material.color ? '#' + h.object.material.color.getHexString() : null, kind: h.object.material.userData && h.object.material.userData.kind, n: [h.face.normal.x, h.face.normal.y, h.face.normal.z].map(function (v) { return +v.toFixed(2); }), y: +h.point.y.toFixed(2), d: +h.distance.toFixed(2) }; }, stepAt: function (x, z, d) { return stepAt(x, z, d); }, wideAt: function (x, z, h, d) { return wideAt(x, z, h, d); }, unpack: function (b) { return unpackModel(b); }, blockedAt: blockedAt, floorAt: floorAt, solids: function () { return solids; }, doors: function () { return leafPivots; }, place: function (x, z) { return placeWalker(x, z); }, scene: scene, groups: meshGroups, cx: CX, cy: CY, orbit: function (x, y, h, r, th, ph) { goal.t.copy(P(x, y, h)); goal.r = r; goal.th = th; goal.ph = ph; }, frame: function (eye, at) { if (S.walk !== lastWalkL && meshReady) { lastWalkL = S.walk; applyNight(); } if (sky) sky.visible = S.walk; mirrorGroup.visible = S.walk; renderer.setSize(1200, 800, false); camera.aspect = 1.5; applyLens(); sizeAO(); renderer.shadowMap.needsUpdate = true; camera.position.copy(eye); camera.lookAt(at); camera.updateMatrixWorld(); if (sky) skyFollow(); if (S.walk && MESH) dayLight(0, true); updateFloorRefl(); updateGI(9); if (useAO()) composer.render(); else renderer.render(scene, camera); var url = renderer.domElement.toDataURL('image/jpeg', 0.85); resize(); return url; }, loadSeconds: function () { return loadSeconds; }, present: function () { return { view: viewState(), apply: applyView, tour: tourStops, notes: notes, measure: mPts }; }, stairZoneDbg: function () { return stairZones.map(function (z) { return z.dbg; }); }, stairZones: function () { return stairZones.map(function (z) { return [z.min.x, z.min.y, z.min.z, z.max.x, z.max.y, z.max.z].map(function (v) { return +v.toFixed(2); }); }); }, stairSwaps: function () { return stairSwaps.length; }, dressZones: function () { return dressZoneList && dressZoneList.map(function (l) { return l.map(function (z) { return { name: z.name, poly: z.poly }; }); }); }, wardrobes: function () { return raisedWardrobes.map(function (w) { return { room: w.room, level: w.level, from: w.from, to: w.to, area: w.area }; }); }, photos: function () { return photoLog; }, roomLight: function () { return { on: !!(roomPr && roomPr.on), shots: probeLog.shots, last: probeLog.last, face: roomPr && roomPr.face, k: PROBE_K }; }, mirrorFrames: function () { return mirrorFrames; }, revitSpots: function () { return { n: revitSpotList.length, elems: revitSpotElems.length, on: revitSpotGroup.visible, list: revitSpotList }; }, interior: function () { return { suspended: suspendedCeilings, spots: spots, cove: coveGroup.children.map(function (c) { return c.count; }), finish: finishMeshes.map(function (f) { return f.kind; }) }; }, floorRefl: function () { return { u: floorReflU, mesh: floorRefl, r: renderer, gi: giU }; } };
  // Keys by their place on the keyboard (e.code), so WASD works on an Arabic layout too.
  var KEYCODE = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e', ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright' };
  function keyOf(e) { return KEYCODE[e.code] || (e.key || '').toLowerCase(); }
  var lockEnded = 0;
  window.addEventListener('keydown', function (e) {
    if (!S.walk || photoDialog.open || !$('pmenu').hidden || /input|textarea/i.test(e.target.tagName)) return;
    var k = keyOf(e);
    if (k === 'escape') {
      if (routePlaying) { stopCameraRoute(); return; }
      if (mapBig) { setMapBig(false); return; }
      if (document.pointerLockElement || performance.now() - lockEnded < 400) return; // Esc first frees the mouse
      mode(false); return;
    }
    if (e.code === 'KeyC' && !e.repeat) { if (W.lift) { W.lift = 0; W.crouch = false; } else W.crouch = !W.crouch; return; }
    if (e.code === 'KeyM' && !e.repeat) { setMapBig(!mapBig); return; }
    W.keys[k] = true; W.keys.shift = e.shiftKey;
    if (/^arrow/.test(k) || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', function (e) { W.keys[keyOf(e)] = false; W.keys.shift = e.shiftKey; });
  // No pointer lock on a double click (user, 2026-12-05): the mouse drags to look, that's all.
  document.addEventListener('pointerlockchange', function () {
    var on = document.pointerLockElement === canvas;
    if (!on) lockEnded = performance.now();
    document.body.classList.toggle('locked', on);
    if (on) { walkMarker.visible = false; say(T('lockOn')); }
  });
  document.addEventListener('mousemove', function (e) {
    if (document.pointerLockElement !== canvas || !S.walk) return;
    W.yaw -= e.movementX * 0.0022; W.pitch = Math.max(-1.2, Math.min(1.2, W.pitch - e.movementY * 0.0022));
  });
  window.addEventListener('blur', function () { W.keys = {}; W.joy = [0, 0]; });

  /* ---------- phone controls ----------
     Joystick (left thumb) walks and side-steps, analog: a small push creeps, a full push walks
     at the set pace. The other thumb drags anywhere to look. Round buttons top right: details,
     full screen and, while walking, the key plan and the walk settings. Floors stand on the
     right edge. Nothing here runs per frame. */
  (function () {
    var pad = $('joy'), knob = pad.firstElementChild, id = null, app = $('app');
    function set(e) {
      var b = pad.getBoundingClientRect(), r = b.width / 2;
      var x = (e.clientX - b.left - r) / r, y = (e.clientY - b.top - r) / r, d = Math.hypot(x, y);
      if (d > 1) { x /= d; y /= d; d = 1; }
      knob.style.transform = 'translate(' + (x * r * 0.62) + 'px,' + (y * r * 0.62) + 'px)';
      var g = d < 0.12 ? 0 : (d - 0.12) / 0.88; // dead zone, then a soft curve for fine steps
      g = g * g * (3 - 2 * g);
      W.joy = d ? [x / d * g, -y / d * g] : [0, 0];
    }
    pad.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation(); id = e.pointerId; W.target = null;
      try { pad.setPointerCapture(id); } catch (err) { /* synthetic pointer */ }
      pad.classList.add('on'); set(e);
    });
    pad.addEventListener('pointermove', function (e) { if (e.pointerId === id) set(e); });
    function end(e) { if (e.pointerId !== id) return; id = null; W.joy = [0, 0]; knob.style.transform = ''; pad.classList.remove('on'); }
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); pad.addEventListener('lostpointercapture', end);
    pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    function toggle(cls, btn, on) { on = app.classList.toggle(cls, on); if (btn) btn.classList.toggle('on', on); return on; }
    function sheet(on) { toggle('sheet', $('fInfo'), on); }
    $('fInfo').onclick = function () { sheet(); };
    $('scrim').onclick = $('grab').onclick = function () { sheet(false); };
    // picking a space, a view or a finish in the sheet shows it: close the sheet on phones
    $('aside').addEventListener('click', function (e) { if (MOB.matches && e.target.closest('li')) sheet(false); });
    // the key plan and the settings share the top corner: one at a time
    $('fMap').onclick = function () { if (toggle('map-open', $('fMap'))) toggle('set-open', $('fSet'), false); drawMap(); };
    $('fSet').onclick = function () { if (toggle('set-open', $('fSet'))) toggle('map-open', $('fMap'), false); };
    $('bMore').onclick = function () { var d = document.querySelector('.dock'); $('bMore').classList.toggle('on', d.classList.toggle('more')); };
    var root = document.documentElement, fs = root.requestFullscreen || root.webkitRequestFullscreen;
    if (fs && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      $('fFull').hidden = false;
      $('fFull').onclick = function () {
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else fs.call(root, { navigationUI: 'hide' });
      };
    }
    // floors: in the bar on wide screens, a stack on the right edge on phones
    var levels = $('levels'), dock = document.querySelector('.dock');
    function place() { var host = MOB.matches ? stage : dock; if (levels.parentNode !== host) host.appendChild(levels); }
    place();
    if (MOB.addEventListener) MOB.addEventListener('change', place); else if (MOB.addListener) MOB.addListener(place);
  })();

  /* ---------- loop ---------- */
  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; applyLens(); sizeAO();
    // key plan sits just above the bottom bar, however many rows the bar wraps to
    var dock = document.querySelector('.dock'), sb = stage.getBoundingClientRect().bottom, topY = sb;
    [dock, $('pcards')].forEach(function (el) { if (el && el.offsetHeight) topY = Math.min(topY, el.getBoundingClientRect().top); }); // the space cards too
    if (dock) map.style.bottom = $('walkctl').style.bottom = (topY < sb ? sb - topY + (w < 860 ? 10 : 14) : 32) + 'px';
    var fit = SIZE * 2.4 * Math.max(1, 1.15 / camera.aspect);
    if (Math.abs(goal.r - HOME.r) < 0.01) goal.r = fit;
    HOME.r = fit;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);
  var v = new THREE.Vector3();
  var clock = new THREE.Clock();
  // Reduce quality after a sustained slowdown, before frame time falls below 30 fps.
  // Turn off automatic AO first; on a later sample lower the render resolution if needed.
  // Touching the AO switch hands the choice to the visitor.
  var perfT = 0, perfF = [], aoAuto = true, aoBlocked = false, aoBox = null;
  function perfWatch(dt) {
    if (!S.walk) { perfT = 0; perfF = []; return; }
    perfT += dt; perfF.push(dt);
    if (perfT < 2) return;
    perfF.sort(function (a, b) { return a - b; });
    var med = perfF[perfF.length >> 1], pr = renderer.getPixelRatio();
    if (aoAuto && S.ao && med > 0.03) { S.ao = false; aoBlocked = true; }
    else if (med > 0.032 && pr > 0.75) { renderer.setPixelRatio(Math.max(0.75, pr - 0.25)); resize(); }
    if (aoBox) aoBox.checked = S.ao;
    perfT = 0; perfF = [];
  }
  if (perfEnabled && window.__walk) {
    window.__walk.perf = perf;
    window.__walk.furnitureReport = furnitureReport;
    window.__walk.tvZones = function () { return tvZones; };
    window.__walk.tvPanes = function () { return tvPanes; };
    window.__walk.pilotList = function () { // every placed library model: code, the Revit role it stands for, where it stands (world), yaw, size and room
      return furniturePilot.loaded.map(function (f) {
        var p = f.plan, w = f.target.localToWorld(new THREE.Vector3(p.origin[0], 0, p.origin[1])), sz = f.bounds || [0, 0, 0];
        return { code: f.code, role: f.role, at: [w.x, w.y, w.z].map(function (v) { return +v.toFixed(2); }), yaw: Math.round(p.yaw * 180 / Math.PI),
          size: [sz[0] * p.scale[0], sz[1] * p.scale[1], sz[2] * p.scale[2]].map(function (v) { return +v.toFixed(2); }), room: roomTypeAt(w.x, w.y + 0.2, w.z), scale: p.scale.map(function (v) { return +v.toFixed(3); }), want: f.job && (f.job.bed ? f.job.bed.size : f.job.chair ? [f.job.chair.w, f.job.chair.d, f.job.chair.h] : null) };
      });
    };
    window.__walk.measurePerf = measurePerf;
    window.__walk.skirts = function () { return skirtRuns; };
    window.__walk.skirtReject = function () { return skirtReject; };
    if (debugParams.has('perf')) {
      perfPanel = document.createElement('button');
      perfPanel.type = 'button';
      perfPanel.textContent = 'قياس الأداء';
      Object.assign(perfPanel.style, { position: 'absolute', top: '12px', left: '12px', zIndex: 80,
        padding: '8px 12px', color: '#fff', background: '#151d2b', border: '1px solid #a88a54',
        borderRadius: '6px', cursor: 'pointer' });
      perfPanel.onclick = function () {
        if (perfPending) return;
        if (!S.walk || !meshReady) { perfPanel.textContent = 'افتح وضع التجوّل للقياس'; return; }
        perfPanel.textContent = 'جاري قياس 120 إطار…';
        measurePerf().catch(function () { perfPanel.textContent = 'القياس اتوقف · حاول تاني'; });
      };
      stage.appendChild(perfPanel);
    }
  }
  /* Shaders side by side. Three r128 makes a program and at once asks the driver for its result, so each one is
     waited for before the next begins: 29 programs took 5.5 s of the first 4067 frame, one after another. Here
     the frame is first walked without drawing: every program it needs is only started, the driver builds them
     together, and the picture is drawn when they are ready (the loading note, or the last picture, stays).
     Done again when the light or the view changes the set (walking, night, the library's arrival). ?warm=off. */
  var warmOn = debugParams.get('warm') !== 'off', warmDone = {}, warmWait = null, warmGL = renderer.getContext(), warmExt = warmGL.getExtension('KHR_parallel_shader_compile');
  function warmStart(draw) {
    var gl = warmGL, fresh = new Set(), used = new Set(), empty = new THREE.BufferGeometry(), had = new Set(renderer.info.programs);
    var direct = renderer.renderBufferDirect, check = renderer.debug.checkShaderErrors, create = gl.createProgram, ask = gl.getProgramParameter, use = gl.useProgram;
    try {
      renderer.debug.checkShaderErrors = false;
      gl.createProgram = function () { var p = create.call(gl); fresh.add(p); return p; };
      gl.getProgramParameter = function (p, what) { return fresh.has(p) && (what === gl.ACTIVE_UNIFORMS || what === gl.ACTIVE_ATTRIBUTES) ? 0 : ask.call(gl, p, what); };
      gl.useProgram = function (p) { if (!fresh.has(p)) use.call(gl, p); };
      gl.clear = function () {}; // the picture on screen stays
      renderer.renderBufferDirect = function (cam, sc, geo, mat, obj, group) { // no vertices: the program is made and set, nothing is drawn
        direct.call(renderer, cam, sc, empty, mat, obj, group);
        var cur = renderer.properties.get(mat).currentProgram; if (cur && fresh.has(cur.program)) used.add(mat);
      };
      draw();
    } finally {
      delete gl.createProgram; delete gl.getProgramParameter; delete gl.useProgram; delete gl.clear;
      renderer.renderBufferDirect = direct; renderer.debug.checkShaderErrors = check;
      // the new programs were read while empty: read them again when first used, and set their materials up anew
      renderer.info.programs.forEach(function (p) {
        if (had.has(p)) return;
        var Uniforms = p.getUniforms().constructor, real = null;
        p.getUniforms = function () { return real || (real = new Uniforms(gl, p.program)); };
      });
      used.forEach(function (m) { renderer.properties.remove(m); });
      renderer.state.useProgram(null);
      shadowDirty = true;
    }
    return { list: Array.from(fresh), t: performance.now() };
  }
  function warmReady(w) { return !warmExt || performance.now() - w.t > 8000 || w.list.every(function (p) { return warmGL.getProgramParameter(p, warmExt.COMPLETION_STATUS_KHR); }); }
  function warmThen(draw, done) { // the same for a picture taken beside the frames (the glass): the view goes on meanwhile
    if (!warmOn) { done(); return; }
    if (warmWait) { setTimeout(function () { warmThen(draw, done); }, 100); return; }
    var w; try { w = warmStart(draw); } catch (e) { warmOn = false; console.warn('showcase warm:', e); done(); return; }
    if (warmLog) warmLog.push(['glass', w.list.length, 0]);
    (function wait() { if (warmReady(w)) done(); else setTimeout(wait, 50); })();
  }
  function warmFrame(draw) { // true: this frame is not drawn, its programs are still being built
    if (!warmOn || !meshReady) return false;
    if (warmWait) {
      if (!warmReady(warmWait)) return true;
      warmWait.list.forEach(function (p) { if (!warmGL.getProgramParameter(p, warmGL.LINK_STATUS)) console.error('showcase shader:', warmGL.getProgramInfoLog(p)); });
      if (warmLog) warmLog.push([warmWait.key, warmWait.list.length, Math.round(performance.now() - warmWait.t)]);
      warmWait = null; $('loading').hidden = true; return false;
    }
    var key = (S.walk ? 'walk' : 'orbit') + (S.night ? '-night' : '') + (S.ao ? '-ao' : '') + (furniturePilot.status === 'ready' ? '-lib' : '-' + furniturePilot.loaded.length);
    if (warmDone[key]) return false;
    var first = !Object.keys(warmDone).length; warmDone[key] = true;
    try { warmWait = warmStart(draw); warmWait.key = key; } catch (e) { warmOn = false; warmWait = null; console.warn('showcase warm:', e); return false; }
    if (!warmWait.list.length) { warmWait = null; return false; }
    if (first) $('loading').hidden = false;
    return true;
  }
  var warmLog = perfEnabled ? (window.__warm = []) : null;
  /* Nothing moves, nothing to draw. The whole picture (shade, bloom, reflections) was drawn again every frame
     while the visitor only looked at it: a phone in the hand got hot for the same image. It is drawn while the
     view moves, for a moment after any touch or key, and while something runs by itself; at rest four times a
     second, so a change nobody announced still shows. ?idle=off draws always. */
  var idleOn = debugParams.get('idle') !== 'off', awakeTill = 0, lastTouch = 0, lastDraw = 0, restBusy = true, seenCam = new THREE.Matrix4(), seenLens = 0;
  ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart', 'touchmove', 'keydown', 'keyup', 'click', 'input', 'change', 'resize'].forEach(function (n) {
    window.addEventListener(n, function () { lastTouch = performance.now(); awakeTill = Math.max(awakeTill, lastTouch + 1500); }, { capture: true, passive: true });
  });
  function atRest(now) {
    var m = camera.matrixWorld.elements, q = seenCam.elements, moved = Math.abs(camera.projectionMatrix.elements[0] + 7 * camera.projectionMatrix.elements[9] - seenLens) > 1e-6;
    for (var i = 0; i < 16 && !moved; i++) moved = Math.abs(m[i] - q[i]) > 1e-5;
    if (moved) { seenCam.copy(camera.matrixWorld); seenLens = camera.projectionMatrix.elements[0] + 7 * camera.projectionMatrix.elements[9]; awakeTill = Math.max(awakeTill, now + 2500); } // the light settles a little after a step
    var busy = !idleOn || now < awakeTill || !meshReady || perfPending || videoRecorder || routePlaying || introOn || fly || S.auto || renderer.shadowMap.needsUpdate ||
      furniturePilot.status === 'loading' || (roomPr && roomPr.face >= 0) || (glassOn && outEnv && outEnv.face >= 0);
    restBusy = !!busy;
    if (busy) { restN = 0; sunBack(); } else if (restN >= REST_SHOTS && now - lastDraw < 250) return true;
    lastDraw = now; return false;
  }
  /* At rest the picture gets better instead: the same view is drawn 16 times, each shifted by less than a pixel,
     and averaged, so window frames, railings, planting and shade lose their steps, as in a render. It costs
     nothing while moving, and the first shot is the unshifted one, so nothing jumps. ?rest=off. */
  var REST_SHOTS = debugParams.get('rest') === 'off' || !THREE.Pass || !THREE.Pass.FullScreenQuad ? 0 : 16, restN = 0, rest = null;
  function halton(i, b) { var f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  function drawView() { if (useAO()) composer.render(); else renderer.render(scene, camera); }
  /* The still picture also gets the sun's real edge: the sun is a disc, so a shadow is sharp at the foot of a
     thing and soft further off. Each shot takes the sun from another point of the disc (SUN_DISC, a slightly
     hazy sky), and the contact shade other sample directions, so their grain averages out. Desktops only. */
  var SUN_DISC = +(debugParams.get('sunDisc') || 0.009), sunHome = new THREE.Vector3(), sunShot = new THREE.Vector3(), sunOff = false;
  function sunBack() { if (!sunOff) return; sunOff = false; if (sun.position.equals(sunShot)) { sun.position.copy(sunHome); renderer.shadowMap.needsUpdate = true; } }
  function sunDisc(n) {
    if (PILOT_LOD1 || S.night || !S.walk || !(SUN_DISC > 0)) return;
    if (!sunOff) { sunHome.copy(sun.position); sunOff = true; }
    var u = new THREE.Vector3(0, 1, 0).cross(sunHome).normalize(), v = new THREE.Vector3().copy(sunHome).cross(u).normalize();
    var r = SUN_DISC * sunHome.length() * Math.sqrt(halton(n, 5)), t = halton(n, 7) * 2 * Math.PI;
    sun.position.copy(sunHome).addScaledVector(u, r * Math.cos(t)).addScaledVector(v, r * Math.sin(t)); sunShot.copy(sun.position);
    renderer.shadowMap.needsUpdate = true;
  }
  function aoTurn() {
    var sa = aoHalf && aoHalf.sa, tx = sa && sa.noiseTexture, d = tx && tx.image && tx.image.data; if (!d || d.length < 64 || !(d instanceof Float32Array)) return;
    for (var i = 0; i < d.length; i += 4) { var a = 2 * Math.PI * Math.random(); d[i] = Math.cos(a); d[i + 1] = Math.sin(a); d[i + 2] = Math.random() - 0.5; }
    sa.kernel.forEach(function (k) { var a = 2 * Math.PI * Math.random(), x = k.x, y = k.y; k.x = x * Math.cos(a) - y * Math.sin(a); k.y = x * Math.sin(a) + y * Math.cos(a); }); // lengths kept
    tx.needsUpdate = true;
  }
  function restDraw() {
    var c = renderer.domElement, w = c.width, h = c.height;
    if (!rest || rest.w !== w || rest.h !== h) {
      if (rest) { rest.a.dispose(); rest.b.dispose(); rest.shot.dispose(); }
      var mk = function () { return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false }); };
      var shot = new THREE.DataTexture(null, w, h, THREE.RGBAFormat); shot.minFilter = shot.magFilter = THREE.NearestFilter; shot.generateMipmaps = false;
      rest = { w: w, h: h, a: mk(), b: mk(), shot: shot, quad: rest ? rest.quad : new THREE.Pass.FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { was: { value: null }, now: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D was; uniform sampler2D now; uniform float k; varying vec2 vUv; void main() { gl_FragColor = k >= 1.0 ? texture2D(now, vUv) : mix(texture2D(was, vUv), texture2D(now, vUv), k); }' })) };
      restN = 0;
    }
    var n = restN % 64;
    if (n) { camera.setViewOffset(w, h, halton(n, 2) - 0.5, halton(n, 3) - 0.5, w, h); sunDisc(n); aoTurn(); }
    try { drawView(); } finally { if (n) camera.clearViewOffset(); }
    var u = rest.quad.material.uniforms, cur = renderer.getRenderTarget();
    renderer.setRenderTarget(null); renderer.copyFramebufferToTexture(new THREE.Vector2(0, 0), rest.shot);
    u.now.value = rest.shot; u.was.value = rest.a.texture; u.k.value = restN ? Math.max(1 / (restN + 1), 1 / REST_SHOTS) : 1; // a late change still comes through
    renderer.setRenderTarget(rest.b); rest.quad.render(renderer);
    var t = rest.a; rest.a = rest.b; rest.b = t;
    u.now.value = rest.a.texture; u.was.value = null; u.k.value = 1;
    renderer.setRenderTarget(null); rest.quad.render(renderer);
    renderer.setRenderTarget(cur); restN++;
  }
  function frame() {
    if (contextLost) { finishPerfFrame(null); return; }
    var perfStart = perfPending && S.walk && !document.hidden ? performance.now() : null;
    if (perfEnabled) renderer.info.reset(); // before the reflections and the room light: they draw too
    if (photoDialog.open || routeDialog.open) { finishPerfFrame(null); clock.getDelta(); requestAnimationFrame(frame); return; }
    var real = Math.min(clock.getDelta(), 0.4), dt = Math.min(real, 0.1);
    swingDoors(dt); updateExteriorGates(); nightLights(performance.now());
    [compLite, compAO].forEach(function (cmp) { if (cmp && cmp._fin) { var fu = cmp._fin.material.uniforms; fu.live.value = S.walk ? 1 : 0; if (performance.now() < awakeTill) fu.time.value = performance.now() / 1000; } });
    if (routePlaying && !S.walk) stopCameraRoute();
    if (camera.vShift && S.walk && (routePlaying || introOn)) setShift(0); // these aim the camera themselves
    if (S.walk && routePlaying) routeFrame(real);
    else if (S.walk && introOn) droneFrame(real);
    else if (S.walk && fly) flyFrame(real);
    else if (S.walk) {
      walkFrame(real);
      camera.position.set(W.eye.x + Math.cos(W.vy) * W.bobX, W.eye.y + W.bobY, W.eye.z + Math.sin(W.vy) * W.bobX);
      aimWalk(W.vp, W.vy, W.lean);
      var fl = S.lens / (1 + 0.12 * W.run); if (Math.abs(camera.getFocalLength() - fl) > 0.05) camera.setFocalLength(fl);
    } else {
      if (S.auto) goal.th += 0.0035;
      if (!spin.live && (spin.th || spin.ph)) {
        goal.th += spin.th; goal.ph = Math.min(1.45, Math.max(0.02, goal.ph + spin.ph));
        var fade = Math.exp(-dt * 4); spin.th *= fade; spin.ph *= fade;
        if (Math.abs(spin.th) + Math.abs(spin.ph) < 1e-4) spin.th = spin.ph = 0;
      }
      var k = 1 - Math.exp(-dt * 8); // same feel at any frame rate
      cam.th += (goal.th - cam.th) * k; cam.ph += (goal.ph - cam.ph) * k; cam.r += (goal.r - cam.r) * k; cam.t.lerp(goal.t, k);
      var sp = Math.sin(cam.ph);
      camera.position.set(cam.t.x + cam.r * sp * Math.sin(cam.th), cam.t.y + cam.r * Math.cos(cam.ph), cam.t.z + cam.r * sp * Math.cos(cam.th));
      camera.lookAt(cam.t); aimOrbit(Math.PI / 2 - cam.ph);
    }
    if (sky) { sky.visible = S.walk; skyFollow(); }
    mirrorGroup.visible = S.walk;
    if (S.walk !== lastWalkL && meshReady) { lastWalkL = S.walk; applyNight(); }
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    if (S.walk) { // a mirror is rendered only when the visitor stands in front of it, the nearest one
      var near = null, nd = 3.2;
      mirrorGroup.children.forEach(function (m) {
        if (m.userData.screen) return; // a television is always there, see tvLive
        m.visible = false; var dx = camera.position.x - m.position.x, dz = camera.position.z - m.position.z, dy = camera.position.y - m.position.y;
        var dd = Math.sqrt(dx * dx + dy * dy + dz * dz), f = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion);
        if (dd < nd && f.x * dx + f.y * dy + f.z * dz > 0) { nd = dd; near = m; }
      });
      if (near) near.visible = true;
      tvLive(dt, !!near);
    }
    floorCull();
    perfWatch(dt);
    if (warmOn && !roomPr && probeWanted()) { probeInit(); roomPr.flipCam.update(renderer, roomPr.flip); roomPr.env = roomPr.pm.fromCubemap(roomPr.rt2.texture); } // an empty room light, for its kind
    if (warmFrame(function () {
      var env = scene.environment, room = probeWanted() && roomPr && roomPr.env;
      function faces() { roomPr.cam.position.copy(camera.position); roomPr.cam.updateMatrixWorld(true); for (var i = 0; i < 6; i++) probeFace(i); }
      if (room) { faces(); scene.environment = roomPr.env.texture; faces(); } // the first room light is taken under the sky's, the next ones and the view under the room's: two sets
      drawView();
      scene.environment = env;
    })) { finishPerfFrame(null); requestAnimationFrame(frame); return; }
    if (S.walk && MESH) dayLight(dt);
    if (MESH) roomProbe(dt);
    if (MESH) glassSide(dt);
    if (perfEnabled && meshReady && !firstInteractiveMarked) perfMark('first-frame-start');
    camera.updateMatrixWorld();
    if (atRest(performance.now())) { requestAnimationFrame(frame); return; }
    updateFloorRefl(); updateGI(dt);
    if (REST_SHOTS && performance.now() >= awakeTill && restBusy === false) restDraw(); else drawView();
    $('labels').style.visibility = S.walk ? 'hidden' : '';
    if (!S.walk) placeLabels();
    if (perfEnabled && meshReady && !firstInteractiveMarked) {
      firstInteractiveMarked = true;
      perfMark('first-interactive-frame');
    }
    finishPerfFrame(perfStart);
    requestAnimationFrame(frame);
  }
  /* Room and note labels never overlap: the selected or hovered space first, then the biggest
     spaces, then plan notes; a label whose box would cover one already placed stays hidden.
     Small rooms (baths, stores) only label on hover/selection. Sizes are measured once. */
  function placeLabels() {
    var w = stage.clientWidth, h = stage.clientHeight, L = D.levels[S.level], list = [], boxes = [];
    L.rooms.forEach(function (r) {
      if (!r._lbl) return;
      v.copy(P(r._c[0], r._c[1], L.elevation + 0.1)).project(camera);
      var on = r === S.sel || r === S.hover, big = r.area >= (MOB.matches ? 12 : 7);
      list.push({ el: r._lbl, ok: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && (on || big), x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, pri: on ? 1e6 : r.area });
    });
    noteLbls.forEach(function (n) {
      v.copy(P(n.x, n.y, L.elevation + (L._slabTop || 0) + 0.1)).project(camera);
      list.push({ el: n.el, ok: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, pri: 5 });
    });
    list.sort(function (a, b) { return b.pri - a.pri; });
    list.forEach(function (o) {
      var el = o.el, show = o.ok;
      if (show) {
        if (!el._w) { el._w = el.offsetWidth + 6; el._h = el.offsetHeight + 4; }
        var b = [o.x - el._w / 2, o.y - el._h / 2, o.x + el._w / 2, o.y + el._h / 2];
        show = !boxes.some(function (c) { return b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]; });
        if (show) boxes.push(b);
      }
      el.style.opacity = show ? 1 : 0;
      el.style.left = o.x + 'px'; el.style.top = o.y + 'px';
    });
  }
  /* ---------- real Revit geometry ---------- */
  // Each bucket is one material colour: Int16 positions (quantised, see showcase_build.mjs)
  // and Uint16/Uint32 triangle indices. Opaque buckets get a navy back-face pass, so walls
  // cut by the section plane read as solid navy poché instead of hollow shells.
  /* Outline edges: only real corners, i.e. edges shared by exactly two faces that meet at more
     than `deg` degrees. THREE.EdgesGeometry also draws every edge with a single face, which in
     Revit meshes includes the diagonals of faces split around openings (their triangles do not
     share vertices across the split): those showed as stray diagonal lines on floors and walls
     near doors. Vertices are matched by their (integer) position, so split pieces still join. */
  /* Ceiling outlines (diba, 2026-12-19: "the ceiling all runs together, no line at its edges"). A Revit
     ceiling can come in as its underside only, every face pointing down, so creaseEdges finds no
     corner at all. Here the open edges of the undersides (all ceiling buckets together, same grid) are
     the outline where the ceiling steps to another height (a dropped band, a bulkhead). An open edge with
     more underside at the same height just across it is a split of the triangulation, not an edge. */
  function ceilOutline(geos) {
    var T = [], cell = 250, hash = new Map(), edges = new Map(), out = [], rise = geos.map(function () { return []; }), soft = geos.map(function () { return []; }), softUV = geos.map(function () { return []; }), cove = geos.map(function () { return []; }), coveUV = geos.map(function () { return []; });
    var k = MESH.step / 1000, ox = MESH.origin[0] / 1000, oy = MESH.origin[1] / 1000, oz = MESH.origin[2] / 1000, under = {};
    function roomsUnder(y) { // the rooms of the highest level with rooms below this ceiling (null: none known, keep the line)
      if (under[y] !== undefined) return under[y];
      var h = y * k + oy, best = null;
      D.levels.forEach(function (L) { var rs = allRooms(L); if (rs && rs.length && L.elevation <= h - 0.6 && (!best || L.elevation > best.elevation)) best = L; });
      return (under[y] = best ? allRooms(best).filter(function (r) { return r.poly && r.poly.length > 2; }) : null);
    }
    geos.forEach(function (g, gi) {
      var p = g.attributes.position.array, ix = g.index.array;
      for (var t = 0; t < ix.length; t += 3) {
        var a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
        if (p[a + 1] !== p[b + 1] || p[a + 1] !== p[c + 1]) continue; // flat undersides only
        var tri = { y: p[a + 1], x: [p[a], p[b], p[c]], z: [p[a + 2], p[b + 2], p[c + 2]], gi: gi };
        var nY = (tri.z[1] - tri.z[0]) * (tri.x[2] - tri.x[0]) - (tri.x[1] - tri.x[0]) * (tri.z[2] - tri.z[0]);
        if (nY >= 0) continue; // facing up: a top, not a ceiling seen from the room
        T.push(tri);
        var x0 = Math.floor(Math.min.apply(null, tri.x) / cell), x1 = Math.floor(Math.max.apply(null, tri.x) / cell);
        var z0 = Math.floor(Math.min.apply(null, tri.z) / cell), z1 = Math.floor(Math.max.apply(null, tri.z) / cell);
        for (var i = x0; i <= x1; i++) for (var j = z0; j <= z1; j++) { var hk = i + ',' + j; (hash.get(hk) || hash.set(hk, []).get(hk)).push(tri); }
        for (var e = 0; e < 3; e++) {
          var ax = tri.x[e], az = tri.z[e], bx = tri.x[(e + 1) % 3], bz = tri.z[(e + 1) % 3];
          var k = tri.y + '|' + (ax < bx || (ax === bx && az < bz) ? ax + ',' + az + ',' + bx + ',' + bz : bx + ',' + bz + ',' + ax + ',' + az);
          var r = edges.get(k); if (r) r.n++; else edges.set(k, { n: 1, t: tri, e: e });
        }
      }
    });
    function inside(tri, x, z) {
      var d0 = (tri.x[1] - tri.x[0]) * (z - tri.z[0]) - (tri.z[1] - tri.z[0]) * (x - tri.x[0]);
      var d1 = (tri.x[2] - tri.x[1]) * (z - tri.z[1]) - (tri.z[2] - tri.z[1]) * (x - tri.x[1]);
      var d2 = (tri.x[0] - tri.x[2]) * (z - tri.z[2]) - (tri.z[0] - tri.z[2]) * (x - tri.x[2]);
      return (d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0);
    }
    function covered(x, z, y, other) { // other: a ceiling at another height (the step of a bulkhead)
      var l = hash.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)); if (!l) return false;
      if (other) { // the nearest ceiling above across the step (not the slab over it); else any other height
        var up = null, any = false;
        for (var i = 0; i < l.length; i++) if (Math.abs(l[i].y - y) > 5 && inside(l[i], x, z)) { any = l[i].y; if (l[i].y > y && (up === null || l[i].y < up)) up = l[i].y; }
        return up !== null ? up : any;
      }
      for (var i = 0; i < l.length; i++) if (Math.abs(l[i].y - y) <= 5 && inside(l[i], x, z)) return true;
      return false;
    }
    edges.forEach(function (r) {
      if (r.n !== 1) return;
      var t = r.t, e = r.e, ax = t.x[e], az = t.z[e], bx = t.x[(e + 1) % 3], bz = t.z[(e + 1) % 3], cx = t.x[(e + 2) % 3], cz = t.z[(e + 2) % 3];
      var dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 20) return;
      var nx = -dz / L, nz = dx / L; if (nx * (cx - ax) + nz * (cz - az) > 0) { nx = -nx; nz = -nz; } // away from the face
      // sampled at a quarter, the middle and three quarters: a split edge is covered along its length
      var open = [0.25, 0.5, 0.75].some(function (f) { return !covered(ax + dx * f + nx * 30, az + dz * f + nz * 30, t.y); });
      // only a step to another ceiling height is drawn: where the ceiling runs into a wall its edge lies
      // inside the wall, and the line showed through it as a dotted line below the corner (diba, 2026-12-19)
      var yUp = null, step = open && [0.25, 0.5, 0.75].some(function (f) { var y2 = covered(ax + dx * f + nx * 30, az + dz * f + nz * 30, t.y, true); if (y2 !== false) yUp = y2; return y2 !== false; });
      // a strip dropped along a wall, with the room's ceiling running over it into the wall: across its
      // wall side is the higher ceiling but no room; that edge is inside the wall, not a step one sees
      if (step) { var R = roomsUnder(t.y); if (R && !R.some(function (r) { return inPoly((ax + dx * 0.5 + nx * 30) * k + ox, -((az + dz * 0.5 + nz * 30) * k + oz), r.poly); })) step = false; }
      if (step) out.push(ax, t.y, az, bx, t.y, bz);
      /* the face of the step itself: Revit gave only the two undersides, so from across the room the band
         and the ceiling above it ran together with a hairline between (diba, 2026-12-19: "the edges show
         faint"). A riser from the lower edge up to the higher ceiling, both ways round (winding is not
         known under the group's mirror), in the band's own finish, takes the light as a real bulkhead does. */
      if (step && yUp > t.y) rise[t.gi].push(ax, t.y, az, bx, t.y, bz, bx, yUp, bz, ax, t.y, az, bx, yUp, bz, ax, yUp, az,
        ax, t.y, az, bx, yUp, bz, bx, t.y, bz, ax, t.y, az, ax, yUp, az, bx, yUp, bz);
      // and the shade a real recess has in its corner: a soft band on the higher ceiling, 15 cm into it
      if (step && yUp > t.y) { var W2 = 150, ys = yUp - 1, px = nx * W2, pz = nz * W2;
        soft[t.gi].push(ax, ys, az, bx, ys, bz, bx + px, ys, bz + pz, ax, ys, az, bx + px, ys, bz + pz, ax + px, ys, az + pz);
        softUV[t.gi].push(0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1); }
      /* the hidden LED (chosen at export): it sits on top of the lower band, behind its edge, and washes the
         higher ceiling from the step outwards, bright at the edge and gone 45 cm in (the AI renders the
         owner liked, 2026-12-20); u runs along the edge so the light fades at both ends of a run */
      if (COVE_LED && step && yUp > t.y) { var W3 = 450, yc = yUp - 1.5, qx = nx * W3, qz = nz * W3, u1 = L / 1000;
        cove[t.gi].push(ax, yc, az, bx, yc, bz, bx + qx, yc, bz + qz, ax, yc, az, bx + qx, yc, bz + qz, ax + qx, yc, az + qz);
        coveUV[t.gi].push(0, 0, u1, 0, u1, 1, 0, 0, u1, 1, 0, 1); }
    });
    if (!out.length) return null;
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    g.userData.soft = soft.map(function (r, i) { if (!r.length) return null; var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(r, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(softUV[i], 2)); return sg; });
    g.userData.cove = cove.map(function (r, i) { if (!r.length) return null; var cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(r, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(coveUV[i], 2)); return cg; });
    g.userData.rise = rise.map(function (r) { if (!r.length) return null; var rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(r, 3)); rg.computeVertexNormals(); return rg; });
    return g;
  }
  function creaseEdges(g, deg, tJoins) {
    var p = g.attributes.position.array, idx = g.index ? g.index.array : null, n = idx ? idx.length : p.length / 3;
    var ids = new Map(), vid = new Int32Array(p.length / 3), next = 0;
    for (var v = 0; v < p.length / 3; v++) {
      var key = p[v * 3] + ',' + p[v * 3 + 1] + ',' + p[v * 3 + 2], id = ids.get(key);
      if (id === undefined) { id = next++; ids.set(key, id); }
      vid[v] = id;
    }
    var fn = new Float32Array(n), edges = new Map(), cos = Math.cos(deg * Math.PI / 180), out = [];
    for (var t = 0; t < n; t += 3) {
      var a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
      var ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
      var wx = p[c * 3] - p[a * 3], wy = p[c * 3 + 1] - p[a * 3 + 1], wz = p[c * 3 + 2] - p[a * 3 + 2];
      var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
      fn[t] = nx / l; fn[t + 1] = ny / l; fn[t + 2] = nz / l;
      [[a, b], [b, c], [c, a]].forEach(function (e) {
        var i = vid[e[0]], j = vid[e[1]];
        if (i === j) return;
        var k = i < j ? i * 4194304 + j : j * 4194304 + i, rec = edges.get(k);
        if (!rec) edges.set(k, rec = { a: e[0], b: e[1], f: [] });
        rec.f.push(t);
      });
    }
    edges.forEach(function (e) {
      if (e.f.length < 2 || e.f.length > 4) return;
      // two to four faces (pieces of different Revit elements meeting at a corner); faces back to back
      // are the hidden join of two elements, not a corner
      // Each such pair cancels; the faces left decide (GPT review 2026-12-05: one hidden pair used to
      // drop the whole edge, losing the step where one element stands proud of the next). One face
      // left beside a cancelled pair: part of the larger join face shows, so it is a corner if the
      // two turn. Nothing left: a flush butt join, no line.
      var dot = function (f0, f1) { return fn[f0] * fn[f1] + fn[f0 + 1] * fn[f1 + 1] + fn[f0 + 2] * fn[f1 + 2]; };
      var left = e.f.slice(), gone = [];
      for (var x = 0; x < left.length; x++) for (var y = x + 1; y < left.length; y++) {
        if (dot(left[x], left[y]) < -0.9) { gone.push(left[x]); left.splice(y, 1); left.splice(x, 1); x = -1; break; }
      }
      var lo = 1;
      if (left.length >= 2) { for (x = 0; x < left.length; x++) for (y = x + 1; y < left.length; y++) lo = Math.min(lo, dot(left[x], left[y])); }
      else if (left.length === 1 && gone.length) lo = Math.abs(dot(left[0], gone[0]));
      if (lo > cos) return;
      out.push(p[e.a * 3], p[e.a * 3 + 1], p[e.a * 3 + 2], p[e.b * 3], p[e.b * 3 + 1], p[e.b * 3 + 2]);
    });
    /* T-joins (tJoins, the facade set): where a long face meets a row of short ones (a wall's top and
       the parapet pieces on it) their edges share a line but no end points, so neither counts as
       shared. Edges with one face are grouped by the line they lie on (direction and offset, to
       1 cm), and wherever two of them overlap with faces turning more than `deg` the overlap is
       drawn. Coplanar pieces (a face split round an opening) never turn, so no stray diagonals. */
    if (tJoins) {
      var lines = new Map();
      edges.forEach(function (e) {
        if (e.f.length !== 1) return;
        var ax = p[e.a * 3], ay = p[e.a * 3 + 1], az = p[e.a * 3 + 2], bx = p[e.b * 3], by = p[e.b * 3 + 1], bz = p[e.b * 3 + 2];
        var dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz); if (L < 2) return;
        dx /= L; dy /= L; dz /= L;
        if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && (dy < -1e-6 || (Math.abs(dy) <= 1e-6 && dz < 0)))) { dx = -dx; dy = -dy; dz = -dz; }
        var sa = ax * dx + ay * dy + az * dz, sb = bx * dx + by * dy + bz * dz;
        var ox = ax - sa * dx, oy = ay - sa * dy, oz = az - sa * dz;
        var key = Math.round(dx * 500) + ',' + Math.round(dy * 500) + ',' + Math.round(dz * 500) + '|' + Math.round(ox / 2) + ',' + Math.round(oy / 2) + ',' + Math.round(oz / 2);
        var l = lines.get(key); if (!l) lines.set(key, l = { d: [dx, dy, dz], o: [ox, oy, oz], s: [] });
        l.s.push({ s0: Math.min(sa, sb), s1: Math.max(sa, sb), f: e.f[0] });
      });
      lines.forEach(function (l) {
        if (l.s.length < 2) return;
        l.s.sort(function (u, v) { return u.s0 - v.s0; });
        for (var i = 0; i < l.s.length; i++) {
          var u = l.s[i];
          for (var j = i + 1; j < l.s.length && l.s[j].s0 < u.s1 - 2; j++) {
            var v = l.s[j], d = fn[u.f] * fn[v.f] + fn[u.f + 1] * fn[v.f + 1] + fn[u.f + 2] * fn[v.f + 2];
            if (d > cos || d < -0.9) continue;
            var s0 = Math.max(u.s0, v.s0), s1 = Math.min(u.s1, v.s1); if (s1 - s0 < 2) continue;
            out.push(l.o[0] + l.d[0] * s0, l.o[1] + l.d[1] * s0, l.o[2] + l.d[2] * s0, l.o[0] + l.d[0] * s1, l.o[1] + l.d[1] * s1, l.o[2] + l.d[2] * s1);
          }
        }
      });
    }
    if (!out.length) return null;
    var eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    return eg;
  }
  var veneerMat = null, venMeshes = [], wetMeshes = [], wetOrig = [];
  /* Model download with a progress bar; a "dsg1" model (tools/revit/showcase_publish.mjs,
     packModel) arrives ~70% smaller and is unpacked here: gunzip, put the low and high bytes of
     each 16-bit word back together, then add the per-bucket differences back up. */
  function fetchModel(url, progress) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      var total = +r.headers.get('content-length') || 0;
      if (!r.body || !r.body.getReader) return r.arrayBuffer();
      var reader = r.body.getReader(), parts = [], got = 0;
      return (function pump() {
        return reader.read().then(function (c) {
          if (c.done) {
            var all = new Uint8Array(got), at = 0;
            parts.forEach(function (p) { all.set(p, at); at += p.length; });
            return all.buffer;
          }
          parts.push(c.value); got += c.value.length;
          progress(total ? Math.min(0.99, got / total) : 0, got);
          return pump();
        });
      })();
    }).then(function (buf) {
      perfMark('model-downloaded');
      return MESH.enc === 'dsg1' ? unpackModel(buf) : buf;
    });
  }
  function gunzip(buf) {
    if (window.DecompressionStream) return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return new Promise(function (ok, no) { // older browsers: a small inflater from the CDN, only then
      var sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js';
      sc.onload = function () { ok(window.fflate.gunzipSync(new Uint8Array(buf)).buffer); }; sc.onerror = no; document.head.appendChild(sc);
    });
  }
  function unpackModel(buf) {
    return gunzip(buf).then(function (zb) {
      var sh = new Uint8Array(zb), len = sh.length, n = len >> 1, out = new Uint8Array(len);
      for (var i = 0; i < n; i++) { out[2 * i] = sh[i]; out[2 * i + 1] = sh[n + i]; }
      if (len & 1) out[len - 1] = sh[len - 1];
      MESH.buckets.forEach(function (b) {
        var p = new Int16Array(out.buffer, b.pos, b.verts * 3);
        for (var a = 0; a < 3; a++) { var prev = 0; for (var v = a; v < p.length; v += 3) { prev = (prev + p[v]) << 16 >> 16; p[v] = prev; } }
        var q = b.wide ? new Int32Array(out.buffer, b.idx, b.count) : new Uint16Array(out.buffer, b.idx, b.count), pv = 0, k;
        if (b.wide) for (k = 0; k < q.length; k++) { pv = (pv + q[k]) | 0; q[k] = pv; }
        else for (k = 0; k < q.length; k++) { pv = (pv + q[k]) & 0xFFFF; q[k] = pv; }
      });
      return out.buffer;
    });
  }
  var loadSeconds = 0, firstInteractiveMarked = false;
  function loadMesh() {
    perfMark('model-download-start');
    var note = $('loading'); note.hidden = false; note.textContent = T('loading');
    var MB = S.lang === 'ar' ? ' م.ب' : ' MB';
    (function tryFetch(url, progress, left) { // two retries with increasing delay
      return fetchModel(url, progress).catch(function (e) {
        if (left <= 0) throw e;
        return new Promise(function (resolve) { setTimeout(resolve, 750 * Math.pow(2, 2 - left)); })
          .then(function () { return tryFetch(url, progress, left - 1); });
      });
    })(MESH.file, function (p, got) {
      note.textContent = T('loading') + ' ' + (p ? Math.round(p * 100) + '%' : (got / 1048576).toFixed(1) + MB);
      note.style.backgroundImage = p ? 'linear-gradient(90deg,rgba(201,162,93,.55) ' + (p * 100) + '%,transparent ' + (p * 100) + '%)' : '';
    }).then(function (buf) {
      perfMark('model-unpacked');
      if (MESH.gi && COVE_LED) giSetup(buf); // the baked bounce light (showcase_gi.mjs)
      modelBuf = buf; // the Revit materials' images live in it too (revitImageMaterial)
      var root = new THREE.Group(), s = MESH.step / 1000, o = MESH.origin;
      root.scale.set(s, s, s); root.position.set(o[0] / 1000 - CX, o[1] / 1000, o[2] / 1000 + CY);
      // Navy poché for cut walls. It must never win against a real surface at the same depth:
      // Revit models stack elements within a millimetre (a 10 cm "wet" floor 1 mm above the slab),
      // and their undersides showed through as navy triangles. Pushed back in depth, and only
      // drawn while a section cut is active (none in walk mode).
      var cap = new THREE.MeshBasicMaterial({ color: 0xb3a99b, side: THREE.BackSide, clippingPlanes: [cutPlane],
        polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8 });
      capMat = cap;
      var revitChairIds = new Set((D.furniture || []).filter(keepsRevitChair).map(function (f) { return f.id; }));
      var revitDeskIds = new Set((D.furniture || []).filter(keepsRevitDesk).map(function (f) { return f.id; }));
      // walls, floors and doors first: a kitchen Revit only labels gets its outline from them
      // (labelKitchens) before the furniture is split into kitchen and the rest
      var bOrder = MESH.buckets.filter(function (b) { return b.grp !== 'furn'; }), nArch = bOrder.length;
      bOrder = bOrder.concat(MESH.buckets.filter(function (b) { return b.grp === 'furn'; }));
      function rawGeo(b) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(buf, b.pos, b.verts * 3), 3));
        g.setIndex(new THREE.BufferAttribute(b.wide ? new Uint32Array(buf, b.idx, b.count) : new Uint16Array(buf, b.idx, b.count), 1));
        return g;
      }
      var preGeo = new Map(); // arches on their true circles (refineArcs), all buckets at once so they still meet
      /* a light's small dark centre piece under its diffuser (a 9 cm sensor in a 40 cm ceiling light, diba FF)
         reads as a gold blob in the lit disc (user, 2026-12-20): skipped, the diffuser stays */
      var lightBlob = new Set(), eqBox = {};
      MESH.buckets.forEach(function (b) {
        if (b.grp !== 'furn' || b.sourceCategory !== 'equipment') return;
        var p = new Int16Array(buf, b.pos, b.verts * 3), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (var v = 0; v < p.length; v += 3) for (var ax = 0; ax < 3; ax++) { if (p[v + ax] < mn[ax]) mn[ax] = p[v + ax]; if (p[v + ax] > mx[ax]) mx[ax] = p[v + ax]; }
        (eqBox[b.elem] || (eqBox[b.elem] = [])).push({ b: b, mn: mn, mx: mx, w: Math.max(mx[0] - mn[0], mx[2] - mn[2]) * MESH.step / 1000 });
      });
      Object.keys(eqBox).forEach(function (id) {
        var L = eqBox[id], difs = L.filter(function (q) { return q.b.opacity < 1 && q.mx[1] - q.mn[1] <= 0.02 * 1000 / MESH.step; });
        L.forEach(function (q) {
          if (q.b.opacity < 1 || q.w > 0.12) return;
          if (difs.some(function (d) { return d.w >= 3 * q.w && q.mx[1] <= d.mn[1] + 10 / MESH.step &&
            q.mn[0] >= d.mn[0] && q.mx[0] <= d.mx[0] && q.mn[2] >= d.mn[2] && q.mx[2] <= d.mx[2]; })) lightBlob.add(q.b);
        });
      });
      if (ARC_REFINE) timed('refineArcs', function () {
        var al = bOrder.filter(function (b) { return ARC_GRP[b.grp]; }), ag = refineArcs(al.map(rawGeo));
        al.forEach(function (b, i) { preGeo.set(b, ag[i]); });
      });
      bOrder.forEach(function (b, bi) {
        if (bi === nArch) labelKitchens(root);
        if (lightBlob.has(b)) return;
        var g = preGeo.get(b) || rawGeo(b);
        var grp = meshGroups[b.grp] || (meshGroups[b.grp] = new THREE.Group());
        if (!grp.parent) root.add(grp);
        var parent = b.grp === 'leaf' ? pivotFor(grp, b.door, b.hinge) : grp;
        var keepDesk = b.grp === 'furn' && revitDeskIds.has(b.elem);
        var keepChair = b.grp === 'furn' && !keepDesk && revitChairIds.has(b.elem);
        if (b.grp === 'furn' && b.elem != null) {
          if (!keepChair && !keepDesk && !b.fixture) collectTris(b.elem, g, root);
          parent = elemGroup(b.elem, grp);
        }
        var water = outdoorKind(b, lookOf(b)) === 'water'; // drawn as water, not as window glass
        var glass = b.opacity < 1 && !water;
        if (glass && b.sourceCategory === 'equipment') { // a big glass globe round a pendant (1.2 m, diba FF) reads as a bubble, not a lamp (user, 2026-12-20): the lamp stays, its shell goes; flat lenses and diffusers stay
          g.computeBoundingBox(); var gs = g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(MESH.step / 1000);
          if (Math.min(gs.x, gs.y, gs.z) > 0.4) return;
        }
        if (b.grp === 'floor') addUV(g); // floor finishes are textures laid in plan
        if (!glass && SMOOTH_WALLS[b.grp]) g = smoothIndexed(g, g.userData.arcs ? COS_ARC : COS_WALL); // an arch split onto its circle turns 4 degrees a step: a tighter crease keeps a wall from blending into a hood beside it (streaks, 116) // curved walls read round, corners stay sharp
        if ((keepChair || keepDesk) && !glass) {
          // Keep every exported face. The crease pass changes shading only.
          var chairGeo = creased(g.attributes.position.array, g.index.array);
          var chairMat = keepChair ? revitChairMaterial(b) : deskMaterial(b);
          var chairMesh = new THREE.Mesh(chairGeo, chairMat);
          chairMesh.castShadow = chairMesh.receiveShadow = true;
          chairMesh.userData.bk = b;
          chairMesh.userData.keepRevit = true;
          parent.add(chairMesh, new THREE.Mesh(chairGeo, cap));
          if (/[?&]debug(&|$)/.test(location.search)) {
            (keepChair ? revitChairSources : revitDeskSources).push({
              mesh: chairMesh, bucket: b, position: g.attributes.position, indices: g.index.array
            });
          }
          return;
        }
        var imgLook = !glass && !water && revitImageLook(b);
        if (imgLook) { // a Revit material with its own image wins over our proposed finish (user, 2026-12-20)
          var im = new THREE.Mesh(g, revitImageMaterial(imgLook, b, !g.attributes.normal));
          im.castShadow = im.receiveShadow = true; im.userData.bk = b; im.userData.revitImage = true;
          parent.add(im, new THREE.Mesh(g, cap));
          if (ARCH.indexOf(b.grp) >= 0) edgeQueue.push({ g: g, grp: parent, k: b.grp });
          return;
        }
        // Glass: one reflective tinted material (Revit glass colours are often saturated cyan).
        var smooth = false;
        if (b.grp === 'furn' && !glass) { // rugs split off; the rest smooth-shaded
          var woodFinish = isVisibleWood(lookOf(b));
          var fp = furnParts(g, proposal(b).kind === 'wood', b.fixture || (!MESH.fixtureCategories && !woodFinish));
          if (fp.kit) {
            var look = lookOf(b), name = look && look.name || '', role = kitchenSourceRole(b, look);
            // Keep the proposed oak on source cabinets that remain visible.
            var kitMat = role === 'cabinet' && isVisibleWood(look) ? woodMaterial(true) : new THREE.MeshStandardMaterial({
              color: b.color, roughness: 0.55, clippingPlanes: [cutPlane], clipShadows: true
            });
            var km = new THREE.Mesh(fp.kit, kitMat), kc = new THREE.Mesh(fp.kit, cap);
            km.castShadow = km.receiveShadow = true; parent.add(km, kc);
            km.userData.kitchenSource = true;
            if (b.elem != null) kitchenElements[b.elem] = true;
            // Legacy exports group triangles by material. Only recognized cabinet surfaces are
            // eligible for replacement; original counters and all appliance faces stay in place.
            var part = { mesh: km, cap: kc, role: role, bucket: b, materialName: name, replaced: false };
            kitchenParts.push(part);
            if (/[?&]debug(&|$)/.test(location.search)) {
              kitchenSources.push({ part: part, source: g.attributes.position, indices: fp.kitIndices, parent: parent });
            }
          }
          if (fp.ven) { // Honey oak veneer on white lacquer casework.
            var vm = new THREE.Mesh(fp.ven, veneerMat || (veneerMat = woodMaterial(false)));
            vm.castShadow = vm.receiveShadow = true; parent.add(vm); venMeshes.push(vm); vm.userData.lacq = lookMaterial(b, true); parent.add(new THREE.Mesh(fp.ven, cap));
          }
          if (fp.rug) {
            var rm = new THREE.Mesh(fp.rug, makeMaterial(finish('rug', new THREE.Color(b.color), {}), false));
            rm.receiveShadow = true; rm.userData.rug = true; parent.add(rm);
          }
          if (fp.wet) {
            var wc = new THREE.Color(b.color), whsl = {}; wc.getHSL(whsl);
            var pk = proposal(b).kind, wp = pk === 'metal' ? { kind: 'chrome', color: new THREE.Color('#B8955A'), rough: 0.3, metal: 1, tex: null, scale: 1 } // brushed brass taps and frames
              : pk === 'black' ? proposal(b) : { kind: 'china', color: new THREE.Color('#F7F6F3'), rough: 0.1, metal: 0, tex: null, scale: 1 };
            var wm = new THREE.Mesh(fp.wet, makeMaterial(wp, true));
            if (b.fixture || !MESH.fixtureCategories) wetMeshes.push({ m: wm, kind: wp.kind, fixture: b.fixture ? b.elem : null });
            wm.castShadow = wm.receiveShadow = true; wm.userData.bk = b; parent.add(wm); parent.add(new THREE.Mesh(fp.wet, cap));
          }
          if (!fp.main) return;
          g = fp.main; smooth = true;
        }
        var m = new THREE.Mesh(g, glass ? glassMat : liftDoorBucket(b, g) ? liftSteelMat(b) : lookMaterial(b, smooth));
        if (g.attributes.normal && m.material.flatShading) { m.material.flatShading = false; m.material.needsUpdate = true; }
        m.castShadow = !glass; m.receiveShadow = !glass; m.userData.bk = b; parent.add(m);
        var lk = lookOf(b); // ceramic outside wet rooms (wash-area basins): sanitary ware too
        if (b.grp === 'furn' && !glass && (b.fixture || (!MESH.fixtureCategories && lk &&
            (/ceramic/i.test(lk.cls || '') || /porcel|ceramic|china|sanit/i.test(lk.name || ''))))) {
          wetMeshes.push({ m: m, kind: 'china', fixture: b.fixture ? b.elem : null });
        }
        if (!glass) parent.add(new THREE.Mesh(g, cap));
        var finishKind = water ? null : FINISH_KIND[b.grp];
        if (b.grp === 'arch' && lk && /brick|masonry|plaster|stucco/i.test(lk.name || '') && isPaleWallFinish(lk, b.color)) finishKind = 'wallReturn';
        if (!glass && finishKind) finishMeshes.push({ m: m, kind: finishKind, color: b.color });
        if (!glass && !water && ARCH.indexOf(b.grp) >= 0) edgeQueue.push({ g: g, grp: parent, k: b.grp });
      });
      scene.add(root); buildOutsideGround(); buildExteriorGates(); if (plotBounds) aimSun(); applyLevel(); note.hidden = true;
      timed('setupInterior', function () { setupInterior(root); });
      perfMark('geometry-built');
      buildRealFurniture();
      perfMark('furniture-built');
      timed('maskWashAreas', maskWashAreas);
      timed('dressStairs', dressStairs);
      timed('dressDoors', dressDoors);
      perfMark('scene-ready');
      meshReady = true; mapLevel = -1; loadSeconds = +(performance.now() / 1000).toFixed(1); renderUI(); timed('applyFinish', applyFinish); dirtyShadow(); loadFurniturePilot();
      if (firstSpin && !S.walk && /[?&]present=0(&|$)/.test(location.search)) { S.auto = true; syncDock(); } // a slow turn on first open
      showIntro();
      if (FRESH) setTimeout(function () { try { timed('buildGarden', buildGarden); } catch (e) { console.warn('showcase garden:', e); } }, 400); // after the first frame
      [meshGroups.leaf, doorDetail].forEach(function (g) { if (g) g.traverse(function (o) { if (o.isMesh) o.castShadow = false; }); }); // doors swing: no shadows to redraw
      /* (the owner, 2026-12-18: "why does the door look a different colour from its frame from afar") a leaf
         arrives as positions only: flat shading finds its faces, but the shadow lookup offsets along the vertex
         normal, and with none it read no shadow at all, so every leaf face turned to the sun showed full
         sunlight indoors, pale yellow beside its shaded brown casing. Leaves and casings get their normals. */
      [meshGroups.leaf, meshGroups.door].forEach(function (g) { if (g) g.traverse(function (o) {
        if (!o.isMesh || o.geometry.attributes.normal) return;
        var ng = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry; ng.computeVertexNormals();
        if (ng !== o.geometry) { o.geometry.dispose(); o.geometry = ng; }
      }); });
      /* The same for every other surface that takes the sun's shadow (the owner, 2026-12-18, "try it"): floors,
         ceilings, paving and the Revit furniture had positions only too, so sunlight reached them through roofs
         and walls. Their shading stays flat (the normals only steer the shadow lookup), so the indexed normals do;
         ?normFix=0 shows the old light. */
      if (NORM_FIX) { var normFixed = 0; ['floor', 'ceil', 'pave', 'furn', 'arch', 'wall', 'ext'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) {
        if (!o.isMesh || !o.receiveShadow || o.geometry.attributes.normal || !o.geometry.attributes.position) return;
        o.geometry.computeVertexNormals(); normFixed++;
      }); }); if (window.__walk) window.__walk.normFixed = normFixed; }
      // Outline edges (like Revit's "shaded with edges"), built after the first frame is on screen.
      // The facade's own corners read clearly (user, 2026-12-05: "I want to see the edge lines of the
      // facade"): exterior walls and the architectural pieces (cornices, arches, ledges) get a darker,
      // firmer line; floors, ceilings and paving keep the faint one.
      var edgeMat = new THREE.LineBasicMaterial({ color: 0x625a50, transparent: true, opacity: 0.28, clippingPlanes: [cutPlane] });
      // (their colours are sRGB: as linear they came out pale; and drawn exactly on the faces they lost
      // half their pixels to the wall's own depth, so they are pulled 0.3% of the distance to the eye)
      var edgeMatExt = new THREE.LineBasicMaterial({ color: new THREE.Color(0x3f382f).convertSRGBToLinear(), transparent: true, opacity: 0.7, clippingPlanes: [cutPlane] });
      var edgeMatArch = new THREE.LineBasicMaterial({ color: new THREE.Color(0x4a4238).convertSRGBToLinear(), transparent: true, opacity: 0.6, clippingPlanes: [cutPlane] });
      // ceilings: from across a room a dropped band or a bulkhead melted into the slab with the faint
      // line (diba, 2026-12-19: "the ceiling all runs together"); their own firmer, warm grey line
      var edgeMatCeil = new THREE.LineBasicMaterial({ color: new THREE.Color(0x5e564d).convertSRGBToLinear(), transparent: true, opacity: 0.8, clippingPlanes: [cutPlane] });
      // drawn before the glass: a room's lines seen from outside stay behind the pane's reflection
      function edgeLines(g, m) { var l = new THREE.LineSegments(g, m); l.renderOrder = -2; return l; }
      edgeMatFacade = edgeMatExt; edgeMats = { arch: edgeMatArch, ceil: edgeMatCeil, faint: edgeMat }; edgeFade(S.walk ? outAmt : 0.6);
      [edgeMat, edgeMatExt, edgeMatArch, edgeMatCeil].forEach(function (m) {
        m.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition.xyz *= 1.0 - min(0.003, 0.04 / max(length(mvPosition.xyz), 0.001)); gl_Position = projectionMatrix * mvPosition;'); };
      });
      setTimeout(function () {
        /* Walls, exterior walls and architectural pieces are one set: a corner where a wall meets an
           arch reveal or a cornice is two meshes (one per material), and seen one mesh at a time it
           had a face on one side only and drew nothing. All buckets share the model's 5 mm grid. */
        var joint = edgeQueue.filter(function (e) { return (e.k === 'ext' || e.k === 'arch' || e.k === 'wall') && e.g.index && (e.g.attributes.position.array instanceof Int16Array || e.g.attributes.position.array instanceof Float32Array); }); // Float32: buckets with arches on their circles (refineArcs)
        if (joint.length) {
          var nP = 0, nI = 0; joint.forEach(function (e) { nP += e.g.attributes.position.array.length; nI += e.g.index.count; });
          var JP = new Float32Array(nP), JI = new Uint32Array(nI), oP = 0, oI = 0;
          joint.forEach(function (e) {
            var pa = e.g.attributes.position.array, ia = e.g.index.array, base = oP / 3;
            JP.set(pa, oP); for (var q = 0; q < ia.length; q++) JI[oI + q] = ia[q] + base;
            oP += pa.length; oI += ia.length;
          });
          var jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.BufferAttribute(JP, 3)); jg.setIndex(new THREE.BufferAttribute(JI, 1));
          var jeg = creaseEdges(jg, 30, true); jg.dispose();
          var host = (joint.filter(function (e) { return e.k === 'arch'; })[0] || joint[0]).grp;
          if (jeg) host.add(edgeLines(jeg, edgeMatExt));
        }
        var ceilQ = edgeQueue.filter(function (e) { return e.k === 'ceil' && e.g.index; });
        if (ceilQ.length) {
          var ceg = ceilOutline(ceilQ.map(function (e) { return e.g; }));
          if (ceg) {
            ceilLines = edgeLines(ceg, edgeMatCeil); ceilQ[0].grp.add(ceilLines); pruneSpotLines();
            var srcOf = function (i) { var m = null; ceilQ[i].grp.children.forEach(function (c) { if (c.isMesh && c.geometry === ceilQ[i].g) m = c; }); return m; };
            if (ceg.userData.soft.some(Boolean)) {
              var gc = document.createElement('canvas'); gc.width = 4; gc.height = 64; var gx = gc.getContext('2d'), gr = gx.createLinearGradient(0, 0, 0, 64);
              gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#777'); gr.addColorStop(1, '#000'); gx.fillStyle = gr; gx.fillRect(0, 0, 4, 64);
              var gt = new THREE.CanvasTexture(gc); gt.flipY = false;
              var sm = new THREE.MeshBasicMaterial({ color: 0x2a2520, alphaMap: gt, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: [cutPlane] });
              ceg.userData.soft.forEach(function (sg, i) {
                var src = sg && srcOf(i); if (!src) { if (sg) sg.dispose(); return; }
                var smh = new THREE.Mesh(sg, sm); smh.userData.ceilSrc = src; smh.visible = src.visible; ceilAdds.push(smh); ceilQ[i].grp.add(smh);
              });
            }
            if (ceg.userData.cove.some(Boolean)) {
              /* the cove glow: warm 3000K, added on top of the ceiling (never darkens it), so the recess shade
                 above is left out where the LED runs; a bright line at the edge, then a soft fall */
              var cc = document.createElement('canvas'); cc.width = 4; cc.height = 128; var cx2 = cc.getContext('2d'), cgr = cx2.createLinearGradient(0, 0, 0, 128);
              cgr.addColorStop(0, '#fff'); cgr.addColorStop(0.04, '#e8e8e8'); cgr.addColorStop(0.18, '#8a8a8a'); cgr.addColorStop(0.5, '#2c2c2c'); cgr.addColorStop(1, '#000');
              cx2.fillStyle = cgr; cx2.fillRect(0, 0, 4, 128);
              var ct = new THREE.CanvasTexture(cc); ct.flipY = false;
              coveLedMat = new THREE.MeshBasicMaterial({ color: 0xffbf80, alphaMap: ct, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, clippingPlanes: [cutPlane], toneMapped: false });
              ceg.userData.cove.forEach(function (cg, i) {
                var src = cg && srcOf(i); if (!src) { if (cg) cg.dispose(); return; }
                var cm = new THREE.Mesh(cg, coveLedMat); cm.userData.ceilSrc = src; cm.userData.coveLed = true; cm.renderOrder = 2; cm.visible = src.visible && S.ceil === 'revit'; ceilAdds.push(cm); ceilQ[i].grp.add(cm);
              });
              ceilAdds.forEach(function (m) { if (m.material === sm) { m.userData.shade = true; if (S.ceil === 'revit') m.visible = false; } });
              coveLedMat.opacity = S.night ? 1 : 0.6;
            }
            ceg.userData.rise.forEach(function (rg, i) {
              if (!rg) return;
              var src = srcOf(i);
              if (!src) { rg.dispose(); return; }
              var rm = new THREE.Mesh(rg, src.material); rm.receiveShadow = true; rm.userData.rise = true; rm.userData.ceilSrc = src; rm.visible = src.visible; ceilAdds.push(rm); ceilQ[i].grp.add(rm);
            });
          }
        }
        edgeQueue.forEach(function (e) { if (joint.indexOf(e) >= 0) return; var eg = creaseEdges(e.g, 30); if (eg) e.grp.add(edgeLines(eg, e.k === 'ext' ? edgeMatExt : e.k === 'arch' ? edgeMatArch : e.k === 'ceil' ? edgeMatCeil : edgeMat)); });
        edgeQueue = [];
      }, 50);
    }, 2).catch(function (err) { // never swallow the cause
      console.error('showcase model:', err); note.hidden = false; note.style.backgroundImage = ''; note.textContent = (S.lang === 'ar' ? 'تعذّر تحميل المجسّم' : 'The model could not load') + ' ';
      var b = document.createElement('button'); b.className = 'chip'; b.textContent = T('reload'); b.onclick = function () { location.reload(); }; note.appendChild(b);
    });
  }
  /* ---------- doors ----------
     Each leaf turns about its hinge (the centre of the door's plan swing arc in Revit) by the
     arc's angle, in the arc's direction, when the walker comes within 2 m. */
  var meshReady = false, leafPivots = [], leafByKey = {}, NORM_FIX = !/[?&]normFix=0(&|$)/.test(location.search);
  function pivotFor(grp, d, h) {
    var key = d + ':' + h;
    if (leafByKey[key]) return leafByKey[key].inner;
    var hg = MESH.doors[d][h];
    var lx = (hg[0] * 1000 - MESH.origin[0]) / MESH.step, lz = (-hg[1] * 1000 - MESH.origin[2]) / MESH.step;
    var pivot = new THREE.Group(), inner = new THREE.Group();
    pivot.position.set(lx, 0, lz); inner.position.set(-lx, 0, -lz); pivot.add(inner); grp.add(pivot);
    var rec = { pivot: pivot, inner: inner, x: hg[0], y: hg[1], sign: hg[2], ang: hg[3], t: 0, door: d };
    leafByKey[key] = rec; leafPivots.push(rec);
    return inner;
  }
  function swingDoors(dt) {
    if (!leafPivots.length) return;
    var x = W.pos.x + CX, y = -W.pos.z + CY;
    leafPivots.forEach(function (d) {
      var want = S.walk && (d.x - x) * (d.x - x) + (d.y - y) * (d.y - y) < 4 ? 1 : 0;
      if (Math.abs(want - d.t) < 0.001) return;
      d.t += (want - d.t) * Math.min(1, dt * 4);
      d.pivot.rotation.y = d.t * d.sign * d.ang;
    });
  }

  /* ---------- finish schemes ----------
     Proposed finishes for interior walls, ceilings and floors (the facade and outdoor paving
     keep their Revit materials). Floor finishes are generated textures laid in plan, at real
     tile and plank sizes; walls and ceilings are paint colours. */
  var FINISH_KIND = { wall: 'wall', ceil: 'ceil', floor: 'floor' };
  function isPaleWallFinish(look, color) {
    var name = (look && look.name) || '';
    if (look && /brick|masonry|stone|concrete|metal|glass|wood/i.test((look.cls || '') + ' ' + name) &&
        !/^brick,\s*common(?:\(\d+\))?$|plaster|rendered|painted|stucco/i.test(name)) return false;
    var match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color || '');
    if (!match) return false;
    var rgb = match.slice(1).map(function (channel) { return parseInt(channel, 16); });
    return Math.min.apply(null, rgb) >= 180 && Math.max.apply(null, rgb) - Math.min.apply(null, rgb) <= 36;
  }
  var finishMeshes = [], ceilMats = [];
  function lightCeilings() {
    ceilMats.forEach(function (m) {
      // Neutral fill offsets warm bounced light on white gypsum during the day.
      // Leave room for the fixtures and their shadows to read at night.
      m.emissive.set(0xffffff);
      m.emissiveIntensity = m.userData.revitCeiling && S.finish === 'revit' ? 0 : (S.night ? 0.05 : CEIL_LIFT * (giU.tex.value ? GI_LIFT : 1)); // was 0.58: read as a lit panel (material review with Codex and Gemini references, 2026-12-06)
    });
  }
  function addUV(g) {
    var p = g.attributes.position.array, n = p.length / 3, uv = new Float32Array(n * 2), k = MESH.step / 1000;
    for (var i = 0; i < n; i++) { uv[i * 2] = p[i * 3] * k + MESH.origin[0] / 1000; uv[i * 2 + 1] = p[i * 3 + 2] * k + MESH.origin[2] / 1000; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function texture(draw, metres) {
    var c = document.createElement('canvas'); c.width = c.height = 1024;
    draw(c.getContext('2d'), 1024, rng(7));
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / metres, 1 / metres);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (draw === floorMarble) photoUpgrade(t, PHOTO.floorMarble);
    return t;
  }
  // Natural marble veins: a slow random walk drawn twice, a wide soft halo and a fine line, with branches.
  function veins(c, n, r, cnt, rgb, k, width) {
    k = k || 1; width = width || 1;
    for (var i = 0; i < cnt; i++) {
      var x = r() * n, y = r() * n, a = r() * Math.PI * 2, pts = [[x, y]];
      for (var s2 = 0; s2 < 70; s2++) { a += (r() - 0.5) * 0.32; x += Math.cos(a) * 12; y += Math.sin(a) * 12; pts.push([x, y]); }
      var br = []; if (r() < 0.6) { var b0 = pts[(r() * 60) | 0], ba = a + (r() - 0.5) * 2, bx = b0[0], by = b0[1]; br.push([bx, by]); for (s2 = 0; s2 < 25; s2++) { ba += (r() - 0.5) * 0.4; bx += Math.cos(ba) * 10; by += Math.sin(ba) * 10; br.push([bx, by]); } }
      [[7, 0.05 * k, 'blur(5px)'], [1.4, (0.16 + r() * 0.22) * k, 'blur(0.5px)']].forEach(function (st) {
        c.filter = st[2]; c.strokeStyle = 'rgba(' + rgb + ',' + st[1] + ')';
        [pts, br].forEach(function (line, li) {
          if (line.length < 2) return; c.lineWidth = st[0] * width * (li ? 0.5 : 0.6 + r() * 0.8); c.beginPath();
          line.forEach(function (q, j) { c[j ? 'lineTo' : 'moveTo'](q[0], q[1]); }); c.stroke();
        });
      });
    }
    c.filter = 'none';
  }
  function marble(c, n, r) {
    c.fillStyle = '#F3F1EC'; c.fillRect(0, 0, n, n);
    var cl = c.createRadialGradient(n * 0.3, n * 0.4, 0, n * 0.3, n * 0.4, n * 0.8); cl.addColorStop(0, 'rgba(255,255,255,.35)'); cl.addColorStop(1, 'rgba(225,222,215,.25)');
    c.fillStyle = cl; c.fillRect(0, 0, n, n); // soft cloudiness
    veins(c, n, r, 16, '104,104,112', 1.5);
    c.strokeStyle = 'rgba(140,135,130,.8)'; c.lineWidth = 2.5;
    for (var g = 0; g <= n; g += n / 2) { c.beginPath(); c.moveTo(g, 0); c.lineTo(g, n); c.moveTo(0, g); c.lineTo(n, g); c.stroke(); }
  }
  // Four independently cut slabs at the existing texture size and 120 cm module.
  function floorMarble(c, n, r) {
    drawFloorSlabs(c, n, r, '#ECE8E2', 5, '104,100,98', 1.48, 1.6); // keep the fine veins readable under window light
  }
  function drawFloorSlabs(c, n, r, base, count, veinColor, contrast, width) {
    var tile = n / 2;
    for (var row = 0; row < 2; row++) for (var col = 0; col < 2; col++) {
      c.save();
      c.translate(col * tile, row * tile);
      c.beginPath();
      c.rect(0, 0, tile, tile);
      c.clip();
      c.fillStyle = base;
      c.fillRect(0, 0, tile, tile);
      veins(c, tile, r, count, veinColor, contrast, width);
      c.strokeStyle = 'rgba(115,110,105,.34)';
      c.lineWidth = 1.3; // a 2-3 mm joint (was .52 / 1.8)
      c.strokeRect(0, 0, tile, tile);
      c.restore();
    }
  }
  // Light oak planks 20 x 120 cm, staggered: texture covers 2.4 m.
  function oak(c, n, r) {
    var pw = n / 12, pl = n / 2;
    for (var row = 0; row < 12; row++) {
      var off = (row % 3) * pl / 3;
      for (var x = -pl; x < n + pl; x += pl) {
        var h = 30 + r() * 8, l = 62 + r() * 10;
        c.fillStyle = 'hsl(' + h + ',38%,' + l + '%)'; c.fillRect(x + off, row * pw, pl - 2, pw - 2);
        c.strokeStyle = 'rgba(90,60,30,.10)';
        for (var k = 0; k < 6; k++) { var yy = row * pw + r() * pw; c.beginPath(); c.moveTo(x + off, yy); c.bezierCurveTo(x + off + pl * .3, yy + 3, x + off + pl * .7, yy - 3, x + off + pl, yy); c.stroke(); }
      }
    }
  }
  // Light grey porcelain, 120 x 120 cm: texture covers 2.4 m.
  function porcelain(c, n, r) {
    c.fillStyle = '#DAD7D1'; c.fillRect(0, 0, n, n);
    for (var i = 0; i < 9000; i++) { c.fillStyle = 'rgba(' + (r() > .5 ? '255,255,255' : '120,115,110') + ',.05)'; c.fillRect(r() * n, r() * n, 2, 2); }
    c.strokeStyle = 'rgba(150,145,140,.7)'; c.lineWidth = 2;
    for (var g = 0; g <= n; g += n / 2) { c.beginPath(); c.moveTo(g, 0); c.lineTo(g, n); c.moveTo(0, g); c.lineTo(n, g); c.stroke(); }
  }

  /* Wet rooms, wash areas and kitchens on the walls: a plan mask per level (red = wet room or
     the 0.9 m around a basin outside one; green = kitchen; both tiled full height) read by the wall shader 15 cm in
     front of each wall pixel, so a wall face shared by a bathroom and a bedroom is tiled only on
     the bathroom's stretch. Tiles: 60 x 120 slabs per scheme. */
  var zoneU = null, wallTiles = {};
  function zoneUniforms() {
    if (zoneU) return zoneU;
    var N = 512, cv = document.createElement('canvas'); cv.width = N * 4; cv.height = N;
    var c = cv.getContext('2d'), x0 = minX - CX - 1, z0 = -(maxY - CY) - 1, span = Math.max(maxX - minX, maxY - minY) + 2, lv = [1e5, 1e5, 1e5, 1e5];
    c.fillStyle = '#000'; c.fillRect(0, 0, N * 4, N); c.globalCompositeOperation = 'lighter';
    D.levels.slice(0, 4).forEach(function (L, i) {
      lv[i] = L.elevation + (L._slabTop || 0);
      (L.slabs || []).forEach(function (sl) {
        c.fillStyle = '#0000ff'; c.beginPath();
        sl.poly.forEach(function (q, k) { var wx = q[0] - CX, wz = -(q[1] - CY); c[k ? 'lineTo' : 'moveTo']((wx - x0) / span * N + i * N, (wz - z0) / span * N); });
        c.closePath(); c.fill();
      });
      allRooms(L).forEach(function (r) {
        var col = r.type === 'wet' ? '#ff0000' : r.type === 'kitchen' ? '#00ff00' : null; if (!col || !r.poly) return;
        c.fillStyle = col; c.beginPath();
        r.poly.forEach(function (q, k) { var wx = q[0] - CX, wz = -(q[1] - CY); c[k ? 'lineTo' : 'moveTo']((wx - x0) / span * N + i * N, (wz - z0) / span * N); });
        c.closePath(); c.fill();
      });
    });
    var t = new THREE.CanvasTexture(cv); t.flipY = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
    zoneU = { zoneMask: { value: t }, zoneTile: { value: wallTile(S.finish) }, zonePaint: { value: new THREE.Color('#F3F1EC') }, wallLift: { value: WALL_LIFT }, zoneEnabled: { value: S.finish === 'revit' ? 0 : 1 }, extPl: { value: procFor('plaster') }, extPlMean: { value: texMean(procFor('plaster')) }, zoneLv: { value: new THREE.Vector4(lv[0], lv[1], lv[2], lv[3]) }, zoneB: { value: new THREE.Vector4(x0, z0, span, 0) } };
    return zoneU;
  }
  // Basins outside wet rooms (wash areas by the dining room, guest wash niches): the plan within
  // 0.9 m of each basin found by replaceSanitary joins the wet-room mask, so the wall behind it
  // is tiled like a bathroom. Ceramic vases and lamps are not basins and stay out.
  var washSpots = [], sanitaryLog = [], vanityLog = [], sanitarySkip = [];
  function maskWashAreas() {
    if (!washSpots.length) return;
    var Z = zoneUniforms(), cv = Z.zoneMask.value.image, c = cv.getContext('2d'), N = cv.height;
    var x0 = Z.zoneB.value.x, z0 = Z.zoneB.value.y, span = Z.zoneB.value.z;
    c.globalCompositeOperation = 'lighter'; c.fillStyle = '#ff0000';
    washSpots.forEach(function (w) {
      var li = D.levels.indexOf(levelAt(w.y + 0.5)); if (li < 0 || li > 3) return;
      // a 1.8 m wide strip in front of the basin, on its own side of the wall only (the other face
      // of that wall belongs to the next room)
      var px = function (ax, az) { return [(ax - x0) / span * N + li * N, (az - z0) / span * N]; }, X2 = [w.fz, -w.fx]; // = up x F, the same X as where the strip was measured
      var q = [[-w.l, 0.02], [w.r, 0.02], [w.r, w.d], [-w.l, w.d]].map(function (o) { return px(w.x + X2[0] * o[0] + w.fx * o[1], w.z + X2[1] * o[0] + w.fz * o[1]); });
      c.beginPath(); q.forEach(function (p2, k) { c[k ? 'lineTo' : 'moveTo'](p2[0], p2[1]); }); c.closePath(); c.fill();
    });
    Z.zoneMask.value.needsUpdate = true;
  }
  function wallTile(id) {
    var style = id === 'warm' ? 'warm' : id === 'calm' ? 'calm' : 'classic';
    if (!wallTiles[style]) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 1024;
      var c = cv.getContext('2d'), r = rng(style === 'warm' ? 53 : style === 'calm' ? 59 : 47), n = 1024;
      c.fillStyle = style === 'warm' ? '#F1E7D8' : style === 'calm' ? '#D9D7D3' : '#F4F2EE'; c.fillRect(0, 0, n, n);
      var i;
      if (style === 'classic') veins(c, n, r, 18, '110,110,118');
      if (style === 'warm') {
        var shades = ['#F1E7D8', '#EFE5D6', '#F3E9DA', '#F0E6D7'];
        for (var row = 0; row < 2; row++) for (var col = 0; col < 4; col++) {
          c.fillStyle = shades[(col + row * 3) % shades.length];
          c.fillRect(col * n / 4, row * n / 2, n / 4, n / 2);
        }
      }
      for (i = 0; i < 14000; i++) { c.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0,.025' : '255,255,255,.05') + ')'; c.fillRect(r() * n, r() * n, 1.5, 1.5); }
      c.strokeStyle = style === 'warm' ? '#CDC2B4' : 'rgba(160,155,148,.85)';
      c.lineWidth = style === 'warm' ? 3 : 2.5; // visible joints after mip filtering on the 60 x 120 cm grid
      for (var gx = 0; gx <= n; gx += n / 4) { c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, n); c.stroke(); }
      for (var gy = 0; gy <= n; gy += n / 2) { c.beginPath(); c.moveTo(0, gy); c.lineTo(n, gy); c.stroke(); }
      var t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      wallTiles[style] = t;
    }
    return wallTiles[style];
  }

  /* Pale painted facade faces match the adjoining walls. For older exports with reversed walls,
     the mask also detects interior faces: where the point 15-30 cm in front of the face stands over a
     floor slab of that level, the face is indoors and takes the wall paint (and the wet-room or
     kitchen tiles); outward faces keep the facade material. */
  var extDone = false, EXT_PAINT = /[?&]extPaint=1(&|$)/.test(location.search);
  function extInterior() {
    if (extDone || !meshGroups.ext) return; extDone = true;
    var mats = new Map();
    meshGroups.ext.traverse(function (o) {
      if (!o.isMesh || o.material === glassMat || o.material.side === THREE.BackSide || !o.userData.bk) return;
      var bucket = o.userData.bk;
      // the facade keeps its Revit colour, pale or not (the owner, 2026-12-22: "a colour I give a wall in
      // Revit is meant to show"); ?extPaint=1 paints pale facades in the wall colour as before
      mats.set(o.material, EXT_PAINT && isPaleWallFinish(lookOf(bucket), bucket.color));
    });
    mats.forEach(function (paintFacade, mat) {
      var prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
      mat.onBeforeCompile = function (sh, r) {
        if (prev) prev.call(this, sh, r);
        var Z = zoneUniforms(); Object.keys(Z).forEach(function (k) { sh.uniforms[k] = Z[k]; });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vExtPos;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvExtPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', ['#include <common>', 'varying vec3 vExtPos;',
          'uniform sampler2D zoneMask; uniform sampler2D zoneTile; uniform sampler2D extPl; uniform float extPlMean; uniform vec4 zoneLv; uniform vec4 zoneB; uniform vec3 zonePaint; uniform float zoneEnabled;',
          'uniform float wallLift; float extPaint = 0.0; float extTile = 0.0; float extInside = 0.0;'].join('\n'))
          .replace('#include <color_fragment>', ['#include <color_fragment>',
            '{ vec3 zn = normalize(cross(dFdx(vExtPos), dFdy(vExtPos))); if (dot(zn, cameraPosition - vExtPos) < 0.0) zn = -zn;',
            '  if (zoneEnabled > 0.5 && abs(zn.y) < 0.5) {',
            '    float li = vExtPos.y < zoneLv.y - 0.3 ? 0.0 : vExtPos.y < zoneLv.z - 0.3 ? 1.0 : vExtPos.y < zoneLv.w - 0.3 ? 2.0 : 3.0;',
            '    vec2 zp = vExtPos.xz + zn.xz * 0.3, zq = vExtPos.xz + zn.xz * 0.15;',
            '    vec4 zm = texture2D(zoneMask, vec2(((zp.x - zoneB.x) / zoneB.z + li) * 0.25, (zp.y - zoneB.y) / zoneB.z));',
            '    vec4 zr = texture2D(zoneMask, vec2(((zq.x - zoneB.x) / zoneB.z + li) * 0.25, (zq.y - zoneB.y) / zoneB.z));',
            '    if (li > 0.5 && zm.b < 0.5) zm.b = texture2D(zoneMask, vec2(((zp.x - zoneB.x) / zoneB.z + li - 1.0) * 0.25, (zp.y - zoneB.y) / zoneB.z)).b; // a double-height void: the room below',
            '    float extIn = step(0.5, zm.b); extInside = extIn;',
            '    extPaint = ' + (paintFacade ? '1.0' : 'extIn') + ';',
            '    extTile = extIn * max(step(0.5, zr.r), step(0.5, zr.g));',
            '    vec3 tn = pow(abs(zn), vec3(4.0)); tn /= (tn.x + tn.y + tn.z);',
            '    vec4 pl = texture2D(extPl, vExtPos.zy / 1.6) * tn.x + texture2D(extPl, vExtPos.xz / 1.6) * tn.y + texture2D(extPl, vExtPos.xy / 1.6) * tn.z;',
            '    vec4 zt = texture2D(zoneTile, vExtPos.zy / 2.4) * tn.x + texture2D(zoneTile, vExtPos.xz / 2.4) * tn.y + texture2D(zoneTile, vExtPos.xy / 2.4) * tn.z;',
            '    diffuseColor.rgb = mix(diffuseColor.rgb, zonePaint * sRGBToLinear(pl).rgb, extPaint);',
            '    diffuseColor.rgb = mix(diffuseColor.rgb, sRGBToLinear(zt).rgb, extTile);',
            '  }',
            // the facade itself (user, 2026-12-05: "cartoonish"): a render, not a flat colour. The
            // plaster's mottling and brush marks, deepened, plus a broad cloudiness at 7 m, so a
            // wall in full sun shows its surface the way real render does.
            '  if (abs(zn.y) < 0.5 && extPaint < 0.5) {',
            '    vec3 tf = pow(abs(zn), vec3(4.0)); tf /= (tf.x + tf.y + tf.z);',
            '    float f1 = dot(texture2D(extPl, vExtPos.zy / 1.6).rgb * tf.x + texture2D(extPl, vExtPos.xz / 1.6).rgb * tf.y + texture2D(extPl, vExtPos.xy / 1.6).rgb * tf.z, vec3(0.333));',
            '    float f2 = dot(texture2D(extPl, vExtPos.zy / 7.0 + 0.37).rgb * tf.x + texture2D(extPl, vExtPos.xz / 7.0 + 0.37).rgb * tf.y + texture2D(extPl, vExtPos.xy / 7.0 + 0.37).rgb * tf.z, vec3(0.333));',
            '    diffuseColor.rgb *= clamp(1.0 + (f1 - extPlMean) * 3.0 + (f2 - extPlMean) * 2.0, 0.85, 1.08);',
            '  } }'].join('\n'))
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, extPaint); roughnessFactor = mix(roughnessFactor, 0.20, extTile);')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= mix(1.0, 1.35, extTile);\nreflectedLight.indirectDiffuse += diffuseColor.rgb * wallLift * extInside * extPaint * (1.0 - extTile); // the room\'s bounce on a painted wall (WALL_LIFT)');
      };
      mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + (paintFacade ? 'ext-paint' : 'ext-source'); };
      mat.extensions = { derivatives: true };
      mat.needsUpdate = true;
    });
  }
  /* One finish (user, 2026-12-05: four styles were too many and none looked real; keep warm
     modern and push it as far as it goes). Warm white veined marble floors, a greige limewash on
     the walls (#F3F1EC warm white, 2026-12-17: the greige #EDE7DD read as a dark beige in the rooms'
     shade, the owner "غير شكل الحوائط البيج الغامق دى"; before it #E2D9CB, user 2026-12-05 "lighter and
     more realistic"), warm white ceilings, skirting in the wall
     colour, honey oak doors and woodwork, brushed champagne brass for the metal. */
  var SCHEMES = [
    { id: 'warm', tint: '#F1EDE7', zoneFloor: [porcelainSmall, 1.2], zoneWall: [ceramic, 1.2], rough: { floor: 0.27 }, ar: 'مودرن دافئ', en: 'Warm modern', floor: [floorMarble, 2.4], wall: '#F3F1EC', ceil: '#FAF7F2', sw: ['#F3F1EC', '#EEEDEA', '#B08D57'],
      arD: 'أرضيات رخام أبيض دافئ بعروق رمادية 120×120 · دهان ليم ووش أبيض دافئ ووزرات بلون الحائط · أسقف بيضاء دافئة بشريط ساقط وإنارة مخفية · أبواب وخشب بلوط عسلي · معادن نحاس شامبين مطفي · الحمامات والمطبخ: بورسلين 60×60 وسيراميك جدران 60×120',
      enD: 'Warm white veined marble 120×120 · warm white limewash, skirting in the wall colour · warm white ceilings with a dropped band and hidden light · honey oak doors and woodwork · brushed champagne brass · wet areas and kitchen: porcelain 60×60, ceramic wall tiles 60×120' }
  ];
  var texCache = {};
  /* The light a lit room bounces onto its painted walls (the owner, 2026-12-17: "غير شكل الحوائط البيج الغامق دى"):
     indoors the walls only saw the weak room light and read as a mid beige-grey beside the sunlit floor.
     Each painted wall face takes WALL_LIFT of its own colour on top (?wallLift to tune; 0: as before). */
  var WALL_LIFT = +(debugParams.get('wallLift') || 0.17), CEIL_LIFT = +(debugParams.get('ceilLift') || 0.28); // 0.12, then a bit lighter (the owner, 2026-12-17)
  function wallLiftSet() { // by day only: at night the rooms are lit by their own lamps
    var k = S.night ? 0 : WALL_LIFT * (giU.tex.value ? GI_LIFT : 1);
    if (zoneU) zoneU.wallLift.value = k;
    (finishMeshes || []).forEach(function (f) { if ((f.kind === 'wall' || f.kind === 'wallReturn') && f.m.material.userData.surface) f.m.material.emissive.copy(f.m.material.color).multiplyScalar(k); });
  }
  var ROUGH = { wall: 0.92, ceil: 0.95, floor: 0.6, zoneFloor: 0.45, zoneWall: 0.22 }; // matte porcelain, satin ceramic (were 0.32 / 0.18)
  // Wet areas: matte porcelain 60 x 60 on the floor, glossy ceramic 30 x 60 on the walls.
  function porcelainSmall(c, n, r) {
    drawFloorSlabs(c, n, r, '#CCC7BE', 3, '102,99,94', 1.45, 1.7);
  }
  function ceramic(c, n, r) {
    c.fillStyle = '#F4F3F0'; c.fillRect(0, 0, n, n);
    c.strokeStyle = 'rgba(175,170,165,.9)'; c.lineWidth = 3;
    for (var y = 0; y <= n; y += n / 4) { c.beginPath(); c.moveTo(0, y); c.lineTo(n, y); c.stroke(); }
    for (var row = 0; row < 4; row++) for (var x = (row % 2) * n / 4; x <= n; x += n / 2) {
      c.beginPath(); c.moveTo(x, row * n / 4); c.lineTo(x, (row + 1) * n / 4); c.stroke();
    }
  }
  function applyFinish() {
    var sc = SCHEMES.filter(function (x) { return x.id === S.finish; })[0] || SCHEMES[0];
    finishMeshes.forEach(function (f) {
      var mat = f.m.material, wall = f.kind === 'wall' || f.kind === 'wallReturn', v = wall ? sc.wall : sc[f.kind];
      if (!v) { mat.color.set(f.color); mat.map = null; }
      else if (typeof v === 'string') {
        mat.color.set(v); mat.map = null;
        if (!mat.userData.surface && (wall || f.kind === 'ceil')) { // once: a quiet surface texture
          // walls: the limewash's own clouds and brush marks read as a faint relief (0.4 mm over the
          // texture's range), so light along a wall picks out a hand-finished plaster instead of a flat
          // print; it fades with distance by itself (see triplanar). Ceilings stay smooth gypsum.
          if (wall) mat.userData.triBump = 0.0002;
          if (f.kind === 'wall') mat.userData.srcColor = f.color; // its Revit colour, kept on the outside face (see triplanar)
          if (wall) mat.emissive.copy(mat.color).multiplyScalar(S.night ? 0 : WALL_LIFT * (giU.tex.value ? GI_LIFT : 1)); // the room's bounce on a painted wall (WALL_LIFT)
          triplanar(mat, procFor(wall ? 'plaster' : 'gypsum'), 1.6, 1.6, 0, f.kind === 'wall');
          mat.flatShading = !f.m.geometry.attributes.normal; mat.userData.surface = true; mat.needsUpdate = true;
          if (f.kind === 'ceil') { mat.userData.revitCeiling = true; ceilMats.push(mat); }
        }
      }
      else {
        var key = v[0].name + v[1];
        texCache[key] = texCache[key] || texture(v[0], v[1]);
        if (f.kind === 'floor') {
          var wet = sc.zoneFloor;
          var wetKey = wet[0].name + wet[1];
          texCache[wetKey] = texCache[wetKey] || texture(wet[0], wet[1]);
          applyFloorZones(mat, texCache[wetKey]);
        }
        mat.color.set(sc.tint || '#F4F2EE'); mat.map = texCache[key]; // real white stone is ~85-90% white: light and veins stay visible
      }
      mat.roughness = v ? ((sc.rough || {})[f.kind] || ROUGH[wall ? 'wall' : f.kind] || 0.85) : 0.85;
      // with the warm LED look: a polished crema marble, the white stone warmed to cream with honey veins (the owner's AI renders, 2026-12-20)
      if (COVE_LED && v && f.kind === 'floor' && sc.id === 'warm') { mat.color.set('#EBDDC6'); mat.roughness = 0.17; }
      mat.needsUpdate = true;
    });
    var fins = $('fins');
    [].forEach.call(fins.children, function (b) { b.classList.toggle('on', b.dataset.id === sc.id); });
    $('finNote').textContent = S.lang === 'ar' ? sc.arD : sc.enD;
    dressFurniture(sc.id);
    if (stairSwaps.length) setStairs(sc.id !== 'revit');
    applyTrim(sc); lightCeilings();
    if (typeof sc.wall === 'string') skirtMat.color.set(sc.wall).offsetHSL(0, 0, -0.04);
    if (MESH) {
      var zones = zoneUniforms();
      zones.zoneEnabled.value = sc.wall ? 1 : 0;
      zones.zoneTile.value = wallTile(sc.id);
      if (sc.wall) zones.zonePaint.value.set(sc.wall);
      extInterior();
    }
  }
  function renderFinishes() {
    var fins = $('fins'), has = finishMeshes.length > 0;
    $('finSec').hidden = !has; $('kFin').textContent = T('finishes');
    if (!has) return;
    fins.innerHTML = ''; fins.hidden = true; // one finish: no picker (user, 2026-12-05)
    [].forEach(function (sc) {
      var b = document.createElement('button'), sw = document.createElement('span');
      b.className = 'fin'; b.dataset.id = sc.id; sw.className = 'sw';
      (sc.sw || ['#d6d2ca', '#fcfcfc', '#808080']).forEach(function (c) { var i = document.createElement('i'); i.style.background = c; sw.appendChild(i); });
      b.appendChild(sw); b.appendChild(document.createTextNode(S.lang === 'ar' ? sc.ar : sc.en));
      b.onclick = function () { S.finish = sc.id; applyFinish(); };
      fins.appendChild(b);
    });
    applyFinish();
    renderCeilings();
    renderDoorWood();
    var old = fins.parentNode.querySelector('.realfurn'); if (old) old.remove();
    if ((D.furniture && D.furniture.length) || kitchenParts.length || wetMeshes.length) {
      var lab = document.createElement('label'), cb = document.createElement('input');
      lab.className = 'realfurn'; cb.type = 'checkbox'; cb.checked = S.realFurn;
      cb.onchange = function () { S.realFurn = cb.checked; applyRealFurniture(); };
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + T('realFurn'))); fins.parentNode.insertBefore(lab, fins);
    }
  }

  /* ---------- interior: reflections, zoned finishes, ceiling designs, night lighting ----------
     Everything here is derived from the exported geometry, so it works for any villa:
     - reflections: an image-based environment (sky, horizon, ground) lights every material and
       shows in the glass and in polished floors;
     - zones: floors inside wet/kitchen/service rooms and the walls around wet rooms get their
       own finishes (porcelain floor, ceramic wall tiles) whichever scheme is chosen;
     - ceilings: downlights on a 1.5 m grid wherever a ceiling is overhead, and a gypsum cove
       (shelf + hidden LED glow) along the top of every interior wall that meets a ceiling;
     - night: the downlights nearest the visitor become real lights. */
  function envFrom(top, mid, bottom) {
    var es = new THREE.Scene(), geo = new THREE.SphereGeometry(50, 32, 16), col = [];
    var cTop = new THREE.Color(top), cMid = new THREE.Color(mid), cBot = new THREE.Color(bottom), c = new THREE.Color();
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) / 50;
      if (y > 0) c.copy(cMid).lerp(cTop, Math.pow(y, 0.6)); else c.copy(cMid).lerp(cBot, Math.min(1, -y * 3));
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    es.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    var pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(es, 0.02).texture;
    pm.dispose(); return tex;
  }
  var ENV = MESH ? { day: envFrom(0xBFD3E6, 0xF3EEE6, 0x9C968B), night: envFrom(0x1A2A4A, 0x3A3A44, 0x12131A) } : null; // dusk: blue-hour reflections (was near black)
  // Glass: nearly clear when seen straight on, more reflective toward grazing angles (Fresnel),
  // reflecting the sky environment; a faint green-blue body tint like float glass.
  var glassMat = MESH ? new THREE.MeshStandardMaterial({
    color: 0x14201D, metalness: 0.0, roughness: 0.02, transparent: true, opacity: 1, envMapIntensity: 1.5, flatShading: true,
    depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [cutPlane] }) : null;
  var glassU = { value: 0 }, GLASS_REFL = +(debugParams.get('glR') || 0.46), GLASS_BODY = +(debugParams.get('glA') || 0.6); // glassU: 0 seen from inside, 1 from outside by day
  if (glassMat) {
    glassMat.onBeforeCompile = function (sh) {
      sh.uniforms.glassOut = glassU;
      sh.fragmentShader = 'uniform float glassOut;\n' + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', [
        'float glassF = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);',
        // what passes through is dimmed and tinted a little; what is reflected is added on top
        'float glassA = mix(0.12, 0.85, glassF);',
        // from outside by day a pane is a mirror of the sky and garden over a darker room (the owner, 2026-12-23)
        'vec3 glassC = min(outgoingLight / glassA, vec3(4.0));',
        'float outA = mix(' + GLASS_BODY.toFixed(3) + ', 0.97, glassF);',
        'vec3 outC = radiance * vec3(0.93, 0.98, 1.0) * mix(' + GLASS_REFL.toFixed(3) + ', 1.0, glassF) / outA + min(reflectedLight.directSpecular, vec3(1.0));',
        'gl_FragColor = vec4( mix(glassC, outC, glassOut), mix(glassA, outA, glassOut) );'].join('\n'));
    };
    glassMat.customProgramCacheKey = function () { return 'fresnel-glass'; };
  }
  // The house reflected in its own glass: a cube map captured once in the main living space (again
  // when day turns to night), used only by the glass.
  var glassCube = null, glassCam = null, glassTimer = null;
  function captureGlassEnv() {
    if (!glassMat || !MESH || !meshReady) return;
    if (!glassCube) { glassCube = new THREE.WebGLCubeRenderTarget(256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); glassCam = new THREE.CubeCamera(0.1, 120, glassCube); scene.add(glassCam); }
    var L = D.levels[S.level] || D.levels[0], fy = L.elevation + (L._slabTop || 0), at = null;
    var n = (L.notes || []).filter(function (q) { return /living|majlis|family/i.test(q.name || ''); })[0];
    if (n) at = P(n.x, n.y); else { var big = L.rooms.slice().sort(function (a, b) { return b.area - a.area; })[0]; if (big) at = P(big._c[0], big._c[1]); }
    if (!at) return;
    glassCam.position.set(at.x, fy + 1.5, at.z);
    function shoot() {
      var gv = glassMat.visible, mv = mirrorGroup.visible, sv = sky ? sky.visible : false;
      glassMat.visible = false; mirrorGroup.visible = false; if (sky) sky.visible = true;
      glassCam.update(renderer, scene);
      glassMat.visible = gv; mirrorGroup.visible = mv; if (sky) sky.visible = sv;
    }
    warmThen(shoot, function () { shoot(); if (!glassOn) glassMat.envMap = glassCube.texture; glassMat.needsUpdate = true; });
  }
  /* From outside, the panes reflect what stands in front of the house: a second picture, taken where the
     visitor is (or in front of the house for the outside view), one face a frame, and swapped in whole.
     Outside means open sky above, or outdoor paving underfoot (a covered terrace). */
  var glassOn = false, outEnv = null, glassT = 0;
  function outsideGlass() {
    if (!S.walk) return introOn || S.full;
    if (outGoal && openSkyAbove()) return true;
    if (!underList) { underList = []; ['floor', 'pave', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide && !isGlass(o)) underList.push({ o: o, pave: k === 'pave' }); }); }); underObjs = underList.map(function (u) { return u.o; }); }
    upRay.set(camera.position, DOWNV); upRay.near = 0; upRay.far = 4;
    var h = upRay.intersectObjects(underObjs, false)[0];
    return !!h && underList[underObjs.indexOf(h.object)].pave;
  }
  var underList = null, underObjs = null, DOWNV = new THREE.Vector3(0, -1, 0);
  function outEnvStep() {
    var e = outEnv, p = tmpG;
    if (S.walk) p.copy(camera.position); else { var q = exteriorStart(); p.set(q.x, 1.7, q.z); }
    if (!e) {
      var n = PILOT_LOD1 ? 256 : 768, mk = function () { return new THREE.WebGLCubeRenderTarget(n, { generateMipmaps: false, minFilter: THREE.LinearFilter }); };
      e = outEnv = { a: mk(), b: mk(), cam: null, face: -1, at: new THREE.Vector3(1e9, 0, 0), night: null, ready: false };
      e.cam = new THREE.CubeCamera(0.1, 200, e.a); scene.add(e.cam);
    }
    if (e.face < 0) {
      if (e.night === S.night && p.distanceTo(e.at) < 4) return;
      e.at.copy(p); e.night = S.night; e.cam.position.copy(p); e.cam.updateMatrixWorld(true); e.face = 0;
    }
    var cur = renderer.getRenderTarget(), gv = glassMat.visible, mv = mirrorGroup.visible, sv = sky ? sky.visible : false, xr = renderer.xr.enabled;
    glassMat.visible = false; mirrorGroup.visible = false; if (sky) sky.visible = true; renderer.xr.enabled = false;
    var last = e.ready ? e.face : 5; // the first picture at once, later ones a face a frame
    for (; e.face <= last; e.face++) { renderer.setRenderTarget(e.b, e.face); renderer.render(scene, e.cam.children[e.face]); }
    renderer.setRenderTarget(cur); glassMat.visible = gv; mirrorGroup.visible = mv; if (sky) sky.visible = sv; renderer.xr.enabled = xr;
    if (e.face === 6) { var t = e.a; e.a = e.b; e.b = t; e.face = -1; e.ready = true; if (glassOn) glassMat.envMap = e.a.texture; }
  }
  var tmpG = new THREE.Vector3();
  function glassSide(dt) {
    if (!glassMat || !meshReady || !glassCube) return;
    glassT -= dt;
    if (glassT <= 0) {
      glassT = 0.2;
      var on = outsideGlass();
      if (on !== glassOn) { glassOn = on; if (!on) glassMat.envMap = glassCube.texture; else if (outEnv && outEnv.ready) glassMat.envMap = outEnv.a.texture; }
      // sheer curtains hang behind the glass seen from outside: they are drawn before it there, after it from the room
      curtainGroup.children.forEach(function (m) { var q = m.userData.win; if (q) m.renderOrder = (camera.position.x - q.x) * q.nx + (camera.position.z - q.z) * q.nz < 0 ? -1 : 3; });
    }
    if (glassOn) outEnvStep();
    var goal = glassOn ? (S.night ? 0.2 : 1) : 0;
    glassU.value += (goal - glassU.value) * (1 - Math.exp(-dt * 5));
  }
  function queueGlassEnv() { clearTimeout(glassTimer); glassTimer = setTimeout(captureGlassEnv, 700); }
  /* Room light (the owner, 2026-12-12: "work on the lighting"). Walking by day, the light a surface
     gets indirectly, and what a floor or a lacquer reflects, came from the sky outside, the same in
     every corner of the house. Now a small cube picture of the room is taken where the visitor
     stands, one face a frame, and becomes the environment: a room lit by a big window glows warm off
     its own floor and walls, a corridor stays darker, and the marble reflects the room it is in.
     Each picture also sees the last one's light, so the bounce builds up over a few pictures. The
     fixed bounce lights then step back (PROBE_K). Desktops take a new picture every 1.2 m walked,
     phones only once the visitor stops (each face costs a frame's draw calls); a jump (tour, map)
     takes one at once. ?probe=off keeps the sky light. */
  var PROBE_K = { env: +(debugParams.get('pkEnv') || 1), key: +(debugParams.get('pkKey') || 0.35), hemi: +(debugParams.get('pkHemi') || 0.5) }; // tuned on 116's rooms against the sky light
  var PROBE_SAT = +(debugParams.get('pkSat') || 0.35);
  var roomPr = null, probeLog = { shots: 0, last: null };
  function probeWanted() { return MESH && S.walk && !S.night && meshReady && debugParams.get('probe') !== 'off'; }
  function probeInit() {
    var n = PILOT_LOD1 ? 64 : 128, rt = new THREE.WebGLCubeRenderTarget(n, { generateMipmaps: false, minFilter: THREE.LinearFilter });
    var cam = new THREE.CubeCamera(0.05, 120, rt);
    roomPr = { rt: rt, cam: cam, pm: new THREE.PMREMGenerator(renderer), env: null, old: null, face: -1, at: new THREE.Vector3(1e9, 0, 0), still: 0, prev: new THREE.Vector3(), on: false };
    // r128's PMREM reads a cubemap mirrored in x (the convention of cube images, not of a cube the
    // renderer drew): a copy mirrored once more puts the window light back on its own side.
    var rt2 = new THREE.WebGLCubeRenderTarget(n, { generateMipmaps: false, minFilter: THREE.LinearFilter }), flip = new THREE.Scene();
    // The bounce keeps only part of the room's colour (PROBE_SAT): each picture sees the last one's light,
    // so warm floors, rugs and woodwork tinted it more each time and white walls read as a dark beige
    // (the owner, 2026-12-17: "غير شكل الحوائط البيج الغامق دى"). ?pkSat to tune (1: the room's full colour).
    flip.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ uniforms: { src: { value: rt.texture }, sat: { value: PROBE_SAT } }, side: THREE.BackSide, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform samplerCube src; uniform float sat; varying vec3 vDir; void main() { vec4 c = textureCube(src, vec3(-vDir.x, vDir.y, vDir.z)); float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(mix(vec3(l), c.rgb, sat), c.a); }' })));
    roomPr.rt2 = rt2; roomPr.flip = flip; roomPr.flipCam = new THREE.CubeCamera(0.1, 10, rt2);
    roomPr.pm.compileCubemapShader();
  }
  function probeFace(i) { // one face of the cube camera, as CubeCamera.update draws it
    var cams = roomPr.cam.children, rt = roomPr.rt, cur = renderer.getRenderTarget();
    var gv = glassMat ? glassMat.visible : true, mv = mirrorGroup.visible, xr = renderer.xr.enabled;
    if (glassMat) glassMat.visible = false; mirrorGroup.visible = false; renderer.xr.enabled = false;
    renderer.setRenderTarget(rt, i); renderer.render(scene, cams[i]);
    renderer.setRenderTarget(cur); if (glassMat) glassMat.visible = gv; mirrorGroup.visible = mv; renderer.xr.enabled = xr;
  }
  function probeFinish() {
    if (roomPr.old) roomPr.old.dispose();
    roomPr.flipCam.update(renderer, roomPr.flip);
    roomPr.old = roomPr.env; roomPr.env = roomPr.pm.fromCubemap(roomPr.rt2.texture);
    scene.environment = roomPr.env.texture; probeLog.shots++;
  }
  function probeStart() { roomPr.cam.position.copy(camera.position); roomPr.cam.updateMatrixWorld(true); roomPr.at.copy(camera.position); roomPr.face = 0; }
  function roomProbe(dt) {
    var want = probeWanted();
    if (!want) {
      if (roomPr && roomPr.on) { roomPr.on = false; scene.environment = S.night ? ENV.night : ENV.day; envScale(S.walk ? 0.5 : 1); }
      return;
    }
    if (!roomPr) probeInit();
    var moved = camera.position.distanceTo(roomPr.prev); roomPr.prev.copy(camera.position);
    roomPr.still = moved < 0.002 ? roomPr.still + dt : 0;
    var far = camera.position.distanceTo(roomPr.at);
    if (roomPr.face < 0) {
      if (far > 3 || !roomPr.on) { // a jump, or the first picture: all at once
        probeStart(); for (var i = 0; i < 6; i++) probeFace(i); probeFinish(); roomPr.face = -1;
        if (!roomPr.on) { roomPr.on = true; envScale(PROBE_K.env); } probeLog.last = 'jump'; return;
      }
      if (far > 1.2 && (!PILOT_LOD1 || roomPr.still > 0.35)) probeStart();
      else if (roomPr.still > 0.6 && far > 0.25) probeStart(); // settle where the visitor stopped
      return;
    }
    probeFace(roomPr.face++);
    if (roomPr.face === 6) { probeFinish(); roomPr.face = -1; probeLog.last = 'walk'; }
  }
  // Sky dome seen through the windows in walk mode (day or night), and a ground beyond the site.
  var sky = null;
  if (MESH) {
    var skyGeo = new THREE.SphereGeometry(140, 32, 16), skyCol = [], sp = skyGeo.attributes.position;
    for (var si = 0; si < sp.count; si++) skyCol.push(0, 0, 0);
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCol, 3));
    sky = new THREE.Group();
    sky.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })));
    sky.visible = false; scene.add(sky);
  }
  var outsideGround = null, outsideLimits = null, plotBounds = null;
  function containsPlot(x, z) {
    return !plotBounds || (x >= plotBounds.min.x && x <= plotBounds.max.x &&
      z >= plotBounds.min.z && z <= plotBounds.max.z);
  }
  function exteriorStart() {
    var points = (D.views || []).map(function (v) { return P(v.eye[0], v.eye[1]); });
    var view = points.find(function (q) {
      return !containsPlot(q.x, q.z) && q.x > outsideLimits.min.x + 1 && q.x < outsideLimits.max.x - 1 &&
        q.z > outsideLimits.min.z + 1 && q.z < outsideLimits.max.z - 1;
    });
    return view || new THREE.Vector3((plotBounds.min.x + plotBounds.max.x) / 2, 0, plotBounds.max.z + 6);
  }
  function buildOutsideGround() {
    scene.updateMatrixWorld(true);
    var paving = meshGroups.pave, root = paving || meshGroups.arch;
    if (!root) return;
    plotBounds = new THREE.Box3().setFromObject(root);
    if (plotBounds.isEmpty()) { plotBounds = null; return; }
    var floor = D.levels.find(function (l) { return l.elevation >= -0.5; }) || D.levels[0];
    var base = floor.elevation + (floor._slabTop || 0), heights = new Map();
    var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    var edge = new THREE.Vector3(), cross = new THREE.Vector3();
    if (paving) paving.traverse(function (o) {
      if (!o.isMesh || o.material.side === THREE.BackSide) return;
      var g = o.geometry, p = g.attributes.position, idx = g.index, count = idx ? idx.count : p.count;
      for (var i = 0; i < count; i += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
        if (Math.abs(a.y - b.y) > 0.03 || Math.abs(a.y - c.y) > 0.03 || Math.abs(a.y - base) > 1.5) continue;
        var area = cross.subVectors(b, a).cross(edge.subVectors(c, a)).y;
        if (area <= 0) continue;
        var key = Math.round(a.y * 100) / 100;
        heights.set(key, (heights.get(key) || 0) + area);
      }
    });
    var grade = base, weight = 0;
    heights.forEach(function (area, y) { if (area > weight) { grade = y; weight = area; } });
    function outline(bounds) {
      var lo = bounds.min, hi = bounds.max;
      return [new THREE.Vector2(lo.x, -lo.z), new THREE.Vector2(hi.x, -lo.z),
        new THREE.Vector2(hi.x, -hi.z), new THREE.Vector2(lo.x, -hi.z)];
    }
    outsideLimits = plotBounds.clone().expandByScalar(18);
    var shape = new THREE.Shape(outline(plotBounds.clone().expandByScalar(90))); // walking still stops at outsideLimits
    shape.holes.push(new THREE.Path(outline(plotBounds).reverse()));
    var geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2); geo.computeBoundingBox();
    outsideGround = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, map: groundTexture(), roughness: 0.96 }));
    outsideGround.position.y = grade - 0.01;
    outsideGround.receiveShadow = true;
    sky.add(outsideGround); outsideGround.updateWorldMatrix(true, false);
  }
  // The sun stands out in front of the entrance (the widest gate in the boundary wall, else the
  // first exterior view) and 62 degrees to one side, so the facade the visitor walks up to is in
  // light, raked across, with long shadows beside it.
  var SUN_OFF = (+(debugParams.get('sunOff') || 40)) * Math.PI / 180;
  function aimSun() {
    var c = plotBounds.getCenter(new THREE.Vector3()), a;
    var gate = exteriorGates.slice().sort(function (p, q) { return (q.max - q.min) - (p.max - p.min); })[0];
    if (gate) a = gate.side.axis === 'x' ? Math.atan2(gate.side.sign, 0) : Math.atan2(0, gate.side.sign);
    else { var v = exteriorStart(); a = Math.atan2(v.x - c.x, v.z - c.z); }
    a += 62 * Math.PI / 180;
    /* Facades (user, 2026-12-05: "cartoonish, no edges or detail, shadows not real"): a sun square to
       one facade lit it flat and left the next one in plain shade. The sun now stands 35 degrees off
       the building's own axis, on the side nearest the old aim: every facade face takes a different
       share of light, and reveals, ledges and returns throw their shadows across the face. */
    /* Outdoor shadows (owner, 2026-12-12: "work on the exterior shadows", a villa whose canopy shaded
       nothing): a sun near the visitor's back throws every shadow behind its own object, so from the
       way in the house reads flat. The sun now stands about 40 degrees off the back of the arrival
       view (SUN_OFF), on whichever side a 35-degree facade candidate is nearer: canopies, returns and
       the house itself throw their shadows across the facade and the paving the visitor sees. */
    var targets = [a];
    try { var av = arrival(), vz = Math.atan2(av.look.x - av.p.x, av.look.z - av.p.z); targets = [vz + Math.PI + SUN_OFF, vz + Math.PI - SUN_OFF]; } catch (e) { /* no arrival: the old aim */ }
    var ax = planAxis(), phi = Math.atan2(ax[0], -ax[1]), bestA = a, bestS = -1, MIN = 22 * Math.PI / 180;
    if (targets.length === 1) { // the old aim: 35 degrees off the facade candidate nearest it
      var bestD = 9; for (var k = 0; k < 4; k++) { var cand = phi + 35 * Math.PI / 180 + k * Math.PI / 2, dd = Math.abs(Math.atan2(Math.sin(cand - a), Math.cos(cand - a))); if (dd < bestD) { bestD = dd; bestA = cand; } }
    } else targets.forEach(function (t) {
      // never square on a facade (one face flat, the next in plain shade): at least MIN off every facade normal
      var q = ((t - phi) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2), off = Math.min(q, Math.PI / 2 - q);
      var u = off >= MIN ? t : t + (q < Math.PI / 4 ? MIN - q : (Math.PI / 2 - MIN) - q);
      if (off > bestS) { bestS = off; bestA = u; } // of the two sides, the one that rakes the facades more
    });
    a = bestA + (+(debugParams.get('sunA') || 0)) * Math.PI / 180;
    var el = (+(debugParams.get('sunEl') || 36)) * Math.PI / 180, R = SIZE * 1.5;
    sun.position.set(Math.sin(a) * Math.cos(el) * R, Math.sin(el) * R, Math.cos(a) * Math.cos(el) * R);
    if (sunGlow) sunGlow.position.copy(sun.position).normalize().multiplyScalar(130);
    skyFill.position.set(-Math.sin(a), 1.2, -Math.cos(a));
    dirtyShadow();
  }
  // Stone-and-sand ground drawn in code (no image file): fine grit, pebbles and broad patches,
  // one tile every 9 m with the patches offset so the repeat does not show.
  function groundTexture() {
    var N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
    var c = cv.getContext('2d'), r = rng(11);
    c.fillStyle = '#B9B2A2'; c.fillRect(0, 0, N, N);
    for (var i = 0; i < 46; i++) {
      var x = r() * N, y = r() * N, s = 30 + r() * 110, dark = r() < 0.55;
      for (var ox = -N; ox <= N; ox += N) for (var oy = -N; oy <= N; oy += N) {
        var g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
        g.addColorStop(0, dark ? 'rgba(120,108,88,.13)' : 'rgba(236,228,212,.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(x + ox - s, y + oy - s, 2 * s, 2 * s);
      }
    }
    for (i = 0; i < 26000; i++) {
      var v = r(), a = 0.08 + r() * 0.22;
      c.fillStyle = v < 0.5 ? 'rgba(92,84,70,' + a + ')' : 'rgba(250,244,232,' + a + ')';
      c.fillRect(r() * N, r() * N, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    for (i = 0; i < 700; i++) { var k = 105 + r() * 70 | 0; c.fillStyle = 'rgba(' + k + ',' + (k - 8) + ',' + (k - 20) + ',.45)'; c.beginPath(); c.arc(r() * N, r() * N, 1 + r() * 2.2, 0, 7); c.fill(); }
    var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 9, 1 / 9); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  // Older exports group doors without swing arcs by material. Recover the boundary
  // openings from their actual door triangles, without changing any wall geometry.
  var exteriorGates = [];
  function buildExteriorGates() {
    if (!outsideGround || !meshGroups.door) return;
    var group = meshGroups.door, lo = plotBounds.min, hi = plotBounds.max;
    var grade = outsideGround.position.y;
    var sides = [{ axis: 'x', at: lo.x, sign: -1 }, { axis: 'x', at: hi.x, sign: 1 },
      { axis: 'z', at: lo.z, sign: -1 }, { axis: 'z', at: hi.z, sign: 1 }];
    var points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    var source = [], faces = [];
    group.children.slice().forEach(function (mesh) {
      var g = mesh.geometry;
      if (!mesh.isMesh || !g || !g.index || mesh.material.side === THREE.BackSide) return;
      var record = { mesh: mesh, cap: group.children.find(function (o) {
        return o.geometry === g && o.material.side === THREE.BackSide;
      }), kept: [], geometry: g };
      source.push(record);
      for (var i = 0; i < g.index.count; i += 3) {
        var ids = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)];
        points.forEach(function (p, j) { p.fromBufferAttribute(g.attributes.position, ids[j]).applyMatrix4(mesh.matrixWorld); });
        var side = sides.find(function (side) { return points.every(function (p) {
          return Math.abs(p[side.axis] - side.at) < 0.55 && p.y >= grade - 0.10 && p.y < grade + 3.5;
        }); });
        if (!side) { record.kept.push.apply(record.kept, ids); continue; }
        var along = side.axis === 'x' ? 'z' : 'x';
        faces.push({ record: record, ids: ids, side: side,
          min: Math.min(points[0][along], points[1][along], points[2][along]),
          max: Math.max(points[0][along], points[1][along], points[2][along]),
          bottom: Math.min(points[0].y, points[1].y, points[2].y),
          top: Math.max(points[0].y, points[1].y, points[2].y) });
      }
    });
    function subset(g, indices) {
      var copy = new THREE.BufferGeometry();
      Object.keys(g.attributes).forEach(function (k) { copy.setAttribute(k, g.attributes[k]); });
      copy.setIndex(indices);
      return copy;
    }
    function stepSlab(gate, y, offset, depth, mat) {
      var acrossX = gate.side.axis === 'z', width = gate.max - gate.min - 0.10;
      var geo = new THREE.BoxGeometry(acrossX ? width : depth, 0.065, acrossX ? depth : width);
      var mesh = new THREE.Mesh(geo, mat);
      if (acrossX) mesh.position.set(gate.center, y - 0.0325, gate.side.at + offset);
      else mesh.position.set(gate.side.at + offset, y - 0.0325, gate.center);
      mesh.receiveShadow = true;
      sky.add(mesh);
      mesh.updateWorldMatrix(true, false);
      gate.steps.push(mesh);
    }
    var mat = new THREE.MeshStandardMaterial({ color: 0xD6D1C5, roughness: 0.85 });
    sides.forEach(function (side) {
      var clusters = [];
      faces.filter(function (f) { return f.side === side; }).sort(function (a, b) { return a.min - b.min; }).forEach(function (f) {
        var c = clusters[clusters.length - 1];
        if (!c || f.min > c.max + 0.12) {
          c = { side: side, min: f.min, max: f.max, bottom: f.bottom, top: f.top, faces: [], panels: [], steps: [] };
          clusters.push(c);
        }
        c.max = Math.max(c.max, f.max); c.bottom = Math.min(c.bottom, f.bottom); c.top = Math.max(c.top, f.top);
        c.faces.push(f);
      });
      clusters.forEach(function (gate) {
        var w = gate.max - gate.min, height = gate.top - gate.bottom;
        if (w < 0.75 || w > 5 || height < 1.65 || gate.bottom > grade + 0.8) {
          gate.faces.forEach(function (f) { f.record.kept.push.apply(f.record.kept, f.ids); });
          return;
        }
        gate.center = (gate.min + gate.max) / 2;
        var bySource = new Map();
        gate.faces.forEach(function (f) {
          if (!bySource.has(f.record)) bySource.set(f.record, []);
          bySource.get(f.record).push.apply(bySource.get(f.record), f.ids);
        });
        bySource.forEach(function (indices, record) {
          var g = subset(record.geometry, indices), panel = new THREE.Mesh(g, record.mesh.material);
          group.add(panel); gate.panels.push(panel);
          if (record.cap) { var cap = new THREE.Mesh(g, record.cap.material); group.add(cap); gate.panels.push(cap); }
        });
        // Keep the same step limit as inside the house by splitting a tall sill into treads.
        var rise = gate.bottom - grade;
        if (rise > MAX_STEP && rise <= 2 * MAX_STEP) {
          stepSlab(gate, grade + rise / 2, side.sign * 0.52, 0.75, mat);
          stepSlab(gate, grade + rise / 2, -side.sign * 0.52, 0.75, mat);
          stepSlab(gate, gate.bottom, 0, 0.38, mat);
        }
        exteriorGates.push(gate);
      });
    });
    source.forEach(function (r) {
      if (r.kept.length === r.geometry.index.count) return;
      var g = subset(r.geometry, r.kept);
      r.mesh.geometry = g;
      if (r.cap) r.cap.geometry = g;
    });
  }
  function updateExteriorGates() {
    exteriorGates.forEach(function (gate) {
      var axis = gate.side.axis, along = axis === 'x' ? 'z' : 'x';
      var canPass = S.walk && Math.abs(W.pos[axis] - gate.side.at) < 2.1 &&
        W.pos[along] > gate.min - 0.35 && W.pos[along] < gate.max + 0.35 &&
        Math.abs(W.floor - gate.bottom) < 1.2;
      gate.panels.forEach(function (panel) { panel.visible = !canPass; });
    });
  }
  var skyTex = {}, sunGlow = null;
  if (sky) {
    // Day reflections and sky light come from the same painted sky the windows show.
    skyTex.d = skyPanorama(false); skyTex.d.mapping = THREE.EquirectangularReflectionMapping;
    var pmS = new THREE.PMREMGenerator(renderer); ENV.day = pmS.fromEquirectangular(skyTex.d).texture; pmS.dispose();
    skyTex.d.mapping = THREE.UVMapping;
    // the sun itself: a hot core in a wide warm glow (bloom spreads it further)
    var gcv = document.createElement('canvas'); gcv.width = gcv.height = 256;
    var gx = gcv.getContext('2d'), gr0 = gx.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr0.addColorStop(0, 'rgba(255,255,250,1)'); gr0.addColorStop(0.06, 'rgba(255,250,236,1)'); gr0.addColorStop(0.12, 'rgba(255,232,190,.55)');
    gr0.addColorStop(0.4, 'rgba(255,214,160,.14)'); gr0.addColorStop(1, 'rgba(255,214,160,0)');
    gx.fillStyle = gr0; gx.fillRect(0, 0, 256, 256);
    var gtex = new THREE.CanvasTexture(gcv); gtex.encoding = THREE.sRGBEncoding;
    sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gtex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, transparent: true }));
    sunGlow.position.copy(sun.position).normalize().multiplyScalar(130); sunGlow.scale.set(70, 70, 1);
    sky.add(sunGlow);
  }
  // The dome and the sun stay centred on the eye: on a large site the visitor can walk far from
  // the middle, and a fixed dome would then reach past the far clipping plane and show black.
  function skyFollow() {
    sky.children[0].position.copy(camera.position);
    if (sunGlow) sunGlow.position.copy(sun.position).normalize().multiplyScalar(130).add(camera.position);
  }
  function skyPanorama(night) {
    var W = 2048, H = 1024, K = FRESH && !MOB.matches && renderer.capabilities.maxTextureSize >= 4096 ? 2 : 1, cv = document.createElement('canvas'); cv.width = W * K; cv.height = H * K; // twice as sharp where there is room
    var c = cv.getContext('2d'); c.scale(K, K); var r = rng(night ? 5 : 3), hz = H * 0.5;
    var g = c.createLinearGradient(0, 0, 0, hz);
    if (night) { g.addColorStop(0, '#0C1A36'); g.addColorStop(0.55, '#26406E'); g.addColorStop(0.86, '#6D6F8A'); g.addColorStop(1, '#D59A6A'); } // blue hour, the last glow on the horizon (was a black night)
    else if (FRESH) { g.addColorStop(0, '#1F5CAA'); g.addColorStop(0.45, '#4F92D6'); g.addColorStop(0.8, '#9CC6E9'); g.addColorStop(1, '#D3E4EF'); }
    else { g.addColorStop(0, '#2459A0'); g.addColorStop(0.5, '#6FA3D6'); g.addColorStop(0.86, '#B9D2E8'); g.addColorStop(1, '#E2E9EE'); }
    c.fillStyle = g; c.fillRect(0, 0, W, hz);
    if (night) { for (var i = 0; i < 120; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.15 + r() * 0.35) + ')'; c.fillRect(r() * W, r() * hz * 0.45, 1.2, 1.2); } } // only the first stars
    else for (var k = 0; k < (FRESH ? 24 : 70); k++) { // soft cumulus banks, flatter toward the horizon
      var y = hz * (0.15 + r() * 0.7), sx = 60 + r() * 220, sy = sx * (0.18 + 0.25 * (1 - y / hz)), x = r() * W;
      for (var j = 0; j < 6; j++) {
        var px = x + (r() - 0.5) * sx * 1.6, py = y + (r() - 0.5) * sy, gr = c.createRadialGradient(px, py, 0, px, py, sx * 0.6);
        gr.addColorStop(0, 'rgba(255,255,255,' + (0.35 + r() * 0.3) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = gr; c.save(); c.translate(px, py); c.scale(1, sy / sx); c.translate(-px, -py); c.beginPath(); c.arc(px, py, sx * 0.6, 0, Math.PI * 2); c.fill(); c.restore();
      }
    }
    // distant skyline: low rooftops and palm / tree canopies, hazier with distance
    [[0.55, night ? '#2A3350' : FRESH ? '#B4C6D2' : '#B7C0C4', 18], [0.8, night ? '#1C2238' : FRESH ? '#93A8AE' : '#98A49A', 26]].forEach(function (L) {
      c.fillStyle = L[1]; c.beginPath(); c.moveTo(0, hz);
      var blk = 0, bh = 0;
      for (var x = 0; x <= W; x += 6) {
        var h = L[2] * (FRESH ? 0.45 : 1) * (0.4 + 0.6 * Math.abs(Math.sin(x / 37 + L[0] * 9) * Math.sin(x / 113 + L[0] * 3)));
        if (x >= blk) { blk = x + 40 + r() * 140; bh = !FRESH && r() < 0.45 ? L[2] * (0.5 + r() * 0.6) : 0; } // flat-roofed buildings
        c.lineTo(x, hz - Math.max(h, bh) * L[0] * 1.1);
      }
      c.lineTo(W, hz); c.closePath(); c.fill();
    });
    if (FRESH) for (i = 0; i < 900; i++) { // a low, broken line of trees along the horizon
      var tx = r() * W, th = 2 + r() * r() * 5.5, tv = r(); c.fillStyle = night ? 'rgba(20,26,38,.8)' : 'rgba(' + (96 + tv * 34 | 0) + ',' + (116 + tv * 30 | 0) + ',' + (92 + tv * 26 | 0) + ',.75)';
      c.beginPath(); c.ellipse(tx, hz, th * (0.8 + r()), th, 0, Math.PI, 0); c.fill();
    }
    if (night) for (i = 0; i < 260; i++) { c.fillStyle = 'rgba(255,' + (190 + r() * 50 | 0) + ',120,' + (0.4 + r() * 0.5) + ')'; c.fillRect(r() * W, hz - r() * 26, 1.6, 1.6); }
    var gg = c.createLinearGradient(0, hz, 0, H); // ground beyond the site
    gg.addColorStop(0, night ? '#2A2C36' : '#B3AE9F'); gg.addColorStop(1, night ? '#101218' : '#8A8576');
    c.fillStyle = gg; c.fillRect(0, hz, W, H - hz);
    var hzG = c.createLinearGradient(0, hz - 40, 0, hz + 10); hzG.addColorStop(0, 'rgba(255,255,255,0)'); hzG.addColorStop(1, night ? 'rgba(60,60,80,.35)' : FRESH ? 'rgba(240,240,236,.2)' : 'rgba(240,240,236,.55)');
    c.fillStyle = hzG; c.fillRect(0, hz - 40, W, 50); // aerial haze on the horizon
    var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
  }
  function paintSky() {
    if (!sky) return;
    var key = S.night ? 'n' : 'd'; if (!skyTex[key]) skyTex[key] = skyPanorama(S.night);
    var sm = sky.children[0].material; if (sm.map !== skyTex[key]) { sm.map = skyTex[key]; sm.needsUpdate = true; }
    if (outsideGround) outsideGround.material.color.set(S.night ? 0x3C3D42 : 0xffffff);
  }

  // Wet areas, kitchens and service rooms (from Revit rooms) get practical finishes in every scheme.
  var ZONE_FLOOR = { wet: 1, kitchen: 1, service: 1 };
  function levelAt(y) {
    var li = 0;
    D.levels.forEach(function (L, i) { if (L.elevation + (L._slabTop || 0) - 0.3 <= y) li = i; });
    return D.levels[li];
  }
  function allRooms(L) { return L._labelRooms ? L.rooms.concat(L._labelRooms) : L.rooms; }
  function roomTypeAt(wx, wy, wz) {
    var L = levelAt(wy), x = wx + CX, y = -wz + CY, rm = allRooms(L).filter(function (r) { return inPoly(x, y, r.poly); })[0];
    if (rm) return rm.type;
    // open areas often carry only a text label in Revit: take the nearest label within 7 m
    var best = null, bd = 49;
    (L.notes || []).forEach(function (n) { var d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y); if (d < bd) { bd = d; best = n; } });
    var nm2 = best ? (best.name || '') + ' ' + (best.nameAr || '') : '';
    if (/majlis|مجلس/i.test(nm2)) return 'majlis';
    if (/bed|sitting|master|نوم|جلسة/i.test(nm2)) return 'bedroom';
    if (/living|family|game|lounge|معيشة|ألعاب/i.test(nm2)) return 'living';
    return '';
  }
  function roomAt(wx, wy, wz, types) {
    var L = levelAt(wy), x = wx + CX, y = -wz + CY;
    return allRooms(L).filter(function (r) { return types[r.type] && inPoly(x, y, r.poly); })[0];
  }
  var floorZones = null;
  function floorZoneMask() {
    if (floorZones) return floorZones;
    var cols = Math.ceil(Math.sqrt(D.levels.length)), rows = Math.ceil(D.levels.length / cols);
    var size = Math.min(512, Math.floor(renderer.capabilities.maxTextureSize / Math.max(cols, rows)));
    var canvas = document.createElement('canvas');
    canvas.width = cols * size; canvas.height = rows * size;
    var ctx = canvas.getContext('2d'), bounds = zoneUniforms().zoneB.value;
    ctx.fillStyle = '#fff';
    D.levels.forEach(function (L, i) {
      var ox = i % cols * size, oy = Math.floor(i / cols) * size;
      ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
      L.rooms.forEach(function (r) {
        if (!ZONE_FLOOR[r.type] || !r.poly || !r.poly.length) return;
        ctx.beginPath();
        r.poly.forEach(function (q, j) {
          ctx[j ? 'lineTo' : 'moveTo'](ox + (q[0] - CX - bounds.x) / bounds.z * size,
            oy + (-q[1] + CY - bounds.y) / bounds.z * size);
        });
        ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    });
    var mask = new THREE.CanvasTexture(canvas);
    mask.flipY = false; mask.minFilter = mask.magFilter = THREE.NearestFilter; mask.generateMipmaps = false;
    return (floorZones = { mask: mask, bounds: bounds, cols: cols, rows: rows, size: size });
  }
  function applyFloorZones(mat, porcelainMap) {
    if (mat.userData.floorZones) return;
    var Z = floorZoneMask();
    // Resolve height per fragment: a slab mesh may contain several levels and rooms.
    var levels = D.levels.slice(1).map(function (L, i) {
      return 'if (vFloorWorld.y >= ' + (L.elevation + (L._slabTop || 0) - 0.3).toFixed(5) + ') level = ' + (i + 1).toFixed(1) + ';';
    }).join('\n');
    mat.userData.floorZones = true;
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.floorMask = { value: Z.mask };
      sh.uniforms.floorBounds = { value: Z.bounds };
      sh.uniforms.floorPorcelain = { value: porcelainMap };
      sh.uniforms.floorRefl = floorReflU.tex; sh.uniforms.floorReflM = floorReflU.M; sh.uniforms.floorReflH = floorReflU.h; sh.uniforms.floorReflK = floorReflU.k; sh.uniforms.floorReflTexel = floorReflU.texel;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFloorWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFloorWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', [
        '#include <common>', 'varying vec3 vFloorWorld;', 'uniform sampler2D floorMask;',
        'uniform vec4 floorBounds;', 'uniform sampler2D floorPorcelain;',
        'uniform sampler2D floorRefl; uniform mat4 floorReflM; uniform float floorReflH; uniform float floorReflK; uniform vec2 floorReflTexel;'
      ].join('\n')).replace('#include <map_fragment>', [
        'float wetFloor = 0.0;', 'float dryFloorRoughnessOffset = 0.0;',
        '#ifdef USE_MAP',
        'float level = 0.0;', levels,
        'vec2 plan = (vFloorWorld.xz - floorBounds.xy) / floorBounds.z;',
        'vec2 atlas = vec2(' + Z.cols.toFixed(1) + ', ' + Z.rows.toFixed(1) + ');',
        'vec2 tile = vec2(mod(level, atlas.x), floor(level / atlas.x));',
        'if (all(greaterThanEqual(plan, vec2(0.0))) && all(lessThan(plan, vec2(1.0)))) {',
        '  wetFloor = step(0.5, texture2D(floorMask, (tile + plan) / atlas).a);',
        '}',
        'vec4 marbleColor = mapTexelToLinear(texture2D(map, vUv));',
        // Sample both outside the conditional to keep mip selection valid at room edges.
        'vec4 porcelainColor = sRGBToLinear(texture2D(floorPorcelain, vUv * 2.0));',
        'dryFloorRoughnessOffset = (1.0 - marbleColor.g) * 0.08;',
        // the crema tint of the warm LED look is the marble's alone: the baths' porcelain keeps its own white
        'diffuseColor *= mix(marbleColor, porcelainColor' + (COVE_LED ? ' * vec4(1.026, 1.072, 1.167, 1.0)' : '') + ', wetFloor);',
        '#endif'
      ].join('\n')).replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor + dryFloorRoughnessOffset, 0.0, 1.0), ' + ROUGH.zoneFloor.toFixed(2) + ', wetFloor);')
        // the polished marble's reflection (floorRefl below): the room mirrored in the floor the visitor stands on,
        // a touch soft (honed by wear), faint looking down and strong towards the far end of the room, as real stone
        .replace('#include <tonemapping_fragment>', [ // r128 writes gl_FragColor itself (no output_fragment chunk yet)
          'if (floorReflK > 0.0) {',
          '  float onPlane = (1.0 - smoothstep(0.01, 0.04, abs(vFloorWorld.y - floorReflH))) * (1.0 - wetFloor);',
          '  if (onPlane > 0.0) {',
          '    vec4 rp = floorReflM * vec4(vFloorWorld, 1.0); vec2 ruv = rp.xy / rp.w; vec2 o = floorReflTexel;',
          '    vec3 rc = texture2D(floorRefl, ruv).rgb * 0.4 + (texture2D(floorRefl, ruv + vec2(o.x, 0.0)).rgb + texture2D(floorRefl, ruv - vec2(o.x, 0.0)).rgb',
          '      + texture2D(floorRefl, ruv + vec2(0.0, o.y)).rgb + texture2D(floorRefl, ruv - vec2(0.0, o.y)).rgb) * 0.15;',
          '    float fr = pow(1.0 - clamp(normalize(cameraPosition - vFloorWorld).y, 0.0, 1.0), 4.0);',
          // Fresnel: what the stone reflects it no longer scatters, so a dark door reads dark in the floor and the floor is not washed out
          '    gl_FragColor.rgb = mix(gl_FragColor.rgb, rc, clamp(floorReflK * onPlane * (0.1 + 0.5 * fr), 0.0, 1.0));',
          '  }',
          '}',
          '#include <tonemapping_fragment>'].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'floor-room-mask'; };
  }
  /* Phase 2 of the warm LED look (the owner's AI renders, 2026-12-20): the polished floor reflects the
     room, the lights, the windows and the cove line. One mirror render of the scene a frame, at half the
     screen, so only while walking with realistic shadows on (high quality); the floor the visitor stands
     on takes it, other levels and the baths' porcelain do not. */
  var floorRefl = null, floorReflTick = 0, floorReflDone = -1;
  var floorReflU = { tex: { value: null }, M: { value: new THREE.Matrix4() }, h: { value: -1e4 }, k: { value: 0 }, texel: { value: new THREE.Vector2(1 / 512, 1 / 512) } };
  function updateFloorRefl() {
    floorReflTick++;
    var on = COVE_LED && !!THREE.Reflector && S.walk && S.ao && !!MESH && meshReady;
    if (on && !floorRefl) {
      var pr = renderer.getPixelRatio(), tw = Math.max(256, Math.round(stage.clientWidth * pr * 0.5)), th = Math.max(256, Math.round(stage.clientHeight * pr * 0.5));
      floorRefl = new THREE.Reflector(new THREE.PlaneGeometry(1, 1), { clipBias: 0.002, textureWidth: tw, textureHeight: th, color: 0xffffff });
      floorRefl.scale.set(2 * SIZE + 100, 2 * SIZE + 100, 1); floorRefl.rotation.x = -Math.PI / 2;
      floorRefl.material.colorWrite = false; floorRefl.material.depthWrite = false; floorRefl.renderOrder = -1e4; floorRefl.frustumCulled = false; floorRefl.raycast = function () {}; // never a floor, a wall or a pick for the walker
      floorReflU.texel.value.set(1 / tw, 1 / th);
      var inv = new THREE.Matrix4(), ob = floorRefl.onBeforeRender;
      floorRefl.onBeforeRender = function (r, sc2, cam) {
        if (sc2.overrideMaterial || cam !== camera || floorReflDone === floorReflTick) return; // once a frame, the main view only
        floorReflDone = floorReflTick;
        var mv = mirrorGroup.visible; mirrorGroup.visible = false; floorReflU.tex.value = null; // never read the texture being drawn
        ob.apply(this, arguments);
        mirrorGroup.visible = mv; floorReflU.tex.value = floorRefl.getRenderTarget().texture;
        floorReflU.M.value.copy(floorRefl.material.uniforms.textureMatrix.value).multiply(inv.copy(floorRefl.matrixWorld).invert());
      };
      scene.add(floorRefl);
    }
    if (!floorRefl) return;
    floorRefl.visible = on;
    if (on) { floorRefl.position.y = W.floor; floorRefl.updateMatrixWorld(); floorReflU.h.value = W.floor; }
    floorReflU.k.value = on && floorReflU.tex.value ? 1 : 0;
  }
  /* Phase 3: the bounce light baked at export (tools/revit/showcase_gi.mjs). Probes every 50 cm through the
     building hold the light from the sky through the windows and three bounces off walls, floors and
     ceilings, from six directions. Every lit surface adds what its probes see along its normal: a room
     beside a window is filled with soft light, a corridor stays dimmer, a crema floor warms the wall above it.
     By day while walking; at night the lamps light the rooms. */
  var giU = { tex: { value: null }, o: { value: new THREE.Vector3() }, s: { value: 0.5 }, n: { value: new THREE.Vector3(1, 1, 1) }, a: { value: new THREE.Vector3(1, 1, 1) }, k: { value: 0 }, e: { value: 1 } }, giDone = new WeakSet(), giT = 0;
  var GI_K = +(debugParams.get('giK') || 1.1), GI_HEMI = +(debugParams.get('giHemi') || 0.55);
  /* Where the bounce is baked it leads (GPT's review, tried on 4067 with the hidden LED and its bake, 2026-12-24):
     half of the room picture's even diffuse (GI_ENV), less of the fixed window fill (GI_KEY), a slightly more open eye
     (GI_EX). Cushions and curtains read apart again. None of the picture's diffuse, or less of the paint's own light
     (GI_LIFT), turned the white walls dark beige, which the owner refused on 2026-12-17: the walls keep theirs. */
  var GI_ENV = +(debugParams.get('giEnv') || 0.5), GI_LIFT = +(debugParams.get('giLift') || 1), GI_KEY = +(debugParams.get('giKey') || 0.35), GI_EX = +(debugParams.get('giEx') || 1), GI_SAT = +(debugParams.get('giSat') || 0.35);
  function giSetup(buf) {
    var g = MESH.gi, nx = g.n[0], ny = g.n[1], nz = g.n[2], src = new Uint8Array(buf, g.off, nx * ny * nz * 18);
    // an atlas of x-z slices, one tile per direction and height, laid out in a square (phones cap a texture
    // at 4096 px), each tile with its edge cells repeated round it so the texture's own smoothing never mixes
    // two tiles; heights are blended in the shader
    var tw = nx + 2, th = nz + 2, nT = 6 * ny, C = Math.ceil(Math.sqrt(nT * th / tw)), W = C * tw, H = Math.ceil(nT / C) * th;
    var px = new Uint8Array(W * H * 3);
    for (var t0 = 0; t0 < nT; t0++) for (var r = 0; r < th; r++) for (var c = 0; c < tw; c++) {
      var k = Math.min(nz - 1, Math.max(0, r - 1)), i = Math.min(nx - 1, Math.max(0, c - 1)), from = ((t0 * nz + k) * nx + i) * 3;
      var to = ((Math.floor(t0 / C) * th + r) * W + (t0 % C) * tw + c) * 3;
      px[to] = src[from]; px[to + 1] = src[from + 1]; px[to + 2] = src[from + 2];
    }
    giU.a.value.set(C, W, H);
    var t = new THREE.DataTexture(px, W, H, THREE.RGBFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
    giU.tex.value = t; giU.s.value = g.s / 1000; giU.n.value.set(nx, ny, nz);
    giU.o.value.set(g.o[0] / 1000 - CX, g.o[1] / 1000, g.o[2] / 1000 + CY);
  }
  var GI_VERT = ['vec4 giW4 = vec4(transformed, 1.0);', '#ifdef USE_INSTANCING', 'giW4 = instanceMatrix * giW4;', '#endif', 'vGiW = (modelMatrix * giW4).xyz;'].join('\n');
  var GI_FRAG = [
    'uniform sampler2D giTex; uniform vec3 giO; uniform float giS; uniform vec3 giN; uniform vec3 giA; uniform float giK; uniform float giE; varying vec3 vGiW;',
    'vec2 giUV(float t, vec2 xz) { float tw = giN.x + 2.0, th = giN.z + 2.0, col = mod(t, giA.x), row = floor(t / giA.x);',
    '  return vec2((col * tw + 1.5 + xz.x) / giA.y, (row * th + 1.5 + xz.y) / giA.z); }',
    'vec3 giAt(float d, vec3 g) {', // one direction, trilinear: the texture blends x and z, the heights are mixed here
    '  float j = clamp(g.y, 0.0, giN.y - 1.0), j0 = floor(j), j1 = min(j0 + 1.0, giN.y - 1.0);',
    '  vec2 xz = clamp(g.xz, vec2(0.0), giN.xz - 1.0);',
    '  vec3 a = texture2D(giTex, giUV(d * giN.y + j0, xz)).rgb, b = texture2D(giTex, giUV(d * giN.y + j1, xz)).rgb;',
    '  vec3 c = mix(a, b, j - j0); return c * c;', // stored as the square root
    '}',
    'vec3 giLight(vec3 p, vec3 n) {',
    '  vec3 g = (p + n * 0.2 - giO) / giS, w = n * n;',
    '  vec3 c = w.x * giAt(n.x > 0.0 ? 0.0 : 1.0, g) + w.y * giAt(n.y > 0.0 ? 2.0 : 3.0, g) + w.z * giAt(n.z > 0.0 ? 4.0 : 5.0, g);',
    '  return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, ' + GI_SAT.toFixed(2) + ');', // part of the bounce's colour, as in the room picture (PROBE_SAT): in full it yellowed white walls
    '}'].join('\n');
  function giPatch() { // every lit material in the scene, once; materials made later are picked up on the next round
    scene.traverse(function (o) {
      var m = o.material; if (!o.isMesh || !m || Array.isArray(m) || !m.isMeshStandardMaterial || giDone.has(m)) return;
      giDone.add(m);
      var prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
      m.onBeforeCompile = function (sh, r) {
        if (prev) prev.call(this, sh, r);
        if (sh.vertexShader.indexOf('#include <project_vertex>') < 0 || sh.fragmentShader.indexOf('#include <lights_fragment_maps>') < 0) return; // a shader of its own: left as it is
        sh.uniforms.giTex = giU.tex; sh.uniforms.giO = giU.o; sh.uniforms.giS = giU.s; sh.uniforms.giN = giU.n; sh.uniforms.giA = giU.a; sh.uniforms.giK = giU.k; sh.uniforms.giE = giU.e;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGiW;').replace('#include <project_vertex>', '#include <project_vertex>\n' + GI_VERT);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GI_FRAG)
          .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nif (giK > 0.0) irradiance += PI * giK * giLight(vGiW, inverseTransformDirection(normal, viewMatrix));\n#if defined(RE_IndirectDiffuse) && defined(USE_ENVMAP)\niblIrradiance *= giE;\n#endif');
      };
      m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|gi'; };
      m.needsUpdate = true;
    });
  }
  function updateGI(dt) {
    var on = !!giU.tex.value && S.walk && !S.night;
    giU.k.value = on ? GI_K * (1 - outAmt) : 0; // a room's light: outdoors, on top of the sun and the sky, it burnt the paving and the facade (2026-12-24)
    giU.e.value = on ? GI_ENV + (1 - GI_ENV) * outAmt : 1;
    if (on && ((giT -= dt || 0) <= 0)) { giT = 2; giPatch(); }
  }
  function auditFloorZones() {
    var out = { levels: [], checked: 0, bad: [] };
    if (!MESH) return out;
    var Z = floorZoneMask(), canvas = Z.mask.image, n = Z.size;
    var pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    var bounds = Z.bounds, d = bounds.z / n;
    D.levels.forEach(function (L, level) {
      var rooms = L.rooms.filter(function (r) { return ZONE_FLOOR[r.type] && r.poly && r.poly.length; });
      var checked = 0;
      function wet(x, y) { return rooms.some(function (r) { return inPoly(x, y, r.poly); }); }
      for (var j = 2; j < n; j += 4) for (var i = 2; i < n; i += 4) {
        var x = CX + bounds.x + (i + 0.5) * d, y = CY - bounds.y - (j + 0.5) * d;
        var expected = wet(x, y);
        if (wet(x - d, y) !== expected || wet(x + d, y) !== expected ||
            wet(x, y - d) !== expected || wet(x, y + d) !== expected) continue;
        var px = i + level % Z.cols * n, py = j + Math.floor(level / Z.cols) * n;
        var actual = pixels[(py * canvas.width + px) * 4 + 3] >= 128;
        if (actual !== expected && out.bad.length < 20) out.bad.push({ level: L.name, x: x, y: y });
        checked++;
      }
      out.levels.push({ name: L.name, checked: checked });
      out.checked += checked;
    });
    return out;
  }

  // Ceiling fixtures and cove, built once after the model loads.
  var ceilGroup = new THREE.Group(), spots = [], bandLights = [], spotMesh = null, coveGroup = new THREE.Group();
  ceilGroup.add(coveGroup); scene.add(ceilGroup);
  /* Wall washers (the gallery look): along every solid wall that meets a ceiling, a downlight
     35 cm off the wall about every 1.3 m, each throwing its arc of light on the wall below: bright
     just under the ceiling, a curved upper edge, fading towards the floor. The arcs are one merged
     additive mesh (one draw call); the light shape is computed, not a picture. Faint by day,
     full at night. Grid downlights within 70 cm of a washer go, so the ceiling stays orderly. */
  var washMat = null, washMesh = null, washCount = 0;
  function washTexture() {
    var Wm = 1.3, Hm = 5.0, nw = 128, nh = 400, cv = document.createElement('canvas'); cv.width = nw; cv.height = nh;
    var x2 = cv.getContext('2d'), img = x2.createImageData(nw, nh), dW = 0.35, cIn = Math.cos(16 * Math.PI / 180), cOut = Math.cos(40 * Math.PI / 180), vals = [], peak = 0;
    for (var j = 0; j < nh; j++) for (var i = 0; i < nw; i++) {
      var x = ((i + 0.5) / nw - 0.5) * Wm, y = (j + 0.5) / nh * Hm + 0.02, r = Math.sqrt(x * x + y * y + dW * dW), ct = y / r;
      var cone = Math.min(1, Math.max(0, (ct - cOut) / (cIn - cOut))); cone = cone * cone * (3 - 2 * cone); // the beam's curved upper edge
      var hw = 0.16 + 0.34 * Math.min(1, y / 1.3), lat = Math.exp(-x * x / (hw * hw) * 1.4); // the arc widens as it falls
      var v = cone * lat * (1 - Math.exp(-y / 0.22)) * Math.exp(-y / 1.9) + 0.05 * Math.exp(-y * 3) * Math.exp(-x * x * 8); // brightest ~0.5 m down, a long soft fade
      v *= Math.min(1, (0.5 * Wm - Math.abs(x)) / 0.12); // soft side edges
      vals.push(v); peak = Math.max(peak, v);
    }
    for (var k = 0; k < vals.length; k++) { var a = Math.pow(vals[k] / peak, 1.05); img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = Math.round(255 * a); img.data[k * 4 + 3] = 255; }
    x2.putImageData(img, 0, 0);
    var tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping; return tx;
  }
  function buildWashers(segs) {
    var walls = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material !== glassMat && !o.material.transparent && o.material.side !== THREE.BackSide) walls.push(o); }); });
    var rc = new THREE.Raycaster(), o = new THREE.Vector3(), dirV = new THREE.Vector3(), d = new THREE.Vector3(), Wm = 1.3, Hm = 5.0; // must match washTexture
    var pos = [], uv = [], idx = [], made = [];
    function solidAt(px, pz, n, y) { // the wall face is right there (not a door, window or opening)
      o.set(px + n.x * 0.6, y, pz + n.z * 0.6); dirV.set(-n.x, 0, -n.z); rc.set(o, dirV); rc.near = 0; rc.far = 0.75;
      var h = rc.intersectObjects(walls, false)[0]; return h && Math.abs(h.distance - 0.6) < 0.05;
    }
    segs.forEach(function (s) {
      var len = s.a.distanceTo(s.b); if (len < 0.9) return;
      d.subVectors(s.b, s.a).normalize();
      var L = levelAt(s.y - 2.3), fy = L.elevation + (L._slabTop || 0), li = D.levels.indexOf(L), H = Math.min(Hm, s.y - fy - 0.01); // down to the floor
      var nW = Math.max(1, Math.round((len - 0.4) / 1.3)), step = len / nW;
      for (var k = 0; k < nW; k++) {
        var tt = (k + 0.5) * step, wx = s.a.x + d.x * tt, wz = s.a.z + d.z * tt;
        if (made.some(function (m) { return m.level === li && (m.x - wx) * (m.x - wx) + (m.z - wz) * (m.z - wz) < 0.8; })) continue; // a face split in two
        var ok = [0.5, 1.3, 2.0].every(function (hh) { return [-0.4, 0, 0.4].every(function (off) { return solidAt(wx + d.x * off, wz + d.z * off, s.n, fy + hh); }); });
        if (!ok) continue;
        made.push({ x: wx, z: wz, level: li, p: new THREE.Vector3(wx + s.n.x * 0.35, s.y - 0.012, wz + s.n.z * 0.35), wash: true });
        var b0 = pos.length / 3, ex = wx + s.n.x * 0.004, ez = wz + s.n.z * 0.004, top = s.y - 0.01, vb = H / Hm;
        [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]].forEach(function (q) {
          pos.push(ex + d.x * q[0] * Wm, top - q[1] * H, ez + d.z * q[0] * Wm);
          uv.push(q[0] + 0.5, 1 - q[1] * vb);
        });
        idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
      }
    });
    washCount = made.length;
    if (!made.length) return;
    // the grid downlights near a washer give way to it
    for (var i = spots.length - 1; i >= 0; i--) { var sp = spots[i]; if (suspendedCeilings.some(function (c) { return c.mesh === sp.ceiling; })) continue; /* a dropped ceiling keeps its own light */ if (made.some(function (m) { return m.level === sp.level && Math.hypot(m.p.x - sp.p.x, m.p.z - sp.p.z) < 0.7; })) spots.splice(i, 1); }
    made.forEach(function (m) { spots.push({ p: m.p, level: m.level, wash: true }); });
    buildSpotFixtures();
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    // flipY canvas: v = 1 is the top row (just under the ceiling)
    washMat = new THREE.MeshBasicMaterial({ map: washTexture(), color: 0xFFCF96, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [cutPlane], polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    washMesh = new THREE.Mesh(g, washMat); washMesh.renderOrder = 2; washMesh.frustumCulled = false;
    ceilGroup.add(washMesh);
  }
  var ledMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xFFD9A8, emissiveIntensity: 0.4, clippingPlanes: [cutPlane] });
  var glowMat = new THREE.MeshBasicMaterial({ color: 0xFFC98A, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: [cutPlane] });
  var trackMat = new THREE.MeshStandardMaterial({ color: 0x15161A, roughness: 0.45, metalness: 0.2, clippingPlanes: [cutPlane] }), ceilingTracks = 0;
  function coveWashTexture() { // a wall wash: bright under the ceiling, gone 75 cm down (its own name: as a second washTexture it replaced the washers' arcs, which then showed as hard stripes on the walls, user 2026-12-05)
    var c = document.createElement('canvas'); c.width = 4; c.height = 128;
    var x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  }
  /* Skirting: a 9 cm painted board along the bottom edge of each interior wall face that
     stands on a level's floor (door openings break the wall faces, so boards stop there). */

  /* ---------- walls and ceilings: architectural trim ----------
     From the exported wall faces (grouped by plane, so openings are known exactly):
     - classic scheme: panel mouldings (lower and upper panels with a chair rail) on the walls of
       living rooms, majlis, dining and bedrooms, and a cove cornice where walls meet ceilings;
     - contemporary schemes: a 15 mm shadow-gap reveal at the top of the walls instead;
     - 'as modelled': none. Trim is painted in the wall colour, a little glossier. */
  var trimGroup = new THREE.Group(), trimMat = new THREE.MeshStandardMaterial({ color: 0xEFE9DF, roughness: 0.5, clippingPlanes: [cutPlane] });
  var gapMat = new THREE.MeshStandardMaterial({ color: 0x8C8379, roughness: 0.9, clippingPlanes: [cutPlane] }), trimParts = {};
  scene.add(trimGroup);
  function applyTrim(sc) {
    if (typeof sc.wall === 'string') trimMat.color.set(sc.wall).offsetHSL(0, 0, 0.02);
    if (trimParts.panels) trimParts.panels.visible = sc.id === 'classic';
    if (trimParts.cornice) trimParts.cornice.visible = sc.id === 'classic';
    if (trimParts.gap) trimParts.gap.visible = !gapDrawn && (sc.id === 'warm' || sc.id === 'calm') && S.ceil !== 'revit'; // not a Revit detail: the original ceiling has none (diba, 2026-12-19)
    if (trimParts.ceilFrame) trimParts.ceilFrame.visible = sc.id === 'classic';
  }
  var corniceGeo = null;
  function corniceGeometry() { // cavetto cornice: 115 x 115 mm, length 1 along x, out of the wall +z, top at y = 0
    if (corniceGeo) return corniceGeo;
    var sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(0.115, 0); sh.lineTo(0.115, -0.012); sh.lineTo(0.1, -0.012);
    sh.absarc(0.1, -0.1, 0.088, Math.PI / 2, Math.PI, false);
    sh.lineTo(0.012, -0.115); sh.lineTo(0, -0.115); sh.closePath();
    var g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 10 });
    g.rotateY(-Math.PI / 2); g.translate(0.5, 0, 0); g.computeVertexNormals();
    return (corniceGeo = g);
  }
  function buildTrim() {
    if (!meshGroups.wall) return;
    var planes = {}, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
    meshGroups.wall.traverse(function (mesh) { // interior wall faces grouped by plane
      if (!mesh.isMesh || mesh.material.side === THREE.BackSide) return;
      var g = mesh.geometry, idx = g.index ? g.index.array : null, pos = g.attributes.position, cnt = idx ? idx.length : pos.count;
      for (var t = 0; t < cnt; t += 3) {
        var vs = [0, 1, 2].map(function (i) { return new THREE.Vector3().fromBufferAttribute(pos, idx ? idx[t + i] : t + i).applyMatrix4(mesh.matrixWorld); });
        n.crossVectors(e1.subVectors(vs[1], vs[0]), e2.subVectors(vs[2], vs[0]));
        var ar = n.length(); if (ar < 1e-6) continue; n.divideScalar(ar);
        if (Math.abs(n.y) > 0.05) continue;
        n.y = 0; n.normalize();
        var d = n.x * vs[0].x + n.z * vs[0].z, key = Math.round(Math.atan2(n.z, n.x) * 100) + '|' + Math.round(d * 50);
        var pl = planes[key] || (planes[key] = { n: n.clone(), d: d, tan: new THREE.Vector3(-n.z, 0, n.x), tris: [] });
        pl.tris.push(vs.map(function (v) { return [v.x * pl.tan.x + v.z * pl.tan.z, v.y]; }));
      }
    });
    function covered(pl, t, y) { // is (t, y) on a wall face of this plane (not in an opening)?
      for (var i = 0; i < pl.tris.length; i++) {
        var a = pl.tris[i][0], b = pl.tris[i][1], c = pl.tris[i][2];
        var d1 = (t - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]), d2 = (t - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (y - c[1]), d3 = (t - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1]);
        var neg = d1 < -1e-7 || d2 < -1e-7 || d3 < -1e-7, pos = d1 > 1e-7 || d2 > 1e-7 || d3 > 1e-7;
        if (!(neg && pos)) return true;
      }
      return false;
    }
    function rectFree(pl, t0, t1, y0, y1) {
      for (var i = 0; i <= 4; i++) for (var j = 0; j <= 4; j++) if (!covered(pl, t0 + (t1 - t0) * (0.02 + 0.96 * i / 4), y0 + (y1 - y0) * (0.02 + 0.96 * j / 4))) return false;
      return true;
    }
    var ceils = []; if (meshGroups.ceil) meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceils.push(o); });
    var rc = new THREE.Raycaster(), upV = new THREE.Vector3(0, 1, 0);
    var bars = [], gaps = [], corn = [], ROOMS = { living: 1, majlis: 1, bedroom: 1, dining: 1 }, NOT = { wet: 1, service: 1 };
    function faces(pl, t, fy) { // the room in front of a point of the wall
      var x = pl.n.x * pl.d + pl.tan.x * t + pl.n.x * 0.35, z = pl.n.z * pl.d + pl.tan.z * t + pl.n.z * 0.35;
      return roomTypeAt(x, fy + 0.2, z);
    }
    Object.keys(planes).forEach(function (k) {
      var pl = planes[k], floors = {};
      // runs along the floor: bottom edges of the faces, per floor level
      pl.tris.forEach(function (tr) {
        var ymin = Math.min(tr[0][1], tr[1][1], tr[2][1]), low = tr.filter(function (v) { return v[1] - ymin < 0.004; });
        if (low.length !== 2) return;
        var L = levelAt(ymin + 0.05), fy = L.elevation + (L._slabTop || 0);
        if (Math.abs(ymin - fy) > 0.04) return;
        (floors[fy.toFixed(2)] = floors[fy.toFixed(2)] || []).push([Math.min(low[0][0], low[1][0]), Math.max(low[0][0], low[1][0])]);
      });
      Object.keys(floors).forEach(function (fk) {
        var fy = +fk, runs = floors[fk].sort(function (a, b) { return a[0] - b[0]; }), merged = [];
        runs.forEach(function (r) { var l = merged[merged.length - 1]; if (l && r[0] <= l[1] + 0.02) l[1] = Math.max(l[1], r[1]); else merged.push([r[0], r[1]]); });
        merged.forEach(function (r) {
          var len = r[1] - r[0]; if (len < 0.6) return;
          var tm = (r[0] + r[1]) / 2, mid = new THREE.Vector3(pl.n.x * pl.d + pl.tan.x * tm, fy, pl.n.z * pl.d + pl.tan.z * tm);
          var probe = mid.clone().addScaledVector(pl.n, 0.35), type = roomTypeAt(probe.x, fy + 0.2, probe.z);
          if (NOT[type]) return;
          rc.set(new THREE.Vector3(probe.x, fy + 1.6, probe.z), upV); rc.near = 0; rc.far = 6;
          var hit = rc.intersectObjects(ceils, false)[0], H = hit ? hit.point.y - fy : null;
          if (H != null && H > 2.2) {
            // cornice / shadow gap along the top of the run (where the wall really reaches the ceiling)
            var t = r[0];
            while (t < r[1] - 0.05) {
              var t2 = Math.min(r[1], t + 0.5);
              if (covered(pl, (t + t2) / 2, fy + H - 0.05) && !NOT[faces(pl, (t + t2) / 2, fy)]) corn.push({ pl: pl, t0: t, t1: t2, y: fy + H });
              t = t2;
            }
          }
          if (!ROOMS[type] || len < 1.2 || H == null || H < 2.4) return;
          // panel mouldings: lower panels, chair rail at 0.9 m, upper panels
          var top = Math.min(H - 0.35, 3.3), np = Math.max(1, Math.round((len - 0.3) / 1.05)), pw = (len - 0.3 - (np - 1) * 0.15) / np;
          if (pw < 0.45) return;
          for (var i = 0; i < np; i++) {
            var a = r[0] + 0.15 + i * (pw + 0.15), b2 = a + pw;
            [[0.2, 0.78], [1.02, top]].forEach(function (yy) {
              if (yy[1] - yy[0] < 0.3 || !ROOMS[faces(pl, (a + b2) / 2, fy)] || !rectFree(pl, a, b2, fy + yy[0], fy + yy[1])) return;
              bars.push({ pl: pl, t0: a, t1: b2, y0: fy + yy[0], y1: fy + yy[1] });
            });
          }
          for (var t3 = r[0]; t3 < r[1] - 0.05; t3 += 0.5) { // chair rail, broken at openings
            var t4 = Math.min(r[1], t3 + 0.5);
            if (covered(pl, (t3 + t4) / 2, fy + 0.9) && ROOMS[faces(pl, (t3 + t4) / 2, fy)]) gaps.push({ pl: pl, t0: t3, t1: t4, y: fy + 0.9, rail: true });
          }
        });
      });
    });
    var M = new THREE.Matrix4(), R = new THREE.Matrix4(), S3 = new THREE.Matrix4(), box = new THREE.BoxGeometry(1, 1, 1);
    function place(mesh, i, pl, t, y, along, h, dep, off) {
      var x = pl.n.x * pl.d + pl.tan.x * t + pl.n.x * off, z = pl.n.z * pl.d + pl.tan.z * t + pl.n.z * off;
      R.makeRotationY(Math.atan2(pl.n.x, pl.n.z)); // local z -> wall normal, local x -> along the wall
      mesh.setMatrixAt(i, M.makeTranslation(x, y, z).multiply(R).multiply(S3.makeScale(along, h, dep)));
    }
    // panel frames: a flat 30 mm band with a raised 14 mm bead on it
    bars.length = 0; gaps.length = 0; // wall panels and chair rails: not wanted
    var rails = gaps.filter(function (g) { return g.rail; }), nb = bars.length * 4 + rails.length;
    if (nb) {
      var flat = new THREE.InstancedMesh(box, trimMat, nb), bead = new THREE.InstancedMesh(box, trimMat, nb), k = 0;
      bars.forEach(function (b) {
        var w = b.t1 - b.t0, h = b.y1 - b.y0, tc = (b.t0 + b.t1) / 2, yc = (b.y0 + b.y1) / 2;
        [[tc, b.y0, w, 0.03], [tc, b.y1, w, 0.03], [b.t0, yc, 0.03, h], [b.t1, yc, 0.03, h]].forEach(function (q) {
          var horiz = q[3] === 0.03 && q[2] !== 0.03;
          place(flat, k, b.pl, q[0], q[1], horiz ? q[2] + 0.03 : 0.03, horiz ? 0.03 : q[3] + 0.03, 0.008, 0.004);
          place(bead, k, b.pl, q[0], q[1], horiz ? q[2] + 0.014 : 0.014, horiz ? 0.014 : q[3] + 0.014, 0.018, 0.009);
          k++;
        });
      });
      rails.forEach(function (g) {
        place(flat, k, g.pl, (g.t0 + g.t1) / 2, g.y, g.t1 - g.t0, 0.06, 0.012, 0.006);
        place(bead, k, g.pl, (g.t0 + g.t1) / 2, g.y + 0.01, g.t1 - g.t0, 0.025, 0.024, 0.012); k++;
      });
      [flat, bead].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; });
      trimParts.panels = new THREE.Group(); trimParts.panels.add(flat, bead); trimGroup.add(trimParts.panels);
    }
    if (corn.length) {
      var gm = new THREE.InstancedMesh(box, gapMat, corn.length); // the shadow-gap reveal only (no cornice)
      corn.forEach(function (c, i) { place(gm, i, c.pl, (c.t0 + c.t1) / 2, c.y - 0.009, c.t1 - c.t0 + 0.002, 0.016, 0.006, 0.002); }); // 5 mm proud and 1 mm under the ceiling: flush, it flickered with the wall and the ceiling as a dotted line from across a room
      trimParts.gap = gm; trimGroup.add(gm);
    }
    applyTrim(SCHEMES.filter(function (x) { return x.id === S.finish; })[0] || SCHEMES[0]);
  }

  /* Chandeliers over dining tables and the coffee tables of living rooms and majlis: tiered
     brass rings with a warm LED ring (round / square tables) or a linear brass bar (long dining
     tables), bigger in double-height spaces. In the classic scheme a double moulded frame on the
     ceiling surrounds them. At night the nearest ones become real lights. */
  var chandGroup = new THREE.Group(), chandSpots = [];
  scene.add(chandGroup);
  function buildChandeliers() {
    var ceils = []; if (meshGroups.ceil) meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceils.push(o); });
    if (!ceils.length) return;
    var rc = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), brass = M().metal, placed = [], frames = [];
    function ceilAt(x, y, z) { rc.set(new THREE.Vector3(x, y, z), up); rc.near = 0; rc.far = 7; var h = rc.intersectObjects(ceils, false)[0]; return h ? h.point.y : null; }
    function rod(C, x, y, z, top, r) { var h = top - y; if (h <= 0.01) return; var m = new THREE.Mesh(new THREE.CylinderGeometry(r || 0.0018, r || 0.0018, h, 6), brass); m.position.set(x, y + h / 2, z); C.add(m); }
    realGroup.children.forEach(function (G) {
      var k = G.userData.kind, room = G.userData.room, tb = G.userData.table;
      if (!tb || !(k === 'dining' || (k === 'table' && (room === 'living' || room === 'majlis')))) return;
      var r = tb.rect, du = r.u1 - r.u0, dv = r.v1 - r.v0, lo = Math.max(du, dv), sh = Math.min(du, dv);
      if (k === 'table' && (lo < 0.7 || tb.topH >= 0.62)) return; // pendants only over coffee or dining tables
      G.updateMatrix && G.matrixAutoUpdate && G.updateMatrix();
      var base = G.matrix.elements[13], cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
      var w = new THREE.Vector3(cu, tb.topH, cv).applyMatrix4(G.matrix);
      if (placed.some(function (q) { return Math.hypot(q.x - w.x, q.z - w.z) < 1.6 && Math.abs(q.y - w.y) < 1; })) return;
      var cy = ceilAt(w.x, w.y + 0.1, w.z); if (cy == null) return;
      var H = cy - base; if (H < 2.5) return;
      placed.push(w.clone());
      var A = new THREE.Vector3(G.matrix.elements[0], 0, G.matrix.elements[2]).normalize(), Cv = new THREE.Vector3(G.matrix.elements[8], 0, G.matrix.elements[10]).normalize();
      var scl = H > 4.2 ? 1.5 : 1, bottom = base + (k === 'dining' ? (H > 4.2 ? 2.4 : Math.max(tb.topH + 1.2, Math.min(2.4, H - 0.7))) : Math.min(Math.max(2.25, H - 1.0), 3.3)); // a double-height dining room: the pendant hangs at 2.40 m, not at eye level (user, 2026-12-05); otherwise level with the door heads or higher: 70 cm under the ceiling, at most 2.40 m (1.65 m, then 1.95 m, still hung across the room, user 2026-12-06)
      bottom = Math.min(bottom, cy - 0.45);
      var C = new THREE.Group(); C.position.set(w.x, bottom, w.z); chandGroup.add(C);
      var top = cy - bottom, longDir = du >= dv ? A : Cv;
      if (k === 'dining' && lo / sh > 1.4) { // linear pendant along the table
        var L = Math.min(2.2, lo * 0.62); C.rotation.y = Math.atan2(-longDir.z, longDir.x);
        var bar = new THREE.Mesh(rboxGeo(L, 0.045, 0.075, 0.012), brass); bar.position.y = 0.025; C.add(bar);
        var dif = new THREE.Mesh(rboxGeo(L - 0.03, 0.01, 0.05, 0.004), ledMat); dif.position.y = -0.0; C.add(dif);
        [-1, 1].forEach(function (sg) { rod(C, sg * (L / 2 - 0.12), 0.05, 0, top); var cp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20), brass); cp.position.set(sg * (L / 2 - 0.12), top - 0.01, 0); C.add(cp); });
      } else { // tiered rings
        var R = Math.min(0.7, Math.max(0.35, sh * 0.42)) * scl;
        [[R, 0], [R * 0.72, 0.17 * scl], [R * 0.46, 0.32 * scl]].forEach(function (t, ti) {
          var ring = new THREE.Mesh(new THREE.TorusGeometry(t[0], 0.014 * scl, 10, 72), brass); ring.rotation.x = Math.PI / 2; ring.position.y = t[1]; C.add(ring);
          var lit = new THREE.Mesh(new THREE.TorusGeometry(t[0] - 0.002, 0.009 * scl, 8, 72), ledMat); lit.rotation.x = Math.PI / 2; lit.position.y = t[1] - 0.013 * scl; C.add(lit);
          for (var i = 0; i < 3; i++) { var a = i * 2 * Math.PI / 3 + ti * 0.7; rod(C, Math.cos(a) * t[0], t[1] + 0.012, Math.sin(a) * t[0], top); }
        });
        var cp = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scl, 0.12 * scl, 0.025, 32), brass); cp.position.y = top - 0.012; C.add(cp);
      }
      C.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
      chandSpots.push({ p: new THREE.Vector3(w.x, bottom - 0.1, w.z), level: D.levels.indexOf(levelAt(base + 0.1)), chand: true });
      // classic ceiling frame: only where the ceiling is flat over the whole frame
      var fw = k === 'dining' ? du + 1.0 : Math.min(3.6, Math.max(2.4, du + 1.6)), fd = k === 'dining' ? dv + 1.0 : Math.min(3.6, Math.max(2.4, dv + 1.6));
      var flat = [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(function (c) {
        var q = w.clone().addScaledVector(A, c[0] * fw / 2).addScaledVector(Cv, c[1] * fd / 2), y2 = ceilAt(q.x, w.y + 0.1, q.z);
        return y2 != null && Math.abs(y2 - cy) < 0.03;
      });
      var rad = Math.hypot(fw, fd) / 2, clash = frames.some(function (f) { return Math.abs(f.c.y - cy) < 0.1 && Math.hypot(f.c.x - w.x, f.c.z - w.z) < rad + Math.hypot(f.w, f.d) / 2 - 0.3; });
      if (flat && !clash) frames.push({ c: new THREE.Vector3(w.x, cy, w.z), A: A, Cv: Cv, w: fw, d: fd });
    });
    if (frames.length) {
      var box = new THREE.BoxGeometry(1, 1, 1), n = frames.length * 16, flatM = new THREE.InstancedMesh(box, trimMat, n), beadM = new THREE.InstancedMesh(box, trimMat, n);
      var Mx = new THREE.Matrix4(), Bs = new THREE.Matrix4(), Sx = new THREE.Matrix4(), i = 0, upV = new THREE.Vector3(0, 1, 0);
      frames.forEach(function (f) {
        Bs.makeBasis(f.A, upV, f.Cv);
        [0, 0.12].forEach(function (inset) {
          var fw2 = f.w - 2 * inset, fd2 = f.d - 2 * inset;
          [[0, -fd2 / 2, fw2, 0], [0, fd2 / 2, fw2, 0], [-fw2 / 2, 0, fd2, 1], [fw2 / 2, 0, fd2, 1]].forEach(function (b) {
            var pos = f.c.clone().addScaledVector(f.A, b[0]).addScaledVector(f.Cv, b[1]);
            [[flatM, 0.06, 0.008], [beadM, 0.025, 0.02]].forEach(function (pt) {
              var sx = b[3] ? pt[1] : b[2] + pt[1], sz = b[3] ? b[2] + pt[1] : pt[1];
              Mx.makeTranslation(pos.x, f.c.y - pt[2] / 2 - 0.001, pos.z).multiply(Bs).multiply(Sx.makeScale(sx, pt[2], sz));
              pt[0].setMatrixAt(i, Mx);
            });
            i++;
          });
        });
      });
      trimParts.ceilFrame = new THREE.Group(); trimParts.ceilFrame.add(flatM, beadM); trimGroup.add(trimParts.ceilFrame);
      trimParts.ceilFrame.visible = S.finish === 'classic';
    }
    applyCeiling();
  }

  /* Bathrooms: sanitary ware in glossy white vitreous china and fittings in chrome (split by room
     in furnParts), and real mirrors: a reflector over each mirror's glass, rendered only in walk
     mode. */
  var mirrorGroup = new THREE.Group(), kitchenGroup = new THREE.Group(), mirrorFrames = [];
  scene.add(mirrorGroup, kitchenGroup);
  var WET_MIRROR = { wet: 1 };
  /* Only the nearest mirror in front of the visitor renders its live reflection (see frame); the
     others were hidden, and the Revit glass behind them showed as a pale see-through panel (user,
     2026-12-06). Each mirror keeps a polished stand-in just behind it, lit by the environment, so
     every mirror reads as a mirror and the live one appears over it. */
  var mirrorBacks = new THREE.Group(), mirrorBackMat = new THREE.MeshStandardMaterial({ color: 0xB9BCBE, metalness: 1, roughness: 0.06, envMapIntensity: 1, clippingPlanes: [cutPlane] });
  scene.add(mirrorBacks);
  /* A mirror's own Revit frame (4067: a wide wood frame with four round caps over the double basins, a stepped
     wood moulding round the single ones upstairs) leaves with everything idless standing on it (14 cm round it,
     10 cm below), and the mirror gets the slim brass frame of the taps instead (the owner, 2026-12-18: modern
     and of a piece with the house). With draw, the brass frame is drawn here; mirrorOver draws its own. */
  var MIRROR_BRASS = typeof location === 'undefined' || !/[?&]mirrorFrame=0(&|$)/.test(location.search); // ?mirrorFrame=0 keeps Revit's frames
  function mirrorBrassFrame(mir, w, h, F, draw) {
    if (!MIRROR_BRASS || !meshGroups.furn) return 0;
    var R = new THREE.Vector3(1, 0, 0).applyQuaternion(mir.quaternion), fbx = new THREE.Box3(), bkFurn = [];
    [-1, 1].forEach(function (su) { [-h / 2 - 0.1, h / 2 + 0.14].forEach(function (dv) { [-0.05, 0.1].forEach(function (sz) {
      fbx.expandByPoint(mir.position.clone().addScaledVector(R, su * (w / 2 + 0.14)).add(new THREE.Vector3(0, dv, 0)).addScaledVector(F, sz));
    }); }); });
    meshGroups.furn.traverse(function (o) { if (o.isMesh && o.userData.bk) bkFurn.push(o); });
    var gone = dropTrisIn(fbx, bkFurn);
    if (!gone) return 0;
    mirrorFrames.push({ at: [+mir.position.x.toFixed(2), +mir.position.y.toFixed(2), +mir.position.z.toFixed(2)], w: +w.toFixed(2), h: +h.toFixed(2), dropped: gone });
    if (draw) {
      var brass = rmat('brassD', 0.5, '#B89C70', 0.4, null, 1, 1);
      [[0, h / 2 + 0.008, w + 0.032, 0.016], [0, -h / 2 - 0.008, w + 0.032, 0.016], [-w / 2 - 0.008, 0, 0.016, h], [w / 2 + 0.008, 0, 0.016, h]].forEach(function (q) {
        var fb = new THREE.Mesh(new THREE.BoxGeometry(q[2], q[3], 0.014), brass); fb.position.copy(mir.position); fb.quaternion.copy(mir.quaternion); fb.translateX(q[0]); fb.translateY(q[1]); realGroup.add(fb);
      });
    }
    return gone;
  }
  /* A television that is switched off is dark glass, not a black hole (the owner, 2026-12-24): every screen
     (Revit's own, the built one) gets one straight pane in a thin frame, over its uneven edges. The room is
     drawn into the nearest one only, small, slightly soft, some 15 times a second and only when the view moved; the others, phones
     and slow computers show a plain soft sheen. */
  var TV_REACH = 6.5, tvPanes = [], tvEye = new THREE.Vector3(), tvDir = new THREE.Vector3();
  var TV_SHADER = {
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, live: { value: 0 }, dim: { value: 1 }, px: { value: new THREE.Vector2(0.002, 0.003) } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vP; varying vec3 vW; varying vec3 vN; varying vec2 vQ;\n' +
      'void main() { vQ = uv; vP = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float live; uniform float dim; uniform vec2 px; varying vec4 vP; varying vec3 vW; varying vec3 vN; varying vec2 vQ;\n' +
      'void main() { vec3 v = normalize(cameraPosition - vW), n = normalize(vN); float c = clamp(dot(v, n), 0.0, 1.0);\n' +
      ' float f = 0.13 + 0.6 * pow(1.0 - c, 4.0);\n' + // panel glass: faint head on, strong along it
      ' vec3 r = reflect(-v, n); vec3 sheen = vec3(0.52, 0.51, 0.49) * dim * smoothstep(-0.5, 0.6, r.y + 0.25 * (vQ.y - 0.5));\n' +
      ' vec3 room = sheen;\n' + // windows and lamps stand out, walls stay deep: a picture has lost how much brighter they are
      ' if (live > 0.003) { vec2 q = vP.xy / vP.w; vec3 a = texture2D(tDiffuse, q).rgb * 0.28;\n' +
      '  a += (texture2D(tDiffuse, q + px * vec2(1.0, 0.4)).rgb + texture2D(tDiffuse, q + px * vec2(-0.4, 1.0)).rgb + texture2D(tDiffuse, q + px * vec2(-1.0, -0.4)).rgb + texture2D(tDiffuse, q + px * vec2(0.4, -1.0)).rgb) * 0.12;\n' +
      '  a += (texture2D(tDiffuse, q + px * vec2(1.6, -1.6)).rgb + texture2D(tDiffuse, q + px * vec2(1.6, 1.6)).rgb + texture2D(tDiffuse, q + px * vec2(-1.6, 1.6)).rgb + texture2D(tDiffuse, q + px * vec2(-1.6, -1.6)).rgb) * 0.06;\n' +
      '  room = mix(sheen, pow(a, vec3(1.8)), live); }\n' +
      ' gl_FragColor = vec4(vec3(0.0045, 0.005, 0.006) + room * f, 1.0);\n#include <encodings_fragment>\n}'
  };
  function tvIsScreen(m) { return !!m && !!m.color && (m === archScreenMat || /^(08090b|0c0d0f)$/.test(m.color.getHexString())); }
  function tvScreens() {
    tvPanes.forEach(function (p) { mirrorGroup.remove(p); p.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); p.material.dispose(); p.getRenderTarget().dispose(); }); tvPanes = [];
    if (!THREE.Reflector || !MESH || /[?&]tv=0(&|$)/.test(location.search)) return;
    var frameMat = new THREE.MeshStandardMaterial({ color: '#17181A', roughness: 0.38, metalness: 0.5 }), found = [];
    scene.updateMatrixWorld(true);
    scene.traverse(function (o) {
      if (!o.isMesh || Array.isArray(o.material) || !tvIsScreen(o.material)) return;
      var g = o.geometry, pos = g.attributes.position, ix = g.index ? g.index.array : null, n = ix ? ix.length : pos.count; if (n > 60000) return;
      var parts = [];
      for (var t = 0; t < n; t += 3) { // touching triangles make one set
        var tri = [0, 1, 2].map(function (k) { return new THREE.Vector3().fromBufferAttribute(pos, ix ? ix[t + k] : t + k).applyMatrix4(o.matrixWorld); });
        var part = { b: new THREE.Box3().setFromPoints(tri), tris: [tri] }, near = part.b.clone().expandByScalar(0.02);
        parts = parts.filter(function (q) { if (!q.b.intersectsBox(near)) return true; part.b.union(q.b); near.copy(part.b).expandByScalar(0.02); part.tris = q.tris.concat(part.tris); return false; });
        parts.push(part);
      }
      var top = o; while (top.parent && top.parent !== scene) top = top.parent;
      parts.forEach(function (q) { q.top = top; found.push(q); });
    });
    found.forEach(function (q) {
      var h = q.b.max.y - q.b.min.y; if (h < 0.35 || h > 1.7) return;
      // the way it runs in plan: along its two farthest corners, squared by its largest upright face
      var e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), faces = [];
      q.tris.forEach(function (t) {
        fn.crossVectors(e1.subVectors(t[1], t[0]), e2.subVectors(t[2], t[0])); var a = fn.length() / 2; if (a < 1e-6) return; fn.divideScalar(a * 2);
        if (Math.abs(fn.y) > 0.2) return; fn.y = 0; fn.normalize();
        var s = faces.find(function (x) { return Math.abs(x.n.dot(fn)) > 0.995; }); if (s) s.a += a; else faces.push({ n: fn.clone(), a: a });
      });
      faces.sort(function (a, b) { return b.a - a.a; }); if (!faces.length) return;
      var nrm = faces[0].n, al = new THREE.Vector3(nrm.z, 0, -nrm.x), a0 = 1e9, a1 = -1e9, d0 = 1e9, d1 = -1e9;
      q.tris.forEach(function (t) { t.forEach(function (v) { var a = v.dot(al), d = v.dot(nrm); a0 = Math.min(a0, a); a1 = Math.max(a1, a); d0 = Math.min(d0, d); d1 = Math.max(d1, d); }); });
      var w = a1 - a0; if (w < 0.6 || w > 3 || w < h * 1.2 || d1 - d0 > 0.16) return;
      if (faces[0].a < w * h * 0.8) return; // not a filled panel: a frame, a set with its foot
      var mid = al.clone().multiplyScalar((a0 + a1) / 2).addScaledVector(nrm, (d0 + d1) / 2); mid.y = (q.b.min.y + q.b.max.y) / 2;
      // it looks to the open side
      var open = [1, -1].map(function (sg) { var dir = nrm.clone().multiplyScalar(sg); var skin = (d1 - d0) / 2 + 0.01;
        // looking back at the set from 45 cm: a wall it hangs on is met first (a ray that starts inside the wall misses it)
        if (blockedAt(mid.clone().addScaledVector(dir, skin + 0.45), dir.clone().negate(), 0.45) < 0.45) return 0;
        return Math.min(8, blockedAt(mid.clone().addScaledVector(dir, skin), dir, 8)); });
      if (Math.max(open[0], open[1]) < 0.5) return;
      var f = nrm.clone().multiplyScalar(open[0] >= open[1] ? 1 : -1), tw = 640, th = Math.max(128, Math.round(tw * h / w));
      if (tvPanes.some(function (p) { return p.position.distanceTo(mid) < 0.3; })) return;
      var pane = new THREE.Reflector(new THREE.PlaneGeometry(w, h), { clipBias: 0.003, textureWidth: tw, textureHeight: th, shader: TV_SHADER });
      pane.position.copy(mid).addScaledVector(f, (d1 - d0) / 2 + 0.004); pane.lookAt(pane.position.clone().add(f));
      pane.userData = { screen: true, top: q.top, w: w, h: h, seen: true, seenT: 0, cam: null, pr: null, at: 0 };
      pane.material.uniforms.px.value.set(1.3 / tw, 1.3 / th);
      var ob = pane.onBeforeRender; pane.onBeforeRender = function (r, sc2, cam2) {
        var u = this.userData; if (sc2.overrideMaterial || cam2 !== camera || !u.on) return;
        var now = performance.now(), m = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, same = !!u.cam && now - u.at < 1000;
        for (var i = 0; same && i < 16; i++) same = Math.abs(m[i] - u.cam[i]) < 5e-4 && Math.abs(p[i] - u.pr[i]) < 3e-3;
        if (same || (u.cam && now - u.at < u.gap)) return; // walking: every third or fourth picture (one costs about 9 ms on the development PC)
        u.cam = m.slice(); u.pr = p.slice(); u.at = now;
        var mir = mirrorGroup.children.filter(function (x) { return !x.userData.screen && x.visible; }); // never a mirror inside it: that would redraw the mirror's own picture from here
        mir.forEach(function (x) { x.visible = false; }); ob.apply(this, arguments); mir.forEach(function (x) { x.visible = true; });
      };
      [[0, h / 2 + 0.003, w + 0.018, 0.012], [0, -h / 2 - 0.003, w + 0.018, 0.012], [-w / 2 - 0.003, 0, 0.012, h], [w / 2 + 0.003, 0, 0.012, h]].forEach(function (e) {
        var fb = new THREE.Mesh(new THREE.BoxGeometry(e[2], e[3], d1 - d0 + 0.004), frameMat); fb.position.set(e[0], e[1], -(d1 - d0) / 2 - 0.003); pane.add(fb);
      });
      mirrorGroup.add(pane); tvPanes.push(pane);
    });
    envK = -1; // the frame takes its share of the room light too
  }
  function tvLive(dt, mirrorOn) { // which screen shows the room now: the nearest one looking at the visitor and in sight; slower beside a mirror at work
    if (!tvPanes.length) return;
    var best = null, bd = TV_REACH, able = !PILOT_LOD1 && !aoBlocked;
    tvPanes.forEach(function (p) {
      var u = p.userData; p.visible = u.top.visible && (u.top !== realGroup && u.top !== meshGroups.furn || S.furn);
      u.on = false; if (!p.visible || !able) return;
      tvEye.copy(camera.position).sub(p.position); var d = tvEye.length(); if (d >= bd) return;
      if (tvEye.dot(tvDir.set(0, 0, 1).applyQuaternion(p.quaternion)) < 0.05) return;
      if ((u.seenT -= dt) <= 0) { // a wall between: asked three times a second
        u.seenT = 0.33; var dir = tvDir.copy(p.position).sub(camera.position).normalize();
        u.seen = blockedAt(camera.position, dir, d - 0.12) >= d - 0.12;
      }
      if (u.seen) { bd = d; best = p; }
    });
    tvPanes.forEach(function (p) {
      var L = p.material.uniforms.live, goal = p === best ? Math.min(1, (TV_REACH - bd) / 1.5) : 0;
      p.userData.on = p === best; p.userData.gap = mirrorOn ? 120 : 60; p.material.uniforms.dim.value = S.night ? 0.45 : 1;
      if (!p.userData.cam && goal) { L.value = 0; if (p.userData.on) { L.value = 0.004; } return; } // the first picture is drawn before it shows
      L.value += (goal - L.value) * (1 - Math.exp(-dt * 7));
    });
  }
  function mirrorStandIn(mir) {
    var sb = new THREE.Mesh(mir.geometry, mirrorBackMat);
    sb.position.copy(mir.position); sb.quaternion.copy(mir.quaternion); sb.translateZ(-0.002);
    mirrorBacks.add(sb);
  }
  /* Where a mirror belongs: a wet room, near a bath / WC label, or within ~1.5 m of sanitary
     ceramic (wash areas that Revit does not mark as wet rooms). */
  function isMirrorMaterial(look) {
    return !!look && /\b(?:mirror|specchio|miroir)s?\b|مرآة|مراية/.test((look.name || '').toLowerCase().replace(/[_-]+/g, ' '));
  }
  function dressWetAndKitchen() { // exported mirror materials, and plain glass flat on a wall in a wet room, get a real reflection
    if (!THREE.Reflector) return;
    var mWalls = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material !== glassMat && o.material.side !== THREE.BackSide) mWalls.push(o); }); });
    var planes = {}, va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
    scene.traverse(function (o) {
      if (!o.isMesh || o.material !== glassMat || !o.userData.bk) return;
      // a mirror by name, or any furniture glass (a vanity family's mirror often has a plain glass
      // material: 4006's first-floor baths showed it as a pale see-through panel, user 2026-12-06),
      // which must then lie flat on a wall in a wet room (checked per panel below)
      var named = isMirrorMaterial(lookOf(o.userData.bk));
      if (!named && o.userData.bk.grp !== 'furn') return;
      o.updateMatrixWorld(true);
      var g = o.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, cnt = idx ? idx.length : pos.count;
      for (var t = 0; t < cnt; t += 3) {
        va.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(o.matrixWorld); vb.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1).applyMatrix4(o.matrixWorld); vc.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2).applyMatrix4(o.matrixWorld);
        n.crossVectors(e1.subVectors(vb, va), e2.subVectors(vc, va)); var ar = n.length(); if (ar < 1e-6) continue; n.divideScalar(ar);
        if (Math.abs(n.y) > 0.1) continue;
        var ymin = Math.min(va.y, vb.y, vc.y), L = levelAt(ymin + 0.1), fy = L.elevation + (L._slabTop || 0);
        if (ymin - fy < 0.8) continue;
        n.y = 0; n.normalize(); if (n.x < -1e-6 || (Math.abs(n.x) < 1e-6 && n.z < 0)) n.negate(); // one key for both faces
        var d = n.x * va.x + n.z * va.z, key = o.id + '|' + Math.round(Math.atan2(n.z, n.x) * 50) + '|' + Math.round(d * 20);
        var pl = planes[key] || (planes[key] = { n: n.clone(), d: d, t0: 1e9, t1: -1e9, y0: 1e9, y1: -1e9, named: named });
        [va, vb, vc].forEach(function (v) { var tt = -pl.n.z * v.x + pl.n.x * v.z; pl.t0 = Math.min(pl.t0, tt); pl.t1 = Math.max(pl.t1, tt); pl.y0 = Math.min(pl.y0, v.y); pl.y1 = Math.max(pl.y1, v.y); });
      }
    });
    Object.keys(planes).forEach(function (k) {
      var pl = planes[k], w = pl.t1 - pl.t0, h = pl.y1 - pl.y0; if (w < 0.25 || h < 0.3 || w > 3 || h > 2) return;
      var tm = (pl.t0 + pl.t1) / 2, c = new THREE.Vector3(pl.n.x * pl.d - pl.n.z * tm, (pl.y0 + pl.y1) / 2, pl.n.z * pl.d + pl.n.x * tm), nrm = pl.n.clone();
      if (!pl.named && !(roomAt(c.x + pl.n.x * 0.2, c.y, c.z + pl.n.z * 0.2, WET_MIRROR) || roomAt(c.x - pl.n.x * 0.2, c.y, c.z - pl.n.z * 0.2, WET_MIRROR))) return;
      var reach = pl.named ? 0.15 : 0.1; // plain glass: on the wall, within a few cm (a shower screen or a glass shelf is not)
      if (mirrorGroup.children.some(function (mm) { return mm.position.distanceTo(c) < 0.5; })) return; // a basin's mirror is there already
      // Use the modeled wall to choose the mirror face; otherwise keep the source glass.
      var behind = new THREE.Raycaster(c.clone().addScaledVector(nrm, 0.02), nrm.clone().negate(), 0, reach);
      if (!behind.intersectObjects(mWalls, false).length) {
        nrm.negate();
        behind.set(c.clone().addScaledVector(nrm, 0.02), nrm.clone().negate());
        if (!behind.intersectObjects(mWalls, false).length) return;
      }
      var pr = Math.min(1, 2 / Math.max(w, h));
      var mir = new THREE.Reflector(new THREE.PlaneGeometry(w - 0.01, h - 0.01), { color: 0x76787A, clipBias: 0.003, textureWidth: Math.round(512 * w * pr), textureHeight: Math.round(512 * h * pr) });
      mir.position.copy(c).addScaledVector(nrm, 0.006); mir.lookAt(mir.position.clone().add(nrm));
      var ob = mir.onBeforeRender; mir.onBeforeRender = function (r, sc2) { if (sc2.overrideMaterial) return; ob.apply(this, arguments); };
      mirrorGroup.add(mir); mirrorStandIn(mir);
      mirrorBrassFrame(mir, w - 0.01, h - 0.01, nrm, true);
    });
  }

  // Fit a 600 mm white tile grid to each bounded service room.
  var CEILING_DROP = 0.8, suspendedCeilings = [], DRESS_RE = /dress|closet|wardrobe|ملابس|دريسنج/i, DRESS_H = 2.8;
  /* Wardrobes (user, 2026-12-05: "wardrobes lower than the doors, at least 2.80"): Revit's units stop
     at 1.80. In dressing rooms and bedrooms, every wardrobe top 1.5 m up or more that stands against
     a wall is carried up as closed upper storage, in the wardrobe's own finish: to the dressing room's
     dropped ceiling, elsewhere to 2.80 m (never into the ceiling). The top surface itself is extruded,
     so the new part follows the unit exactly; a thin dark reveal marks the joint. Door leaves and
     headboards are thin and stay as they are. */
  var raisedWardrobes = [], dressZoneList = null;
  // dressing rooms Revit only labels ("M. Dress", villa 4067): the label grown over the floor between the walls
  function dressZones(li) {
    if (!dressZoneList) {
      var cuts = null;
      dressZoneList = D.levels.map(function (L, i) {
        if (!(L.notes || []).some(function (n) { return DRESS_RE.test((n.name || '') + ' ' + (n.nameAr || '')); })) return [];
        cuts = cuts || planSections(D.levels.map(function (L2) { return L2.elevation + (L2._slabTop || 0); }));
        var zs = planZones(L, cuts[i], planAxis(), function (nm) { return DRESS_RE.test(nm) ? 'service' : ''; })
          .map(function (z) { return { name: z.name, type: 'service', poly: z.poly, fromLabel: true }; });
        // a label whose space never closed (open to the bedroom): only its wardrobes, within 1.8 m of it
        (L.notes || []).forEach(function (n) {
          var nm = (n.name || '') + ' ' + (n.nameAr || '');
          if (!DRESS_RE.test(nm) || zs.some(function (z) { return inPoly(n.x, n.y, z.poly); }) || L.rooms.some(function (r) { return r.poly && inPoly(n.x, n.y, r.poly); })) return;
          var s = 1.8;
          zs.push({ name: n.name, type: 'service', poly: [[n.x - s, n.y - s], [n.x + s, n.y - s], [n.x + s, n.y + s], [n.x - s, n.y + s]], fromLabel: true, around: true });
        });
        return zs;
      });
    }
    return dressZoneList[li] || [];
  }
  function raiseWardrobes() {
    if (!meshGroups.furn) return;
    scene.updateMatrixWorld(true);
    var meshes = [], ceils = [];
    meshGroups.furn.traverse(function (o) { if (o.isMesh && !o.isInstancedMesh && o.visible && o.material && o.material.side !== THREE.BackSide) meshes.push(o); });
    if (meshGroups.ceil) meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceils.push(o); });
    var rc = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0);
    var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    var revealMat = new THREE.MeshStandardMaterial({ color: 0x1A120C, roughness: 0.9, clippingPlanes: [cutPlane] });
    var group = new THREE.Group(); group.name = 'raisedWardrobes'; scene.add(group);
    D.levels.forEach(function (L, level) {
      var fy = L.elevation + (L._slabTop || 0);
      allRooms(L).concat(dressZones(level)).forEach(function (r) {
        var name = (r.name || '') + ' ' + (r.nameAr || ''), dress = DRESS_RE.test(name);
        if (!dress && r.type !== 'bedroom') return;
        if (!r.poly || r.poly.length < 3) return;
        var sus = suspendedCeilings.filter(function (s) { return s.room === r; })[0];
        var target = sus ? sus.finishedY : fy + DRESS_H;
        var P = r.poly.map(function (q) { return [q[0] - CX, CY - q[1]]; });
        function wallDist(x, z) {
          var best = 9;
          for (var i = 0; i < P.length; i++) {
            var p = P[i], q = P[(i + 1) % P.length], dx = q[0] - p[0], dz = q[1] - p[1], L2 = dx * dx + dz * dz || 1e-9;
            var s = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / L2));
            best = Math.min(best, Math.hypot(x - p[0] - s * dx, z - p[1] - s * dz));
          }
          return best;
        }
        // the upward-facing triangles of one height, per material, inside the room
        var sets = {};
        meshes.forEach(function (o) {
          var pa = o.geometry.attributes.position, ix = o.geometry.index, cnt = ix ? ix.count : pa.count;
          for (var t = 0; t < cnt; t += 3) {
            a.fromBufferAttribute(pa, ix ? ix.getX(t) : t).applyMatrix4(o.matrixWorld);
            b.fromBufferAttribute(pa, ix ? ix.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld);
            c.fromBufferAttribute(pa, ix ? ix.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
            var h = a.y - fy;
            if (h < 1.5 || a.y > target - 0.1 || Math.abs(b.y - a.y) > 0.004 || Math.abs(c.y - a.y) > 0.004) continue;
            n.subVectors(b, a).cross(c.clone().sub(a)); var ar = n.length() / 2; if (ar < 1e-6) continue;
            if (n.y / (2 * ar) < 0.98) continue;
            var mx = (a.x + b.x + c.x) / 3, mz = (a.z + b.z + c.z) / 3;
            if (!inPoly(mx + CX, CY - mz, r.poly)) continue;
            var key = o.uuid + '|' + a.y.toFixed(2);
            (sets[key] || (sets[key] = { o: o, y: a.y, tris: [] })).tris.push([[a.x, a.z], [b.x, b.z], [c.x, c.z]]);
          }
        });
        Object.keys(sets).forEach(function (key) {
          var S = sets[key];
          // weld and split into pieces that share edges
          var vid = {}, V = [], T = S.tris.map(function (tr) {
            return tr.map(function (p) { var k = Math.round(p[0] * 200) + ',' + Math.round(p[1] * 200); if (vid[k] == null) { vid[k] = V.length; V.push(p); } return vid[k]; });
          });
          var edgeTris = {};
          T.forEach(function (tr, i) { for (var e = 0; e < 3; e++) { var u = tr[e], v = tr[(e + 1) % 3], k = u < v ? u + '_' + v : v + '_' + u; (edgeTris[k] || (edgeTris[k] = [])).push(i); } });
          var comp = T.map(function (_, i) { return i; });
          function root(i) { while (comp[i] !== i) i = comp[i] = comp[comp[i]]; return i; }
          Object.keys(edgeTris).forEach(function (k) { var l = edgeTris[k]; for (var i = 1; i < l.length; i++) comp[root(l[i])] = root(l[0]); });
          var pieces = {};
          T.forEach(function (tr, i) { (pieces[root(i)] || (pieces[root(i)] = [])).push(i); });
          Object.keys(pieces).forEach(function (pk) {
            var ids = pieces[pk], area = 0, border = [], perim = 0, nearWall = false;
            ids.forEach(function (i) {
              var tr = T[i], p0 = V[tr[0]], p1 = V[tr[1]], p2 = V[tr[2]];
              area += Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0])) / 2;
              for (var e = 0; e < 3; e++) {
                var u = tr[e], v = tr[(e + 1) % 3], w = tr[(e + 2) % 3], k = u < v ? u + '_' + v : v + '_' + u;
                if (edgeTris[k].length !== 1) continue;
                var pu = V[u], pv = V[v], pw = V[w], dx = pv[0] - pu[0], dz = pv[1] - pu[1], len = Math.hypot(dx, dz);
                if (len < 1e-4) continue;
                var nx = dz / len, nz = -dx / len; // outward: away from the triangle's third corner
                if (nx * (pw[0] - pu[0]) + nz * (pw[1] - pu[1]) > 0) { nx = -nx; nz = -nz; }
                border.push({ u: pu, v: pv, nx: nx, nz: nz, len: len }); perim += len;
                if (len > 0.3 && wallDist((pu[0] + pv[0]) / 2, (pu[1] + pv[1]) / 2) < 0.25) nearWall = true;
              }
            });
            // a wardrobe, not a door leaf, a headboard or a mirror frame: deep, sizeable, against a wall
            if (area < 0.25 || area / perim < 0.12 || !(nearWall || (r.around && area >= 0.4))) return;
            // never through the ceiling over it
            var top = target, cxm = 0, czm = 0;
            ids.forEach(function (i) { var tr = T[i]; for (var e = 0; e < 3; e++) { cxm += V[tr[e]][0]; czm += V[tr[e]][1]; } });
            cxm /= ids.length * 3; czm /= ids.length * 3;
            rc.set(new THREE.Vector3(cxm, S.y + 0.01, czm), up); rc.far = 6;
            var hc = rc.intersectObjects(ceils.concat(sus ? [sus.mesh] : []), false)[0];
            if (hc) top = Math.min(top, hc.point.y);
            if (top - S.y < 0.1) return;
            var y0 = S.y, yr = y0 + 0.012, IN = 0.006;
            var pos = [], uv = [], rpos = [];
            ids.forEach(function (i) { // the new top
              var tr = T[i];
              [0, 1, 2].forEach(function (e) { var p = V[tr[e]]; pos.push(p[0], top, p[1]); uv.push(p[0], p[1]); });
            });
            border.forEach(function (ed) { // the front and the sides, and the reveal under them
              var u = ed.u, v = ed.v;
              if (-(v[1] - u[1]) * ed.nx + (v[0] - u[0]) * ed.nz < 0) { u = ed.v; v = ed.u; } // wound so the face points out
              pos.push(u[0], yr, u[1], v[0], yr, v[1], v[0], top, v[1], u[0], yr, u[1], v[0], top, v[1], u[0], top, u[1]);
              uv.push(0, 0, ed.len, 0, ed.len, top - yr, 0, 0, ed.len, top - yr, 0, top - yr);
              var iu = [u[0] - ed.nx * IN, u[1] - ed.nz * IN], iv = [v[0] - ed.nx * IN, v[1] - ed.nz * IN];
              rpos.push(iu[0], y0, iu[1], iv[0], y0, iv[1], iv[0], yr, iv[1], iu[0], y0, iu[1], iv[0], yr, iv[1], iu[0], yr, iu[1]);
              // door joints on the upper doors, about every 55 cm
              var nD = Math.round(ed.len / 0.55), ox = ed.nx * 0.0015, oz = ed.nz * 0.0015, tx = (v[0] - u[0]) / ed.len, tz = (v[1] - u[1]) / ed.len;
              for (var k = 1; k < nD; k++) {
                var sx = u[0] + (v[0] - u[0]) * k / nD + ox, sz = u[1] + (v[1] - u[1]) * k / nD + oz, hw = 0.003;
                var p1 = [sx - tx * hw, sz - tz * hw], p2 = [sx + tx * hw, sz + tz * hw];
                rpos.push(p1[0], yr, p1[1], p2[0], yr, p2[1], p2[0], top - 0.004, p2[1], p1[0], yr, p1[1], p2[0], top - 0.004, p2[1], p1[0], top - 0.004, p1[1]);
              }
            });
            function mk(P2, U2, mat) {
              var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3));
              if (U2) g.setAttribute('uv', new THREE.Float32BufferAttribute(U2, 2));
              g.computeVertexNormals();
              var m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; group.add(m); return m;
            }
            // the unit's own material: it follows the finish scheme, the night and the section cut
            if (revealMat.clippingPlanes !== S.o.material.clippingPlanes) revealMat.clippingPlanes = S.o.material.clippingPlanes;
            var mesh = mk(pos, uv, S.o.material); mk(rpos, null, revealMat);
            raisedWardrobes.push({ room: r.name, level: level, from: +(y0 - fy).toFixed(2), to: +(top - fy).toFixed(2), area: +area.toFixed(2), mesh: mesh });
          });
        });
      });
    });
    meshGroups.furn.attach(group); // hides with the furniture
  }
  function ceilingTile(c, n) {
    c.fillStyle = '#FCFCFB'; c.fillRect(0, 0, n, n);
    // A single 3 mm reveal reads as a ceiling joint beside patterned wall tiles.
    c.strokeStyle = '#D6D5D2'; c.lineWidth = n * 0.003 / 0.6;
    c.strokeRect(0, 0, n, n);
  }
  function buildFalseCeilings() {
    if (!meshGroups.ceil) return;
    scene.updateMatrixWorld(true);
    var ceils = [];
    meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceils.push(o); });
    var tiles = texture(ceilingTile, 0.6);
    var mat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: tiles, emissiveMap: tiles,
      roughness: 0.95, clippingPlanes: [cutPlane] });
    ceilMats.push(mat); lightCeilings();
    var rc = new THREE.Raycaster(), upV = new THREE.Vector3(0, 1, 0);
    D.levels.forEach(function (L, level) {
      var fy = L.elevation + (L._slabTop || 0);
      L.rooms.concat(dressZones(level)).forEach(function (r) {
        var name = (r.name || '') + ' ' + (r.nameAr || '');
        if (r.around) return; // its extent is not known: no ceiling
        var dress = DRESS_RE.test(name);
        if (r.type !== 'wet' && r.type !== 'kitchen' && !dress && !/مغاسل|مغسلة|lavatory/i.test(name)) return;
        if (!r.poly || r.poly.length < 3) return;
        var plan = r.poly.map(function (q) { return new THREE.Vector2(q[0] - CX, CY - q[1]); });
        var g = new THREE.ShapeGeometry(new THREE.Shape(plan)), pos = g.attributes.position;
        var idx = g.index, areaMax = 0, center = null, originalY = null;
        // Probe inside the polygon even when a concave room's average lies outside it.
        for (var i = 0; i < idx.count; i += 3) {
          var a = planPoint(idx.getX(i)), b = planPoint(idx.getX(i + 1)), d = planPoint(idx.getX(i + 2));
          var area = Math.abs((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x));
          var x = (a.x + b.x + d.x) / 3, z = (a.y + b.y + d.y) / 3;
          rc.set(new THREE.Vector3(x, fy + 1.5, z), upV); rc.far = 8;
          var hit = rc.intersectObjects(ceils, false)[0];
          if (!hit) continue;
          originalY = originalY == null ? hit.point.y : Math.min(originalY, hit.point.y);
          if (area > areaMax) { areaMax = area; center = new THREE.Vector2(x, z); }
        }
        function planPoint(i) { return new THREE.Vector2(pos.getX(i), pos.getY(i)); }
        if (originalY == null) { g.dispose(); return; }
        // Align the joints to the room's longest wall, with equal border cuts.
        var axis = new THREE.Vector2(1, 0), longest = 0;
        plan.forEach(function (q, i) {
          var edge = plan[(i + 1) % plan.length].clone().sub(q), size = edge.lengthSq();
          if (size > longest) { longest = size; axis.copy(edge).normalize(); }
        });
        var across = new THREE.Vector2(-axis.y, axis.x), bb = new THREE.Box2();
        plan.forEach(function (q) { bb.expandByPoint(new THREE.Vector2(q.dot(axis), q.dot(across))); });
        var mid = bb.getCenter(new THREE.Vector2()), uv = g.attributes.uv;
        for (i = 0; i < pos.count; i++) {
          var q = planPoint(i);
          uv.setXY(i, q.dot(axis) - mid.x + 0.3, q.dot(across) - mid.y + 0.3);
        }
        g.rotateX(Math.PI / 2);
        // a dressing room drops to 2.80 m, where its wardrobes stop (user, 2026-12-05)
        var finishedY = dress ? fy + DRESS_H : originalY - CEILING_DROP;
        if (originalY - finishedY < 0.05) { g.dispose(); return; }
        var m = new THREE.Mesh(g, mat);
        m.position.y = finishedY;
        m.receiveShadow = true;
        // Revit meshes are quantized under a scaled root. Attach in world metres.
        meshGroups.ceil.attach(m);
        suspendedCeilings.push({ mesh: m, level: level, center: center, originalY: originalY, finishedY: finishedY, room: r });
        m.visible = S.ceil !== 'revit'; // ?ceil=revit: the ceiling as modelled
      });
    });
  }
  /* Curtains (user, 2026-12-05): inside the villa only, in the main rooms (living, family, majlis,
     dining, bedrooms, office); never in baths, kitchens, service rooms or the entrance halls, which
     are none of those types. Every window at least 1.5 m tall that starts low gets a pair of pleated
     linen drapes from the floor to the ceiling, drawn back to each side so they cover about a quarter
     of the glass each and the middle stays open, hung 15 cm in front of the glass from a slim ceiling
     track that runs past the window. Glass with a main room on both sides is an interior screen and
     gets none; the room side must have a ceiling over it (the outside has none). */
  var curtainProbe = null; var curtainMat = null, curtainTrackMat = null, pleatCache = {}, curtainGroup = new THREE.Group(), curtainLog = [];
  scene.add(curtainGroup);
  function pleatGeo(w, h) {
    var key = w.toFixed(2) + '|' + h.toFixed(2); if (pleatCache[key]) return pleatCache[key];
    var g = new THREE.PlaneGeometry(w, h, Math.max(24, Math.round(w / 0.015)), Math.max(2, Math.round(h / 0.5))), p = g.attributes.position, folds = Math.max(4, Math.round(w / 0.085));
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), u = x / w + 0.5, ph = u * folds * Math.PI * 2;
      // deep regular pleats (ripple-fold), a slightly irregular second wave, and a hem that flares a little
      var amp = 0.035 + 0.012 * Math.max(0, -y / h);
      p.setZ(i, amp * Math.sin(ph) + 0.007 * Math.sin(ph * 2.3 + 1.1) + 0.004 * Math.sin(y * 3.1 + u * 5));
    }
    g.computeVertexNormals(); return (pleatCache[key] = g);
  }
  var CUR_OUT = /outdoor|outside|terrace|balcon|patio|pergola|garden|pool|roof|entrance|entry|foyer|porch|تراس|شرف|بلكون|خارج|حديقة|مسبح|سطح|مدخل/i;
  function curtainRoom(wx, wy, wz) { // the main room a window serves, or ''
    var L = levelAt(wy), x = wx + CX, y = -wz + CY, rm = allRooms(L).filter(function (r) { return inPoly(x, y, r.poly); })[0];
    if (rm) return { living: 'living', majlis: 'majlis', dining: 'dining', bedroom: 'bedroom' }[rm.type] || '';
    var best = null, bd = 49;
    (L.notes || []).forEach(function (n) { var d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y); if (d < bd) { bd = d; best = n; } });
    var nm = best ? (best.name || '') + ' ' + (best.nameAr || '') : '';
    if (!nm.trim() || CUR_OUT.test(nm)) return '';
    if (/majlis|مجلس/i.test(nm)) return 'majlis';
    if (/dining|طعام|سفرة/i.test(nm)) return 'dining';
    if (/bed|master|نوم/i.test(nm)) return 'bedroom';
    if (/living|family|game|lounge|sitting|hall|reception|guest|office|study|معيشة|جلسة|ألعاب|صالة|صالون|استقبال|ضيوف|مكتب/i.test(nm)) return 'living';
    return '';
  }
  function buildCurtains() {
    var ROOMS = { living: 1, majlis: 1, bedroom: 1, dining: 1 }, planes = {}, va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
    var ceils = []; if (meshGroups.ceil) meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceils.push(o); });
    var rc = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0);
    function ceilAt(x, y, z) { rc.set(new THREE.Vector3(x, y, z), up); rc.near = 0; rc.far = 9; var h = rc.intersectObjects(ceils, false)[0]; return h ? h.point.y : null; }
    // inside means walls (or glass) all round: to both sides along the window and straight ahead,
    // within 20 m. A terrace or a garden is open on at least one of them.
    var encl = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) encl.push(o); }); });
    var hd = new THREE.Vector3();
    var cover = []; ['ceil', 'floor', 'arch', 'ext', 'wall'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material !== glassMat) cover.push(o); }); });
    // outside paving under a canopy or a roof overhang reads as "covered" and sits beside room labels:
    // the first ground surface below must be an indoor floor, never paving (user: curtains inside only)
    var grounds = [], dn = new THREE.Vector3(0, -1, 0);
    ['floor', 'pave', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide && !isGlass(o)) { o.userData._pave = k === 'pave'; grounds.push(o); } }); });
    function onPave(x, y, z) { rc.set(new THREE.Vector3(x, y, z), dn); rc.near = 0; rc.far = 3; var h = rc.intersectObjects(grounds, false)[0]; return !!(h && h.object.userData._pave); }
    var glassList = [];
    function covered(x, y, z) { rc.set(new THREE.Vector3(x, y, z), up); rc.near = 0; rc.far = 9; return rc.intersectObjects(cover, false).length > 0; } // a slab, roof or ceiling overhead: not under the sky
    var furnSolid = [realGroup].concat(meshGroups.furn ? [meshGroups.furn] : []);
    /* The furniture-in-front test below cast its rays at every piece (and every instanced leaf) of the
       villa: 0.7 s of the 4006 load. The same objects are tested, but only those whose box the short
       ray can reach (boxes from the matrices as they stand, as the raycaster uses them). */
    var furnFlat = null, segBox = new THREE.Box3(), tmpBox = new THREE.Box3(), tmpM = new THREE.Matrix4();
    function furnBlocked(o, dir, far) {
      if (!furnFlat) {
        furnFlat = [];
        furnSolid.forEach(function (root) { root.traverse(function (ob) {
          if (!ob.geometry || !ob.raycast) return;
          var g = ob.geometry; if (!g.boundingBox) g.computeBoundingBox();
          var box = new THREE.Box3();
          if (ob.isInstancedMesh) for (var i = 0; i < ob.count; i++) { ob.getMatrixAt(i, tmpM); box.union(tmpBox.copy(g.boundingBox).applyMatrix4(tmpM.premultiply(ob.matrixWorld))); }
          else box.copy(g.boundingBox).applyMatrix4(ob.matrixWorld);
          furnFlat.push({ ob: ob, box: box });
        }); });
      }
      segBox.makeEmpty().expandByPoint(o).expandByPoint(o.clone().addScaledVector(dir, far)).expandByScalar(0.01);
      var near = furnFlat.filter(function (e) { return e.box.intersectsBox(segBox); }).map(function (e) { return e.ob; });
      return near.length > 0 && rc.intersectObjects(near, false).length > 0;
    }
    curtainProbe = function (px, py, lvl, ax, az) { var L = D.levels.filter(function (l) { return l.id === lvl; })[0], fy = L.elevation + (L._slabTop || 0), x = px - CX, z = -(py - CY); return { ceil: ceilAt(x, fy + 1.5, z), side: enclosed(x, fy + 1.3, z, ax, -az), ahead: ahead(x, fy + 1.3, z, ax, -az) }; };
    function enclosed(x, y, z, a, b) { return [[a, b], [-a, -b]].every(function (q) { return hits(q[0], q[1]); }); function hits(dx, dz) { rc.set(new THREE.Vector3(x, y, z), hd.set(dx, 0, dz).normalize()); rc.near = 0; rc.far = 20; return rc.intersectObjects(encl, false).length > 0; } }
    function ahead(x, y, z, dx, dz) { rc.set(new THREE.Vector3(x, y, z), hd.set(dx, 0, dz).normalize()); rc.near = 0; rc.far = 20; return rc.intersectObjects(encl, false).length > 0; }
    scene.traverse(function (o) {
      if (!o.isMesh || o.material !== glassMat || isMirrorMaterial(o.userData.bk && lookOf(o.userData.bk))) return; // window glass, not mirrors
      for (var an = o.parent; an; an = an.parent) if (an === meshGroups.furn || an === realGroup) return; // glass-fronted wardrobes and cabinets are not windows
      glassList.push(o);
      o.updateMatrixWorld(true);
      var g = o.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, cnt = idx ? idx.length : pos.count;
      for (var t = 0; t < cnt; t += 3) {
        va.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(o.matrixWorld); vb.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1).applyMatrix4(o.matrixWorld); vc.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2).applyMatrix4(o.matrixWorld);
        n.crossVectors(e1.subVectors(vb, va), e2.subVectors(vc, va)); var ar = n.length(); if (ar < 1e-6) continue; n.divideScalar(ar);
        if (Math.abs(n.y) > 0.1) continue;
        n.y = 0; n.normalize(); if (n.x < -1e-6 || (Math.abs(n.x) < 1e-6 && n.z < 0)) n.negate();
        var ymin = Math.min(va.y, vb.y, vc.y), L = levelAt(ymin + 0.1), li = D.levels.indexOf(L);
        var d = n.x * va.x + n.z * va.z, key = li + '|' + Math.round(Math.atan2(n.z, n.x) * 50) + '|' + Math.round(d * 5); // both faces of a pane (20 cm) are one plane
        var pl = planes[key] || (planes[key] = { n: n.clone(), d: d, L: L, iv: [] });
        var ts = [va, vb, vc].map(function (v) { return -pl.n.z * v.x + pl.n.x * v.z; });
        pl.iv.push([Math.min.apply(null, ts), Math.max.apply(null, ts), ymin, Math.max(va.y, vb.y, vc.y)]);
      }
    });
    var made = 0, done = [];
    Object.keys(planes).forEach(function (k) {
      var pl = planes[k], fy = pl.L.elevation + (pl.L._slabTop || 0), wins = [];
      pl.iv.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (q) { // panes 25 cm apart or less are one window
        var w = wins[wins.length - 1];
        if (w && q[0] <= w[1] + 0.25) { w[1] = Math.max(w[1], q[1]); w[2] = Math.min(w[2], q[2]); w[3] = Math.max(w[3], q[3]); } else wins.push(q.slice());
      });
      wins.forEach(function (w) {
        var wd = w[1] - w[0], ht = w[3] - w[2]; if (wd < 0.6 || ht < 1.0 || w[2] - fy > 1.6) { var tq0 = (w[0] + w[1]) / 2; curtainLog.push({ level: pl.L.id, at: [+(pl.n.x * pl.d - pl.n.z * tq0 + CX).toFixed(2), +(-(pl.n.z * pl.d + pl.n.x * tq0) + CY).toFixed(2)], w: +wd.toFixed(2), skip: 'size ' + ht.toFixed(2) + ' sill ' + (w[2] - fy).toFixed(2) }); return; } // slots under 60 cm stay bare
        var tm = (w[0] + w[1]) / 2, c = new THREE.Vector3(pl.n.x * pl.d - pl.n.z * tm, fy + 1, pl.n.z * pl.d + pl.n.x * tm), nrm = pl.n.clone();
        if (done.some(function (q) { return q.L === pl.L && q.c.distanceTo(c) < 0.3; })) return; // the same window seen from its other face
        var why = [];
        function side(sg) {
          for (var dd = 0.6; dd <= 1.21; dd += 0.6) {
            var x = c.x + nrm.x * dd * sg, z = c.z + nrm.z * dd * sg, ty = curtainRoom(x, fy + 0.3, z); if (!ty) { why.push(sg + ':' + dd + ':room'); continue; }
            if (!covered(x, fy + 1.3, z)) { why.push(sg + ':' + dd + ':sky'); continue; }
            if (onPave(x, fy + 1.0, z)) { why.push(sg + ':' + dd + ':paving'); continue; }
            var fh = solids.length ? floorAt(x, z, fy + 0.3) : fy; // a bed or sofa top is not "no floor"; only a void below is
            if (fh == null || fh < fy - 0.35) { why.push(sg + ':' + dd + ':floor ' + fh); continue; }
            return ty;
          }
          return '';
        }
        var fr = side(1), bk = side(-1);
        if (fr && bk) { // both read as a main room (a covered terrace beside a label): the more inside side wins
          var inScore = function (sg) { var x = c.x + nrm.x * 0.9 * sg, z = c.z + nrm.z * 0.9 * sg, sc = 0;
            if (allRooms(pl.L).some(function (r) { return inPoly(x + CX, -z + CY, r.poly); })) sc += 2;
            if (ceilAt(x, fy + 1.5, z) != null) sc++;
            if (enclosed(x, fy + 1.3, z, -pl.n.z, pl.n.x) && ahead(x, fy + 1.3, z, nrm.x * sg, nrm.z * sg)) sc++;
            return sc; };
          var sf = inScore(1), sb = inScore(-1); why.push('score ' + sf + '/' + sb);
          if (sf - sb >= 1) bk = ''; else if (sb - sf >= 1) fr = '';
        }
        if (!fr === !bk) { curtainLog.push({ level: pl.L.id, at: [+(c.x + CX).toFixed(2), +(-c.z + CY).toFixed(2)], w: +wd.toFixed(2), skip: fr ? 'room on both sides' : 'not a main room', why: why.join(' ') }); return; }
        if (!fr) nrm.negate();
        // an outer glass screen in front of the real facade (4006's entrance): the "room" side is the
        // porch between it and the windows, and more glass stands just behind it. The curtains belong
        // on the inner windows only (user: curtains inside the villa, never outside).
        var gAhead = false;
        [0.25, 0.5, 0.75].forEach(function (f) {
          rc.set(new THREE.Vector3(c.x + (-pl.n.z) * (f - 0.5) * wd, fy + 1.3, c.z + pl.n.x * (f - 0.5) * wd).addScaledVector(nrm, 0.3), nrm); rc.near = 0; rc.far = 2.2; // past this pane's own faces
          var hh = rc.intersectObjects(glassList, false)[0]; if (hh) gAhead = true;
        });
        if (gAhead) { curtainLog.push({ level: pl.L.id, at: [+(c.x + CX).toFixed(2), +(-c.z + CY).toFixed(2)], w: +wd.toFixed(2), skip: 'outer glass layer' }); return; }
        // the far side must be outside: glass into a dressing room, bath or any other Revit room is an interior screen
        var ox = c.x - nrm.x * 0.6, oz = c.z - nrm.z * 0.6, inner = allRooms(pl.L).filter(function (r) { return inPoly(ox + CX, -oz + CY, r.poly); })[0];
        if (!inner && ceilAt(ox, fy + 1.5, oz) != null && enclosed(ox, fy + 1.3, oz, -pl.n.z, pl.n.x) && ahead(ox, fy + 1.3, oz, -nrm.x, -nrm.z)) inner = { type: 'roofed and walled' }; // a wardrobe only labelled in Revit; a courtyard has no ceiling
        // a small court or shaft inside the villa (116: the glazed well between the living spaces), open
        // to the sky or not: walls ahead and less than 9 m from side to side (user, 2026-12-05: no curtains there). A garden or a side alley runs further.
        if (!inner) { var dist = function (dx, dz) { rc.set(new THREE.Vector3(ox, fy + 1.3, oz), hd.set(dx, 0, dz).normalize()); rc.near = 0; rc.far = 12; var h = rc.intersectObjects(encl, false)[0]; return h ? h.distance : 99; };
          var dA = dist(-nrm.x, -nrm.z), dL = dist(-pl.n.z, pl.n.x), dR = dist(pl.n.z, -pl.n.x);
          why.push('court ' + dA.toFixed(1) + '/' + dL.toFixed(1) + '/' + dR.toFixed(1));
          // an outdoor sitting area, terrace or garden labelled there is outside (4006: the living room's glass to its outdoor seating)
          var lx = ox - nrm.x * 1.5 + CX, ly = -(oz - nrm.z * 1.5) + CY, outdoor = (pl.L.notes || []).some(function (nt) { return Math.hypot(nt.x - lx, nt.y - ly) < 4 && /outdoor|terrace|garden|balcon|patio|pool|yard|sitting area|خارجي|حديقة|تراس|بلكون|شرفة|مسبح|حوش/i.test((nt.name || '') + ' ' + (nt.nameAr || '')); });
          if (outdoor) why.push('outdoor label');
          if (!outdoor && dA < 12 && dL + dR < 9) inner = { type: 'enclosed court' }; }
        // a tall piece standing against the glass on the room side (a wardrobe run along the window, villa 4006) gets no drape behind it
        if (!inner) {
          var blk = 0; [-0.3, 0, 0.3].forEach(function (f) { var tq = tm + f * wd, sx = pl.n.x * pl.d - pl.n.z * tq + nrm.x * 0.9, sz = pl.n.z * pl.d + pl.n.x * tq + nrm.z * 0.9;
            var so = new THREE.Vector3(sx, fy + 1.6, sz); rc.set(so, hd.set(-nrm.x, 0, -nrm.z)); rc.near = 0; rc.far = 0.85; if (furnBlocked(so, hd, 0.85)) blk++; });
          if (blk >= 2) inner = { type: 'furniture in front' };
        }
        if (inner) { curtainLog.push({ level: pl.L.id, at: [+(c.x + CX).toFixed(2), +(-c.z + CY).toFixed(2)], w: +wd.toFixed(2), skip: 'interior glass (' + inner.type + ')' }); return; }
        done.push({ L: pl.L, c: c });
        /* A window set back in a thick wall (116 living room): 15 cm in front of the glass is still under
           the head of its reveal, a "ceiling" 90 cm below the room's, so the curtain stopped there with
           bare wall above it (user, 2026-12-05). The ceiling is read out to 65 cm into the room; where it
           is clearly higher (but not a double-height void, 116's arched bay), the curtain hangs just past the
           reveal, from the room's own ceiling. */
        /* A curtain pocket (diba, 2026-12-19): a slot 10 cm wide in the ceiling 40-50 cm from the glass, the
           ceiling at the same height on both sides of it. Read as a deep reveal, the curtain hung from the
           slab above the slot, 4 m tall and half a metre into the room. A higher run of 25 cm or less with
           the room's ceiling again beyond it is the pocket: the curtain hangs in it, its head inside. */
        var cy = null, off = 0.15, y0 = null, smp = [], pocket = false;
        for (var dd = 0.15; dd <= 0.801; dd += 0.05) smp.push([dd, ceilAt(c.x + nrm.x * dd, fy + 1.5, c.z + nrm.z * dd)]);
        smp.forEach(function (q) { if (y0 == null && q[1] != null) y0 = q[1]; });
        if (y0 != null) {
          var i0 = -1, i1 = -1;
          for (var si = 0; si < smp.length; si++) { var sy = smp[si][1]; if (sy != null && sy > y0 + 0.1) { if (i0 < 0) i0 = si; i1 = si; } else if (i0 >= 0) break; }
          var after = i1 >= 0 ? smp[i1 + 1] : null;
          if (i0 >= 0 && after && after[1] != null && Math.abs(after[1] - y0) < 0.08 && smp[i1][0] - smp[i0][0] <= 0.2) {
            pocket = true; cy = y0; off = (smp[i0][0] + smp[i1][0]) / 2; why.push('pocket ' + off.toFixed(2));
          } else if (i0 >= 0 && smp[i0][0] <= 0.651 && smp[i0][1] < y0 + 1.5) {
            cy = smp[i0][1]; off = smp[i0][0] + 0.05; why.push('reveal ' + off.toFixed(2));
          } else cy = y0;
        }
        if (cy == null) cy = w[3] + 0.15;
        var H = cy - fy - 0.025 + (pocket ? 0.08 : 0), tan = new THREE.Vector3(-pl.n.z, 0, pl.n.x); // in a pocket the head runs up out of sight
        var pw = Math.min(1.6, Math.max(0.45, wd * 0.27)); // each panel: about a quarter of the window, gathered
        if (!curtainMat) {
          // sheer ivory voile (user: a little see-through, a colour away from the walls): lets the daylight
          // through, slightly brighter than the limewash, casts no hard shadow
          curtainMat = new THREE.MeshStandardMaterial({ color: 0xFBF9F4, emissive: 0x0b0b0a, roughness: 0.9, transparent: true, opacity: 0.58, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [cutPlane] });
          curtainTrackMat = new THREE.MeshStandardMaterial({ color: 0xF2F0EC, roughness: 0.5, clippingPlanes: [cutPlane] });
        }
        var base = new THREE.Vector3(pl.n.x * pl.d, 0, pl.n.z * pl.d).addScaledVector(nrm, off), rot = Math.atan2(nrm.x, nrm.z);
        [[w[0], 1], [w[1], -1]].forEach(function (e) {
          var tc = e[0] + e[1] * (pw / 2 - 0.12), at = base.clone().addScaledVector(tan, tc); // 12 cm of each stack past the glass, on the wall
          var m = new THREE.Mesh(pleatGeo(pw, H), curtainMat); m.position.set(at.x, fy + 0.005 + H / 2, at.z); m.rotation.y = rot;
          m.renderOrder = 3; m.userData.win = { x: c.x, y: fy + 1.5, z: c.z, nx: nrm.x, nz: nrm.z }; curtainGroup.add(m); made++;
        });
        var tl = wd + 0.4, tr = new THREE.Mesh(new THREE.BoxGeometry(tl, 0.025, 0.06), curtainTrackMat), tc2 = base.clone().addScaledVector(tan, tm);
        tr.position.set(tc2.x, cy - 0.0125 + (pocket ? 0.1 : 0), tc2.z); tr.rotation.y = rot; curtainGroup.add(tr);
        curtainLog.push({ level: pl.L.id, at: [+(c.x + CX).toFixed(2), +(-c.z + CY).toFixed(2)], w: +wd.toFixed(2), h: +H.toFixed(2), room: fr || bk, why: why.join(' ') });
      });
    });
    return made;
  }

  /* Contact shadows: soft dark patches on the floor under each piece of furniture (and under each
     chair of a dining set), sized from the piece's own footprint in its own frame. They give the
     grounding that screen-space AO gives, for one draw call and no per-frame cost. */
  var contactTex = null, contactMoved = [];
  function contactTexture() {
    if (contactTex) return contactTex;
    var n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n; var c = cv.getContext('2d');
    c.filter = 'blur(10px)'; c.fillStyle = '#000'; c.fillRect(n * 0.2, n * 0.2, n * 0.6, n * 0.6);
    contactTex = new THREE.CanvasTexture(cv); return contactTex;
  }
  function buildContactShadows() {
    var items = [], inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), box = new THREE.Box3(), tb = new THREE.Box3();
    scene.updateMatrixWorld(true);
    function footprint(G) { // the piece's box in its own frame, leaving out rugs, glows and wall-hung parts
      inv.copy(G.matrixWorld).invert(); box.makeEmpty();
      G.traverse(function (o) {
        if (!o.isMesh || o.material.transparent || o.material.isMeshBasicMaterial) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        rel.multiplyMatrices(inv, o.matrixWorld); tb.copy(o.geometry.boundingBox).applyMatrix4(rel);
        if (tb.max.y - tb.min.y < 0.03 && tb.min.y < 0.03) return; // a rug
        if (tb.min.y > 0.6) return; // hanging or wall-mounted
        box.union(tb);
      });
      return box.isEmpty() ? null : box.clone();
    }
    function add(G, k) {
      var b = footprint(G); if (!b || b.min.y > 0.35) return;
      var sx = (b.max.x - b.min.x) * k + 0.18, sz = (b.max.z - b.min.z) * k + 0.18;
      if (sx > 6 || sz > 6) return;
      var m = new THREE.Matrix4().compose(new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y + 0.017, (b.min.z + b.max.z) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(sx / 0.6, sz / 0.6, 1));
      items.push(new THREE.Matrix4().multiplyMatrices(G.matrixWorld, m));
    }
    realGroup.children.forEach(function (G) {
      if (!G.isGroup) return;
      var subs = G.children.filter(function (c) { return c.isGroup; });
      if (G.userData.shadowRects) G.userData.shadowRects.forEach(function (q) { // an L or U run: one soft shadow per straight part, not one over the whole box
        items.push(new THREE.Matrix4().multiplyMatrices(G.matrixWorld, new THREE.Matrix4().compose(new THREE.Vector3((q.u0 + q.u1) / 2, 0.017, (q.v0 + q.v1) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3((q.u1 - q.u0 + 0.18) / 0.6, (q.v1 - q.v0 + 0.18) / 0.6, 1))));
      });
      // The full tabletop footprint darkens open space between the legs.
      else if (G.userData.kind === 'dining') subs.forEach(function (C) { add(C, 0.65); });
      else if (G.userData.kind !== 'table') add(G, G.userData.kind === 'chair' ? 0.65 : 1);
    });
    if (!items.length) return;
    /* each patch lies on the floor that is really under it (116's dining chairs had theirs 48 cm
       under the floor: a chair's frame stands on the slab line, not on the finished floor) */
    var floorsF = []; ['floor', 'pave'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && !isGlass(o)) floorsF.push(o); }); });
    var fr = new THREE.Raycaster(), fp = new THREE.Vector3(), fq = new THREE.Quaternion(), fs = new THREE.Vector3(), dn = new THREE.Vector3(0, -1, 0);
    items.forEach(function (m) {
      m.decompose(fp, fq, fs);
      fr.set(new THREE.Vector3(fp.x, fp.y + 0.6, fp.z), dn); fr.near = 0; fr.far = 1.3;
      var h = fr.intersectObjects(floorsF, false)[0];
      if (h && h.point.y > fp.y - 0.15 && Math.abs(h.point.y + 0.012 - fp.y) > 0.02) { /* up onto the floor, or down at most 15 cm (a platform that is not floor keeps it) */ contactMoved.push([+fp.x.toFixed(2), +fp.y.toFixed(2), +fp.z.toFixed(2), +h.point.y.toFixed(2)]); fp.y = h.point.y + 0.012; m.compose(fp, fq, fs); }
    });
    var mat = new THREE.MeshBasicMaterial({ color: 0x000000, map: contactTexture(), transparent: true, opacity: 0.26, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, clippingPlanes: [cutPlane] });
    var im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, items.length);
    items.forEach(function (m, i) { im.setMatrixAt(i, m); });
    im.renderOrder = 1; realGroup.add(im);
  }

  /* Shelf and desk styling. The walnut boards' upward faces are merged into plates (one per
     shelf / desk top). Desks (a top 0.68-0.82 m high, 40-90 cm deep) get a lamp, books and a
     vase; shelves with 18-60 cm of clear height above get folded clothes and linen boxes in
     dressing rooms and bedrooms, books and vases elsewhere. Everything small is instanced: two
     draw calls for all the shelves of the house. */
  function shelfPlates() {
    var tris = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    var above = []; // the other furniture surfaces (a stone counter over a board)
    ['furn', 'arch', 'wall'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.visible && venMeshes.indexOf(o) < 0 && !(o.material && o.material.side === THREE.BackSide)) above.push(o); }); });
    // horizontal faces of everything else, in a 0.25 m plan grid: a board with one just above it
    // (a stone counter over a vanity) goes back to the cabinet's lacquer
    var grid = {}, GS = 0.25, w1 = new THREE.Vector3(), w2 = new THREE.Vector3(), w3 = new THREE.Vector3();
    above.forEach(function (o) {
      if (!o.parent || !(o.parent === meshGroups.furn || o.parent.parent === meshGroups.furn)) return; // the Revit furniture and casework
      var pa2 = o.geometry.attributes.position, ix = o.geometry.index, cnt = ix ? ix.count : pa2.count;
      for (var t2 = 0; t2 < cnt; t2 += 3) {
        w1.fromBufferAttribute(pa2, ix ? ix.getX(t2) : t2).applyMatrix4(o.matrixWorld); w2.fromBufferAttribute(pa2, ix ? ix.getX(t2 + 1) : t2 + 1).applyMatrix4(o.matrixWorld); w3.fromBufferAttribute(pa2, ix ? ix.getX(t2 + 2) : t2 + 2).applyMatrix4(o.matrixWorld);
        if (Math.max(w1.y, w2.y, w3.y) - Math.min(w1.y, w2.y, w3.y) > 0.005) continue;
        var e = { y: w1.y, x0: Math.min(w1.x, w2.x, w3.x), x1: Math.max(w1.x, w2.x, w3.x), z0: Math.min(w1.z, w2.z, w3.z), z1: Math.max(w1.z, w2.z, w3.z) };
        if ((e.x1 - e.x0) * (e.z1 - e.z0) > 40) continue;
        for (var gx = Math.floor(e.x0 / GS); gx <= Math.floor(e.x1 / GS); gx++) for (var gz = Math.floor(e.z0 / GS); gz <= Math.floor(e.z1 / GS); gz++) (grid[gx + ',' + gz] || (grid[gx + ',' + gz] = [])).push(e);
      }
    });
    function coveredAt(x, y, z) {
      var l = grid[Math.floor(x / GS) + ',' + Math.floor(z / GS)]; if (!l) return false;
      for (var k2 = 0; k2 < l.length; k2++) { var e = l[k2]; if (e.y > y + 0.002 && e.y < y + 0.08 && x >= e.x0 && x <= e.x1 && z >= e.z0 && z <= e.z1) return true; }
      return false;
    }
    venMeshes.forEach(function (m) {
      var pa = m.geometry.attributes.position.array, na = m.geometry.attributes.normal.array, keepV = [], keepN = [], covV = [], covN = [];
      for (var t = 0; t < pa.length; t += 9) {
        a.fromArray(pa, t).applyMatrix4(m.matrixWorld); b.fromArray(pa, t + 3).applyMatrix4(m.matrixWorld); c.fromArray(pa, t + 6).applyMatrix4(m.matrixWorld);
        var cov = coveredAt((a.x + b.x + c.x) / 3, Math.max(a.y, b.y, c.y), (a.z + b.z + c.z) / 3), V = cov ? covV : keepV, N = cov ? covN : keepN;
        for (var q = 0; q < 9; q++) { V.push(pa[t + q]); N.push(na[t + q]); }
      }
      if (!covV.length) return;
      function geo(V, N) { var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g; }
      var cm = new THREE.Mesh(geo(covV, covN), m.userData.lacq); cm.castShadow = cm.receiveShadow = true; m.parent.add(cm);
      m.geometry.dispose(); m.geometry = geo(keepV, keepN);
    });
    venMeshes.forEach(function (m) {
      var g = m.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, cnt = idx ? idx.length : pos.count;
      for (var t = 0; t < cnt; t += 3) {
        a.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2).applyMatrix4(m.matrixWorld);
        n.subVectors(b, a).cross(c.clone().sub(a)); if (n.length() < 1e-8) continue; n.normalize();
        if (n.y < 0.95) continue;
        tris.push({ y: (a.y + b.y + c.y) / 3, x0: Math.min(a.x, b.x, c.x), x1: Math.max(a.x, b.x, c.x), z0: Math.min(a.z, b.z, c.z), z1: Math.max(a.z, b.z, c.z) });
      }
    });
    var plates = [];
    tris.forEach(function (t) { // merge into touching plates at the same height
      var hit = null;
      for (var i = 0; i < plates.length; i++) { var q = plates[i]; if (Math.abs(q.y - t.y) < 0.006 && t.x0 < q.x1 + 0.01 && t.x1 > q.x0 - 0.01 && t.z0 < q.z1 + 0.01 && t.z1 > q.z0 - 0.01) { hit = q; break; } }
      if (hit) { hit.x0 = Math.min(hit.x0, t.x0); hit.x1 = Math.max(hit.x1, t.x1); hit.z0 = Math.min(hit.z0, t.z0); hit.z1 = Math.max(hit.z1, t.z1); }
      else plates.push({ y: t.y, x0: t.x0, x1: t.x1, z0: t.z0, z1: t.z1 });
    });
    for (var pass = 0; pass < 3; pass++) for (var i = 0; i < plates.length; i++) for (var j = plates.length - 1; j > i; j--) { // second merge pass
      var A = plates[i], B = plates[j];
      if (Math.abs(A.y - B.y) < 0.006 && B.x0 < A.x1 + 0.01 && B.x1 > A.x0 - 0.01 && B.z0 < A.z1 + 0.01 && B.z1 > A.z0 - 0.01) { A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.z0 = Math.min(A.z0, B.z0); A.z1 = Math.max(A.z1, B.z1); plates.splice(j, 1); }
    }
    plates.forEach(function (q) { // clear height to the next board above; covered = inside a cabinet
      q.gap = 9; q.covered = false;
      var qa = (q.x1 - q.x0) * (q.z1 - q.z0);
      plates.forEach(function (o) {
        if (!(o.y > q.y + 0.03 && o.x0 < q.x1 - 0.05 && o.x1 > q.x0 + 0.05 && o.z0 < q.z1 - 0.05 && o.z1 > q.z0 + 0.05)) return;
        q.gap = Math.min(q.gap, o.y - q.y - 0.02);
        var ov = (Math.min(o.x1, q.x1) - Math.max(o.x0, q.x0)) * (Math.min(o.z1, q.z1) - Math.max(o.z0, q.z0));
        if (o.y - q.y < 1.7 && ov > qa * 0.8) q.covered = true;
      });
      var L = levelAt(q.y); q.hy = q.y - (L.elevation + (L._slabTop || 0));
    });
    plates.forEach(function (q) { // free height: also stop at any other furniture surface above
      [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5]].forEach(function (f) {
        var x = q.x0 + (q.x1 - q.x0) * f[0], z = q.z0 + (q.z1 - q.z0) * f[1], l = grid[Math.floor(x / GS) + ',' + Math.floor(z / GS)] || [];
        l.forEach(function (e) { if (e.y > q.y + 0.002 && x >= e.x0 && x <= e.x1 && z >= e.z0 && z <= e.z1) q.gap = Math.min(q.gap, e.y - q.y - 0.02); });
      });
    });
    return plates;
  }
  function buildShelfDecor(mt) {
    if (!venMeshes.length) return;
    var plates = shelfPlates(), rnd = rng(211), soft = [], hard = [], beds = [], desks = [];
    var deskWalls = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.visible && o.material !== glassMat && o.material.side !== THREE.BackSide) deskWalls.push(o); }); });
    var deskRay = new THREE.Raycaster();
    var deskSolids = deskWalls.slice(); if (meshGroups.furn) meshGroups.furn.traverse(function (o) { if (o.isMesh && o.visible) deskSolids.push(o); });
    if (window.__walk) window.__walk.plates = plates.map(function (q) { return [q.x0, q.x1, q.y, q.z0, q.z1, q.hy, q.gap, q.covered].map(function (v) { return typeof v === 'number' ? +v.toFixed(2) : v; }); });
    function deskBack(x, y, z, alongX) { // +1 / -1 across the desk: the side of the nearer wall
      var best = 1, bd = 9;
      [1, -1].forEach(function (sg) {
        deskRay.set(new THREE.Vector3(x, y, z), alongX ? new THREE.Vector3(0, 0, sg) : new THREE.Vector3(sg, 0, 0)); deskRay.far = 1.5;
        var h = deskRay.intersectObjects(deskWalls, false)[0]; if (h && h.distance < bd) { bd = h.distance; best = sg; }
      });
      return best;
    }
    realGroup.children.forEach(function (G) { if (G.userData.kind === 'bed') beds.push(new THREE.Box3().setFromObject(G).getCenter(new THREE.Vector3())); });
    var CLOTH = ['#ECE6DA', '#D6CCBB', '#B7A994', '#8C7B68', '#5B5650', '#2F3A4B', '#E9E9E6', '#6F7352', '#A88B6A'];
    var BOOK = ['#E8E2D6', '#C9BBA5', '#8E7D69', '#4B4641', '#2F3A4B', '#7A432D', '#D8D2C6', '#565C3E'];
    function item(list, x, y, z, w, h, d, ry, col) { list.push({ p: new THREE.Vector3(x, y + h / 2, z), s: new THREE.Vector3(w, h, d), r: ry, c: new THREE.Color(col) }); }
    plates.forEach(function (q) {
      var dx = q.x1 - q.x0, dz = q.z1 - q.z0, alongX = dx >= dz, L = Math.max(dx, dz), D = Math.min(dx, dz);
      var cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, ry = alongX ? 0 : Math.PI / 2;
      function at(t, off) { return alongX ? [q.x0 + t, cz + (off || 0)] : [cx + (off || 0), q.z0 + t]; }
      var room = roomAt(cx, q.y, cz, { service: 1, bedroom: 1 }), dress = (room && /dress|closet|wardrobe/i.test(room.name || '')) || roomTypeAt(cx, q.y, cz) === 'bedroom'
        || beds.some(function (bc) { return Math.abs(bc.y - q.y) < 2 && Math.hypot(bc.x - cx, bc.z - cz) < 7; }); // a closet beside a bedroom
      if (q.hy > 0.66 && q.hy < 0.84 && D >= 0.33 && D <= 1.6 && L >= 0.8 && !q.covered && (D <= 0.95 ? q.gap > 0.35 : L >= 1.6)) { // a desk (or an L desk)
        /* (the owner, 2026-12-18, "the rest of the furniture in 4067": every desk stood bare) the bedside
           lamp, two books lying flat and a small bowl along the wall side, each on a free part of the top:
           the top is sampled every 10 cm and a spot counts when nothing (a hutch shelf or its top) stands within 1 m
           over it, so an L desk with shelves in its corner is dressed on its open leg; ?deskDress=0 leaves them bare */
        if (!DESK_DRESS || desks.some(function (d) { return Math.hypot(d.x - cx, d.z - cz) < 0.6 && Math.abs(d.y - q.y) < 0.2; })) return;
        var bk = deskBack(cx, q.y + 0.25, cz, alongX), box = new THREE.Box3(new THREE.Vector3(q.x0 - 0.1, q.y - 0.05, q.z0 - 0.1), new THREE.Vector3(q.x1 + 0.1, q.y + 1.05, q.z1 + 0.1));
        var near = deskSolids.filter(function (o) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); return box.intersectsBox(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); });
        var free = {}, NS = Math.floor(L / 0.1), ND = Math.floor(D / 0.1);
        for (var si = 1; si < NS; si++) for (var sj = 1; sj < ND; sj++) {
          var sp = at(si * 0.1 + (L - NS * 0.1) / 2, -D / 2 + sj * 0.1 + (D - ND * 0.1) / 2);
          deskRay.set(new THREE.Vector3(sp[0], q.y + 1.0, sp[1]), new THREE.Vector3(0, -1, 0)); deskRay.far = 1.1;
          var dh = deskRay.intersectObjects(near, false)[0];
          if (dh && Math.abs(dh.point.y - q.y) < 0.012) free[si + ',' + sj] = sp;
        }
        function roomy(si, sj, r) { for (var a2 = -r; a2 <= r; a2++) for (var b2 = -r; b2 <= r; b2++) if (!free[(si + a2) + ',' + (sj + b2)]) return false; return true; }
        // the wall side is sj high when bk > 0 (offsets grow with sj); rows 1-2 from that edge
        var rows = bk > 0 ? [ND - 2, ND - 3] : [2, 3], used = [];
        function spot(r, from, dir) { // the first roomy spot from one end, clear of the pieces already set
          for (var k = 0; k < NS; k++) { var si2 = from + dir * k; if (si2 < 1 || si2 >= NS) break;
            for (var ri = 0; ri < rows.length; ri++) { var sj2 = rows[ri]; if (roomy(si2, sj2, r) && used.every(function (u) { return Math.abs(u - si2) > r + 2; })) { used.push(si2); return free[si2 + ',' + sj2]; } } }
          return null;
        }
        var le = spot(1, NS - 2, -1), lb = spot(1, 2, 1), vb = L > 1.05 ? spot(1, Math.round(NS / 2), 1) : null, placed = [];
        if (!le && !lb) return; // the board under the top, or no room: the plate just above is tried
        desks.push({ x: cx, y: q.y, z: cz });
        if (le) { bedsideLamp(realGroup, le[0], q.y, le[1], 0.85); placed.push('lamp'); }
        if (lb) { item(hard, lb[0], q.y, lb[1], 0.3, 0.032, 0.22, ry + 0.1, '#E8E2D6'); item(hard, lb[0], q.y + 0.032, lb[1], 0.25, 0.026, 0.18, ry - 0.07, '#B7A994'); placed.push('books'); }
        if (vb) { vessel(realGroup, 'bowl', mt.sage || mt.ceramic, vb[0], q.y, vb[1], 0.55); placed.push('bowl'); }
        (window.__walk ? (window.__walk.desks = window.__walk.desks || []) : []).push({ x: +cx.toFixed(2), y: +q.y.toFixed(2), z: +cz.toFixed(2), L: +L.toFixed(2), D: +D.toFixed(2), back: bk, free: Object.keys(free).length, put: placed.join('+') });
        return;
      }
      if (q.hy < 0.25 || q.hy > 2.05 || D < 0.2 || D > 0.75 || L < 0.25 || q.gap < 0.18 || q.gap > 0.62) return;
      var t = 0.05, depth = Math.min(D - 0.08, 0.32), H = q.gap;
      while (t < L - 0.12) {
        var pick = rnd(), p2;
        if (pick < 0.18) { t += 0.12 + rnd() * 0.15; continue; } // a gap
        if (dress) {
          if (pick < 0.75) { // a stack of folded clothes
            var w = 0.28 + rnd() * 0.06; if (t + w > L - 0.04) break;
            var col = CLOTH[(rnd() * CLOTH.length) | 0], k = Math.max(1, Math.min(6, Math.floor((H - 0.04) / 0.055 * (0.5 + rnd() * 0.5)))), yy = q.y;
            p2 = at(t + w / 2);
            for (var j = 0; j < k; j++) { var th = 0.045 + rnd() * 0.015, c2 = rnd() < 0.6 ? col : CLOTH[(rnd() * CLOTH.length) | 0]; item(soft, p2[0], yy, p2[1], w - rnd() * 0.02, th, depth - rnd() * 0.03, ry + (rnd() - 0.5) * 0.06, c2); yy += th; }
            t += w + 0.04;
          } else { // a linen storage box
            var bw = 0.32, bh = Math.min(0.24, H - 0.04); if (t + bw > L - 0.04) break;
            p2 = at(t + bw / 2); item(hard, p2[0], q.y, p2[1], bw, bh, depth, ry, '#CFC4B1'); t += bw + 0.04;
          }
        } else {
          if (pick < 0.7) { // a row of books standing
            var nb = 4 + ((rnd() * 7) | 0), x = t;
            for (var bI = 0; bI < nb; bI++) { var bt = 0.022 + rnd() * 0.02, bh2 = Math.min(H - 0.03, 0.18 + rnd() * 0.09); if (x + bt > L - 0.04) break; p2 = at(x + bt / 2); item(hard, p2[0], q.y, p2[1], bt, bh2, Math.min(depth, 0.15 + rnd() * 0.06), ry, BOOK[(rnd() * BOOK.length) | 0]); x += bt + 0.002; }
            t = x + 0.05;
          } else { // a vase or a low bowl
            p2 = at(t + 0.1); if (H > 0.24) vessel(realGroup, rnd() < 0.5 ? 'round' : 'tall', rnd() < 0.5 ? (mt.ink || mt.ceramic) : mt.ceramic, p2[0], q.y, p2[1], Math.min(1, (H - 0.03) / 0.34)); else vessel(realGroup, 'bowl', mt.sage || mt.ceramic, p2[0], q.y, p2[1], 0.7);
            t += 0.26;
          }
        }
      }
    });
    var M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    [[soft, 0.95, 0.06], [hard, 0.7, 0.004]].forEach(function (set) {
      var list = set[0]; if (!list.length) return;
      var mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: set[1], clippingPlanes: [cutPlane] });
      /* Books and boxes: the 4 mm rounding on a unit box shrank under 0.1 mm once scaled to a book,
         so a plain box looks the same at 12 triangles instead of 300 (579 books were 174k triangles
         in one 4006 view). Folded clothes keep a visible softness on a coarser rounded box. */
      var im = new THREE.InstancedMesh(set[0] === hard ? new THREE.BoxGeometry(1, 1, 1) : rboxGeo(1, 1, 1, set[2], 3), mat, list.length);
      list.forEach(function (it, i) { Q.setFromAxisAngle(up, it.r); M4.compose(it.p, Q, it.s); im.setMatrixAt(i, M4); im.setColorAt(i, it.c); });
      im.castShadow = false; im.receiveShadow = true; realGroup.add(im);
    });
  }

  /* Sanitary ware. The Revit fixtures arrive merged per bucket, so in each wet room the china is
     cut into pieces (triangles touching within 6 cm), each piece is oriented by the wall it hangs
     on, and classified by its size in that frame: wider than deep at counter height = a basin,
     deeper than wide and low = a WC; bathtubs, trays and the rest stay. Basins become a floating
     walnut vanity with a Calacatta top, an oval vessel and a brushed brass mixer (on an existing
     counter: the vessel and mixer only); WCs become wall-hung with a brass flush plate. The
     original triangles move to a mesh shown only when the realistic furniture is off. */
  function replaceSanitary(mt) {
    if (!wetMeshes.length) return;
    scene.updateMatrixWorld(true);
    var china = new THREE.MeshStandardMaterial({ color: 0xF8F7F4, roughness: 0.12, envMapIntensity: 1.1, clippingPlanes: [cutPlane] });
    var brass = mt.brass, walls = [], up = new THREE.Vector3(0, 1, 0), rc = new THREE.Raycaster();
    ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material !== glassMat && o.material.side !== THREE.BackSide) walls.push(o); }); });
    var T = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), counterMeshes = [], mirrorHosts = [];
    /* Only the meshes whose world box comes within r of a point: every probe below (mirror edges,
       counter edges, the wall reach) cast up to 200 rays one after another against every wall and
       furniture mesh of the villa, 3 s of the 4006 load. The boxes are measured once. */
    function nearMeshes(list, p, r) {
      return list.filter(function (o) {
        var wb = o.userData.sanBox || (o.userData.sanBox = new THREE.Box3().setFromObject(o));
        return p.x > wb.min.x - r && p.x < wb.max.x + r && p.y > wb.min.y - r && p.y < wb.max.y + r && p.z > wb.min.z - r && p.z < wb.max.z + r;
      });
    }
    /* The triangles of those meshes inside the cube of half-size r round p, copied in world space
       into one or two small meshes (front-sided and double-sided kept apart, so a ray sees exactly
       the faces it saw before). A wall bucket holds a whole level: 200 rays on the full bucket
       took seconds, on the copy a few milliseconds. */
    var pxA = new THREE.Vector3(), pxB = new THREE.Vector3(), pxC = new THREE.Vector3();
    function localProxy(list, p, r) {
      var sides = { front: [], both: [] };
      nearMeshes(list, p, r).forEach(function (o) {
        var g = o.geometry, pa = g.attributes.position, ix = g.index, n = ix ? ix.count : pa.count;
        var flip = o.matrixWorld.determinant() < 0, out = o.material.side === THREE.DoubleSide ? sides.both : sides.front;
        for (var i = 0; i + 2 < n; i += 3) {
          pxA.fromBufferAttribute(pa, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld);
          pxB.fromBufferAttribute(pa, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
          pxC.fromBufferAttribute(pa, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
          if (Math.max(pxA.x, pxB.x, pxC.x) < p.x - r || Math.min(pxA.x, pxB.x, pxC.x) > p.x + r ||
            Math.max(pxA.y, pxB.y, pxC.y) < p.y - r || Math.min(pxA.y, pxB.y, pxC.y) > p.y + r ||
            Math.max(pxA.z, pxB.z, pxC.z) < p.z - r || Math.min(pxA.z, pxB.z, pxC.z) > p.z + r) continue;
          var q = flip ? [pxA, pxC, pxB] : [pxA, pxB, pxC];
          for (var k = 0; k < 3; k++) out.push(q[k].x, q[k].y, q[k].z);
        }
      });
      return [['front', THREE.FrontSide], ['both', THREE.DoubleSide]].filter(function (e) { return sides[e[0]].length; }).map(function (e) {
        var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(sides[e[0]], 3));
        var mm = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ side: e[1] })); mm.updateMatrixWorld(true);
        return mm;
      });
    }
    function freeProxy(list) { list.forEach(function (mm) { mm.geometry.dispose(); mm.material.dispose(); }); }
    ['wall', 'ext', 'arch', 'furn'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.visible && o.material !== glassMat && o.material.side !== THREE.BackSide) mirrorHosts.push(o); }); });
    meshGroups.furn.traverse(function (o) { if (o.isMesh && o.visible && !o.userData.keepRevit && !o.userData.kitchenSource && o.material.side !== THREE.BackSide && !wetMeshes.some(function (w2) { return w2.m === o; })) counterMeshes.push(o); });
    // bathrooms that Revit only labels (no room polygon): within 3.5 m of a bath / WC label
    var bathNotes = [];
    D.levels.forEach(function (L) { var fy2 = L.elevation + (L._slabTop || 0); (L.notes || []).forEach(function (q) { if (/bath|toil|\bwc\b|powder|wash|حمام|دورة|مغسل/i.test((q.name || '') + ' ' + (q.nameAr || ''))) bathNotes.push({ x: q.x - CX, z: -(q.y - CY), fy: fy2 }); }); });
    function noteWet(x, y, z) { return bathNotes.some(function (q) { return y > q.fy - 0.2 && y < q.fy + 3 && (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z) < 12.25; }); }
    function sanitaryZone(x, y, z) {
      var L = levelAt(y), rm = L.rooms.find(function (r) { return r.poly && inPoly(x + CX, -z + CY, r.poly); });
      if (rm) return rm.type === 'wet' || (rm.type === 'service' && /wash|مغسل/i.test(rm.name + ' ' + (rm.nameAr || '')));
      if (/^(bedroom|majlis|living)$/.test(roomTypeAt(x, y, z))) return false;
      return bathNotes.some(function (q) {
        var dx = q.x - x, dz = q.z - z, len = Math.hypot(dx, dz);
        if (y <= q.fy - 0.2 || y >= q.fy + 3 || len >= 3.5) return false;
        if (len < 0.12) return true;
        // A bath label on the other side of a wall must not claim furniture in this room.
        rc.set(new THREE.Vector3(x, q.fy + 1.1, z), new THREE.Vector3(dx / len, 0, dz / len));
        rc.near = 0.07; rc.far = len - 0.03;
        var blocked = rc.intersectObjects(walls, false).length > 0;
        rc.near = 0;
        return !blocked;
      });
    }
    if (!MESH.fixtureCategories && bathNotes.length) counterMeshes.forEach(function (o) {
      if (o.geometry.index || !o.geometry.attributes.normal) return;
      var bb = new THREE.Box3().setFromObject(o); if (bathNotes.some(function (q) { return bb.min.x < q.x + 3.5 && bb.max.x > q.x - 3.5 && bb.min.z < q.z + 3.5 && bb.max.z > q.z - 3.5 && bb.min.y < q.fy + 1.5 && bb.max.y > q.fy; })) wetMeshes.push({ m: o, kind: 'extra' });
    });
    wetMeshes.forEach(function (wmI, mi) {
      var m = wmI.m, pa = m.geometry.attributes.position, lk = m.userData.bk && lookOf(m.userData.bk);
      var tubNamed = lk && /bathtub|bath tub|vasca|بانيو/i.test(lk.name || '');
      for (var t = 0; t < pa.count; t += 3) {
        a.fromBufferAttribute(pa, t).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pa, t + 1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(pa, t + 2).applyMatrix4(m.matrixWorld);
        if (wmI.kind === 'extra' && !noteWet((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3)) continue;
        T.push({ mi: mi, t: t, cls: wmI.kind === 'extra' ? 'x' : 'c', fixture: wmI.fixture, tubNamed: tubNamed, chrome: wmI.kind === 'chrome', x0: Math.min(a.x, b.x, c.x), x1: Math.max(a.x, b.x, c.x), y0: Math.min(a.y, b.y, c.y), y1: Math.max(a.y, b.y, c.y), z0: Math.min(a.z, b.z, c.z), z1: Math.max(a.z, b.z, c.z), pts: [a.clone(), b.clone(), c.clone()] });
      }
    });
    // pieces: union triangles of china whose boxes touch (6 cm grid)
    var par = T.map(function (_, i) { return i; }), cell = {}, G = 0.06;
    function find(i) { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }
    T.forEach(function (t, i) {
      if (t.chrome) return;
      for (var x = Math.floor(t.x0 / G); x <= Math.floor(t.x1 / G); x++) for (var y = Math.floor(t.y0 / G); y <= Math.floor(t.y1 / G); y++) for (var z = Math.floor(t.z0 / G); z <= Math.floor(t.z1 / G); z++) {
        var k = t.cls + ':' + (t.fixture || '') + ':' + x + ',' + y + ',' + z; if (cell[k] == null) cell[k] = i; else { var r1 = find(cell[k]), r2 = find(i); if (r1 !== r2) par[r1] = r2; }
      }
    });
    var pieces = {};
    T.forEach(function (t, i) { if (t.chrome) return; var r = find(i), P = pieces[r] || (pieces[r] = { cls: t.cls, fixture: t.fixture, tris: [], x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }); P.tubNamed = P.tubNamed || t.tubNamed; P.tris.push(i); P.x0 = Math.min(P.x0, t.x0); P.x1 = Math.max(P.x1, t.x1); P.y0 = Math.min(P.y0, t.y0); P.y1 = Math.max(P.y1, t.y1); P.z0 = Math.min(P.z0, t.z0); P.z1 = Math.max(P.z1, t.z1); });
    var drop = {}, toBrass = {}, slabs = [], cutBoxes = []; // triangles moved to the original-only mesh / turned to brass
    /* Two passes over the pieces: the first only finds the WCs (where each one stands), the second
       builds, so a vanity is sized knowing the WC beside it. */
    var scanning = true, wcSpots = [];
    function doPiece(r) {
      var P = pieces[r], cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2, L = levelAt(P.y0 + 0.05), fy = L.elevation + (L._slabTop || 0);
      var dbg = lastDbg = { x: +cx.toFixed(2), z: +cz.toFixed(2), y: +fy.toFixed(2), cls: P.cls, fx: P.fixture || '', box: [+(P.x1 - P.x0).toFixed(2), +(P.y0 - fy).toFixed(2), +(P.y1 - fy).toFixed(2), +(P.z1 - P.z0).toFixed(2)], n: P.tris.length };
      if (!sanitaryZone(cx, P.y0 + 0.05, cz)) { dbg.r = 'room'; return; }
      var hy0 = P.y0 - fy, hy1 = P.y1 - fy;
      if (P.cls === 'c' && Math.max(P.x1 - P.x0, P.z1 - P.z0, P.y1 - P.y0) < 0.35 && hy0 > 0.5) { if (!scanning) P.tris.forEach(function (i) { toBrass[i] = 1; }); return; } // a small china fitting (mixer, tap): brushed brass
      if (!scanning && (P.fixture || P.tubNamed) && hy0 < 0.15 && hy1 > 0.4 && hy1 < 0.8 && Math.max(P.x1 - P.x0, P.z1 - P.z0) > 1.2) {
        var sx = 0, sz = 0, nP = 0, cxx = 0, czz = 0, cxz = 0;
        P.tris.forEach(function (i) { T[i].pts.forEach(function (q) { sx += q.x; sz += q.z; nP++; }); }); sx /= nP; sz /= nP;
        P.tris.forEach(function (i) { T[i].pts.forEach(function (q) { var ax = q.x - sx, az = q.z - sz; cxx += ax * ax; czz += az * az; cxz += ax * az; }); });
        var th = 0.5 * Math.atan2(2 * cxz, cxx - czz), ux = Math.cos(th), uz = Math.sin(th), l0 = 1e9, l1 = -1e9, s0 = 1e9, s1 = -1e9;
        P.tris.forEach(function (i) { T[i].pts.forEach(function (q) { var lu = (q.x - sx) * ux + (q.z - sz) * uz, lv = -(q.x - sx) * uz + (q.z - sz) * ux; l0 = Math.min(l0, lu); l1 = Math.max(l1, lu); s0 = Math.min(s0, lv); s1 = Math.max(s1, lv); }); });
        var TL = l1 - l0, TW = s1 - s0;
        if (TL > 1.3 && TL < 2.2 && TW > 0.6 && TW < 1.05) {
          sanitaryLog.push({ x: cx, z: cz, y: fy, kind: 'tub' });
          var Gt = new THREE.Group(); Gt.position.y = fy; // centred on the tub, long axis = its principal axis
          Gt.position.x = sx + ux * (l0 + l1) / 2 - uz * (s0 + s1) / 2; Gt.position.z = sz + uz * (l0 + l1) / 2 + ux * (s0 + s1) / 2;
          Gt.rotation.y = -th; realGroup.add(Gt);
          var tub = new THREE.Mesh(tubGeo(), china); tub.scale.set(TL - 0.02, Math.min(Math.max(hy1, 0.55), 0.62) / 0.6, TW - 0.02); tub.castShadow = tub.receiveShadow = true; Gt.add(tub);
          // a freestanding brass filler at one end
          var fl = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.95, 20), brass); fl.position.set(TL / 2 + 0.16, 0.475, 0); fl.castShadow = true; Gt.add(fl);
          var arc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.013, 12, 28, Math.PI), brass); arc.position.set(TL / 2 + 0.05, 0.95, 0); arc.castShadow = true; Gt.add(arc);
          var bs = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 24), brass); bs.position.set(TL / 2 + 0.16, 0.006, 0); Gt.add(bs);
          P.tris.forEach(function (i) { drop[i] = 1; }); return;
        }
      }
      var ext = Math.max(P.x1 - P.x0, P.z1 - P.z0), lowTray = P.cls === 'c' && hy0 < 0.08 && hy1 < 0.3 && ext >= 0.6 && ext <= 1.6; // a wudu foot basin
      if (P.tris.length < 12 || hy1 > 1.3 || (hy1 < 0.3 && !lowTray) || (ext > 1.0 && !lowTray)) return;
      /* The wall it stands against, and what it is. Every wall face around it (8 rays at mid height)
         is a candidate frame, not just the nearest: a WC in a corner is nearer the side wall than
         the wall its cistern is on, and read from the side it is wider than deep, i.e. a basin
         (the guest toilet of villa 4067 got a second vanity). In each frame the shape and the
         height profile decide: a WC is deeper than wide, stands on the floor, and is either low
         all over (concealed cistern) or high at the back (cistern) and low at the front (bowl);
         a basin is wider than deep with a level top. A WC reading in any frame wins. */
      var o = new THREE.Vector3(cx, Math.min(fy + hy1 - 0.05, fy + 0.7), cz), frames = [];
      for (var k2 = 0; k2 < 8; k2++) {
        var ang = k2 * Math.PI / 4, d = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)); rc.set(o, d); rc.far = 1.2;
        var h = rc.intersectObjects(walls, false)[0]; if (!h) continue;
        var nn = h.face.normal.clone().transformDirection(h.object.matrixWorld); nn.y = 0; if (nn.lengthSq() < 0.5) continue; nn.normalize(); if (nn.dot(d) > 0) nn.negate();
        if (frames.some(function (f2) { return f2.F.dot(nn) > 0.97 && Math.abs(f2.dist - h.distance) < 0.1; })) continue;
        frames.push({ F: nn, O: h.point.clone(), dist: h.distance });
      }
      if (!frames.length) { dbg.r = 'nowall'; return; }
      frames.forEach(function (f2) {
        var F2 = f2.F, X2 = new THREE.Vector3().crossVectors(up, F2), O2 = f2.O; O2.y = fy;
        var w0 = 1e9, w1 = -1e9, d0 = 1e9, d1 = -1e9, pts = [];
        P.tris.forEach(function (i) { T[i].pts.forEach(function (q) { var lx = (q.x - O2.x) * X2.x + (q.z - O2.z) * X2.z, lz = (q.x - O2.x) * F2.x + (q.z - O2.z) * F2.z; pts.push([lz, q.y - fy]); w0 = Math.min(w0, lx); w1 = Math.max(w1, lx); d0 = Math.min(d0, lz); d1 = Math.max(d1, lz); }); });
        var mid = (d0 + d1) / 2, front = 0, back = 0; pts.forEach(function (q) { if (q[0] > mid) front = Math.max(front, q[1]); else back = Math.max(back, q[1]); });
        var W = w1 - w0, Dp = d1 - d0, k = '';
        if (d0 <= 0.25) {
          if (Dp > W * 1.1 && hy0 < 0.45 && hy1 < 1.15 && W > 0.28 && W < 0.6 && Dp > 0.42 && Dp < 0.9 && (hy1 < 0.55 || front < back - 0.2)) k = 'wc';
          else if (W >= Dp * 0.95 && W >= 0.38 && Dp >= 0.28 && hy1 > 0.7 && hy1 < 1.15 && W < 1.3 && Dp < 0.65 && front > hy1 - 0.2) k = 'basin'; // up to 1.30: a Revit vanity unit with its basin (116), rebuilt like a basin
        }
        Object.assign(f2, { X: X2, W: W, Dp: Dp, d0: d0, d1: d1, xm: (w0 + w1) / 2, k: k });
      });
      var pickF = frames.filter(function (f2) { return f2.k === 'wc'; })[0] || frames.filter(function (f2) { return f2.k === 'basin'; }).sort(function (p1, p2) { return p1.dist - p2.dist; })[0] || frames.sort(function (p1, p2) { return p1.dist - p2.dist; })[0];
      var F = pickF.F, X = pickF.X, O = pickF.O, W = pickF.W, Dp = pickF.Dp, xm = pickF.xm, kind = pickF.k, d0 = pickF.d0, d1 = pickF.d1;
      dbg.W = +W.toFixed(2); dbg.D = +Dp.toFixed(2); dbg.d0 = +pickF.d0.toFixed(2); dbg.h = [+hy0.toFixed(2), +hy1.toFixed(2)];
      // a wudu foot basin: a long low china tray on the floor against a wall (its tap low on the wall)
      if (!kind && P.cls === 'c' && pickF.d0 <= 0.25 && hy0 < 0.08 && hy1 < 0.3 && W >= 0.6 && W <= 1.6 && Dp >= 0.3 && Dp <= 0.7) kind = 'wudu';
      if (scanning) { if (kind === 'wc' && d0 <= 0.25) wcSpots.push(new THREE.Vector3(O.x + X.x * xm, fy, O.z + X.z * xm)); return; }
      if (pickF.d0 > 0.25) { dbg.r = 'far'; return; } // not against a wall
      if (P.cls === 'x' && kind !== 'wc') kind = ''; // from other furniture: only a WC is taken
      dbg.k = kind; sanitaryLog.push({ x: cx, z: cz, y: fy, kind: kind, W: W, D: Dp, h: [hy0, hy1], frames: frames.map(function (f2) { return f2.k || '-'; }).join('') });
      if (!kind) return;
      var Gp = new THREE.Group(); Gp.matrixAutoUpdate = false; Gp.matrix.makeBasis(X, up, F).setPosition(O.x + X.x * xm, fy, O.z + X.z * xm); realGroup.add(Gp);
      function mirrorOver(lx, w, y0, h, framed) { // a real mirror on the face standing on the wall above the basin
        if (!THREE.Reflector) return;
        var ctrW = new THREE.Vector3(lx, y0 + h / 2, 0).applyMatrix4(Gp.matrix);
        if (mirrorGroup.children.some(function (mm) { return mm.position.distanceTo(ctrW) < 1.0; })) return; // one is there already
        var back = F.clone().negate(), hosts = localProxy(mirrorHosts, ctrW, 3.2);
        function depthAt(x, y) { rc.set(new THREE.Vector3(x, y, 0.7).applyMatrix4(Gp.matrix), back); rc.far = 1.2; var hh = rc.intersectObjects(hosts, false)[0]; return hh ? hh : null; }
        var c0 = depthAt(lx, y0 + h / 2); if (!c0) { freeProxy(hosts); return; }
        // a panel modelled where the mirror goes: follow its face to its edges
        var x0 = lx, x1 = lx, ya = y0 + h / 2, yb = ya, d0 = c0.distance, st;
        function same(hh) { return hh && Math.abs(hh.distance - d0) < 0.008; }
        for (st = 0; st < 60 && same(depthAt(x0 - 0.04, ya)); st++) x0 -= 0.04;
        for (st = 0; st < 60 && same(depthAt(x1 + 0.04, ya)); st++) x1 += 0.04;
        for (st = 0; st < 40 && same(depthAt((x0 + x1) / 2, ya - 0.04)); st++) ya -= 0.04;
        for (st = 0; st < 40 && same(depthAt((x0 + x1) / 2, yb + 0.04)); st++) yb += 0.04;
        freeProxy(hosts);
        var panel = x1 - x0 > 0.4 && yb - ya > 0.4 && x1 - x0 < 3.5;
        if (panel) { lx = (x0 + x1) / 2; w = x1 - x0 - 0.01; y0 = ya; h = yb - ya - 0.01; framed = false; }
        var pr = Math.min(1, 2 / Math.max(w, h));
        var mir = new THREE.Reflector(new THREE.PlaneGeometry(w, h), { color: 0x76787A, clipBias: 0.003, textureWidth: Math.round(512 * w * pr), textureHeight: Math.round(512 * h * pr) });
        var pW = new THREE.Vector3(lx, y0 + h / 2, 0).applyMatrix4(Gp.matrix);
                mir.position.set(pW.x, fy + y0 + h / 2, pW.z); var dd = (c0.point.x - pW.x) * F.x + (c0.point.z - pW.z) * F.z; mir.position.addScaledVector(F, dd + 0.006);
        mir.lookAt(mir.position.clone().add(F));
        var ob = mir.onBeforeRender; mir.onBeforeRender = function (r, sc2) { if (sc2.overrideMaterial) return; ob.apply(this, arguments); };
        mirrorGroup.add(mir); mirrorStandIn(mir);
        if (panel && mirrorBrassFrame(mir, w, h, F, false)) framed = true;
        if (framed) [[0, h / 2 + 0.008, w + 0.032, 0.016], [0, -h / 2 - 0.008, w + 0.032, 0.016], [-w / 2 - 0.008, 0, 0.016, h], [w / 2 + 0.008, 0, 0.016, h]].forEach(function (q) { // thin brass frame
          var fb = new THREE.Mesh(new THREE.BoxGeometry(q[2], q[3], 0.014), brass); fb.position.copy(mir.position); fb.quaternion.copy(mir.quaternion); fb.translateX(q[0]); fb.translateY(q[1]); realGroup.add(fb);
        });
      }
      function add(geo, mat, x, y, z, sx, sy, sz) { var mm = new THREE.Mesh(geo, mat); mm.position.set(x, y, z); if (sx) mm.scale.set(sx, sy, sz); mm.castShadow = mm.receiveShadow = true; Gp.add(mm); return mm; }
      if (kind === 'wudu') { // Revit's size and place; a Calacatta kerb 18 cm high round a sunken china tray, brass drain
        var ww = Math.max(W, 0.7), wd = Math.min(Math.max(Dp, 0.4), 0.55), kh = 0.18, kt = 0.05;
        add(rboxGeo(ww, kh, kt, 0.006), mt.calacatta, 0, kh / 2, wd - kt / 2); // front kerb
        add(rboxGeo(ww, kh, kt, 0.006), mt.calacatta, 0, kh / 2, kt / 2); // back
        add(rboxGeo(kt, kh, wd - 2 * kt, 0.006), mt.calacatta, -ww / 2 + kt / 2, kh / 2, wd / 2);
        add(rboxGeo(kt, kh, wd - 2 * kt, 0.006), mt.calacatta, ww / 2 - kt / 2, kh / 2, wd / 2);
        add(rboxGeo(ww - 2 * kt, 0.04, wd - 2 * kt, 0.01), china, 0, 0.02 + 0.02, wd / 2); // tray floor, 4 cm up
        add(new THREE.CylinderGeometry(0.035, 0.035, 0.004, 28), brass, 0, 0.062, wd / 2); // drain
        P.tris.forEach(function (i) { drop[i] = 1; }); return;
      }
      if (kind === 'basin') {
        // its wall gets tiled (maskWashAreas): a strip up to 0.9 m each side and 1 m deep, stopped by
        // the walls around the basin so it never runs past a corner into the next room
        // measured at 1.3 m and again at 2.35 m (above door heads: a doorway is no gap in the room)
        var wo = new THREE.Vector3(O.x + X.x * xm + F.x * 0.3, 0, O.z + X.z * xm + F.z * 0.3);
        var nearWalls = localProxy(walls, new THREE.Vector3(wo.x, fy + 1.8, wo.z), 2.2); // rays reach at most 1.8 m
        var reach = function (dv, cap) {
          var best = cap;
          [1.3, 2.35].forEach(function (hh0) { wo.y = fy + hh0; rc.set(wo, dv); rc.near = 0; rc.far = cap + 0.3; var hh = rc.intersectObjects(nearWalls, false)[0]; if (hh) best = Math.min(best, hh.distance - 0.05); });
          return Math.max(0, best);
        };
        washSpots.push({ x: O.x + X.x * xm, y: fy, z: O.z + X.z * xm, fx: F.x, fz: F.z,
          l: reach(X.clone().negate(), 0.9), r: reach(X, 0.9), d: Math.min(1, 0.3 + reach(F, 0.7)) });
        // an existing counter around it? (a surface just below the basin's rim, beside it)
        var cTop = null; [1, -1].forEach(function (sg) {
          if (cTop != null) return;
          var po = new THREE.Vector3(O.x + X.x * (xm + sg * (W / 2 + 0.08)) + F.x * (d0 + d1) / 2, P.y1 + 0.1, O.z + X.z * (xm + sg * (W / 2 + 0.08)) + F.z * (d0 + d1) / 2);
          rc.set(po, new THREE.Vector3(0, -1, 0)); rc.far = 0.3;
          var hh = rc.intersectObjects(meshGroups.furn.children.length ? counterMeshes : [], false)[0]; if (hh && hh.point.y > P.y1 - 0.12) cTop = hh.point.y - fy;
        });
        var counter = cTop != null || (hy0 > 0.55 && hy0 < 0.95 && Dp < 0.3), top = cTop != null ? cTop : counter ? hy0 : 0.84;
        /* Vanity size, as a bathroom is planned: 60-90 cm wide (the basin plus 10 cm each side), never
           into a side wall, and 40 cm clear from a WC's centre line to the vanity's edge (the WC's own
           space); 47 cm deep, 40 where the room is too shallow to keep 60 cm clear in front. */
        var bc = new THREE.Vector3(O.x + X.x * xm, fy, O.z + X.z * xm), capL = reach(X.clone().negate(), 0.6), capR = reach(X, 0.6);
        wcSpots.forEach(function (s) {
          if (Math.abs(s.y - fy) > 0.3) return;
          var dx = (s.x - bc.x) * X.x + (s.z - bc.z) * X.z, dz = (s.x - bc.x) * F.x + (s.z - bc.z) * F.z;
          if (dz < -0.15 || dz > 1.2 || Math.abs(dx) > 1.8) return;
          if (dx > 0) capR = Math.min(capR, dx - 0.4); else capL = Math.min(capL, -dx - 0.4);
        });
        capL -= 0.01; capR -= 0.01; // the stone top overhangs the cabinet by 1 cm
        var Wv = Math.max(0.5, Math.min(W > 0.9 ? Math.min(W, 1.2) : Math.min(Math.max(W + 0.2, 0.6), 0.9), capL + capR)); // a whole vanity unit keeps its width
        // centred on the basin when there is room, else slid towards the open side (the bowl stays inside the top)
        var vx = Math.min(Math.max(0, Wv / 2 - capL), capR - Wv / 2);
        vx = Math.max(-(Wv / 2 - 0.2), Math.min(Wv / 2 - 0.2, vx));
        var Dv = reach(F, 1.5) + 0.3 < 1.1 ? 0.4 : 0.47;
        freeProxy(nearWalls);
        vanityLog.push({ x: bc.x, z: bc.z, y: fy, Wv: Wv, Dv: Dv, vx: vx, capL: capL, capR: capR, W: W });
        if (!counter) mirrorOver(vx, Wv - 0.05, top + 0.4, 0.8, true);
        if (!counter) { // floating walnut vanity with a Calacatta top
          add(rboxGeo(Wv, 0.42, Dv, 0.01), mt.walnut, vx, top - 0.02 - 0.21, Dv / 2);
          add(rboxGeo(Wv - 0.06, 0.004, 0.01, 0.001), brass, vx, top - 0.24, Dv + 0.002); // brass reveal between the drawers
          add(rboxGeo(Wv + 0.02, 0.02, Dv + 0.03, 0.004), mt.calacatta, vx, top - 0.01, (Dv + 0.03) / 2);
        }
        var bz = counter ? Math.max(0.18, (d0 + d1) / 2) : Dv * 0.57;
        if (cTop != null) { // on an existing counter: a Calacatta top over the whole counter, the vessel and a brass mixer on it
          var cy0 = fy + cTop, here = Gp.matrix.clone(), inv = new THREE.Matrix4().copy(here).invert();
          var nearCounters = null;
          function onCounter(lx, lz) { nearCounters = nearCounters || localProxy(counterMeshes, new THREE.Vector3(0, cTop, 0.5).applyMatrix4(here), 2.6); var w3 = new THREE.Vector3(lx, cTop + 0.1, lz).applyMatrix4(here); rc.set(w3, new THREE.Vector3(0, -1, 0)); rc.far = 0.16; var hh = rc.intersectObjects(nearCounters, false)[0]; return hh && Math.abs(hh.point.y - cy0) < 0.03; }
          var midz = (d0 + d1) / 2, slab = slabs.filter(function (sl) { var q2 = new THREE.Vector3(0, 0, midz).applyMatrix4(here).applyMatrix4(sl.inv); return Math.abs(q2.x - sl.cx) < sl.w / 2 && q2.z > 0 && q2.z < sl.d; })[0];
          if (!slab) {
            var xa2 = -W / 2, xb2 = W / 2, dz2 = d1;
            for (var st = 0; st < 40 && onCounter(xa2 - 0.05, Math.min(midz, 0.2)); st++) xa2 -= 0.05;
            for (st = 0; st < 40 && onCounter(xb2 + 0.05, Math.min(midz, 0.2)); st++) xb2 += 0.05;
            for (st = 0; st < 20 && onCounter(xa2 + 0.1, dz2 + 0.03); st++) dz2 += 0.03;
            slab = { cx: (xa2 + xb2) / 2, w: xb2 - xa2 + 0.04, d: dz2 + 0.015, inv: inv };
            freeProxy(nearCounters || []);
            slabs.push(slab);
            add(rboxGeo(slab.w, 0.07, slab.d + 0.015, 0.004), mt.calacatta, slab.cx, cTop - 0.005, (slab.d + 0.015) / 2); // deep edge hides the old top
            add(rboxGeo(slab.w, 0.1, 0.02, 0.003), mt.calacatta, slab.cx, cTop + 0.03 + 0.05, 0.01); // upstand
            mirrorOver(0, Math.max(0.6, slab.w - 0.12), cTop + 0.42, 0.85, true);
          }
          var vt = cTop + 0.03, vz = Math.max(0.24, midz);
          add(lathe('bowl', VASES.bowl), china, 0, vt, vz, 1.55, 1.7, 1.2);
          add(new THREE.CylinderGeometry(0.016, 0.019, 0.3, 20), brass, 0, vt + 0.15, vz - 0.2);
          var sp2 = add(new THREE.CylinderGeometry(0.011, 0.011, 0.15, 14), brass, 0, vt + 0.29, vz - 0.13); sp2.rotation.x = Math.PI / 2;
          // the old taps and basin go (only while the realistic furniture is shown)
          cutBoxes.push(new THREE.Box3(new THREE.Vector3(P.x0 - 0.16, cy0 + 0.004, P.z0 - 0.16), new THREE.Vector3(P.x1 + 0.16, cy0 + 0.42, P.z1 + 0.16)));
          P.tris.forEach(function (i) { drop[i] = 1; }); return;
        }
        add(lathe('bowl', VASES.bowl), china, 0, top, bz, 1.55, 1.7, 1.2); // oval vessel basin
        var tz = bz - 0.2; // tall brass mixer behind it
        add(new THREE.CylinderGeometry(0.016, 0.019, 0.3, 20), brass, 0, top + 0.15, tz);
        var sp = add(new THREE.CylinderGeometry(0.011, 0.011, 0.15, 14), brass, 0, top + 0.29, tz + 0.07); sp.rotation.x = Math.PI / 2;
        var lv = add(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10), brass, 0.03, top + 0.25, tz); lv.rotation.z = -1.1;
        // brass taps of the original fittings near this basin go with it
        T.forEach(function (t, i) { if (t.chrome && t.x1 - t.x0 < 0.25 && t.z1 - t.z0 < 0.25 && t.x1 > P.x0 - 0.15 && t.x0 < P.x1 + 0.15 && t.z1 > P.z0 - 0.15 && t.z0 < P.z1 + 0.15 && t.y0 > P.y0 - 0.05 && t.y1 < P.y1 + 0.35) drop[i] = 1; }); // its old taps (small parts only, never the mirror frame)
      } else { // wall-hung WC: a rimless pan 36 x 55 cm, seat at 42 cm, bowl clear of the floor; the cistern is
        // concealed in the wall (only its brass flush plate shows, at 1 m), so nothing behind the pan stands above the seat
        add(rboxGeo(0.3, 0.29, 0.17, 0.05), china, 0, 0.255, 0.085); // the pan's back against the wall
        add(lathe('wcPan', WC_PAN), china, 0, 0.1, 0.3, 1, 1, 1.4); // the bowl, oval in plan
        add(new THREE.CylinderGeometry(0.184, 0.184, 0.02, 48), china, 0, 0.41, 0.3, 1, 1, 1.4); // slim seat
        add(new THREE.CylinderGeometry(0.178, 0.18, 0.016, 48), china, 0, 0.428, 0.295, 1, 1, 1.4); // closed lid
        add(rboxGeo(0.24, 0.16, 0.012, 0.01), brass, 0, 1.02, 0.006);
        add(rboxGeo(0.07, 0.1, 0.004, 0.006), mt.ink || brass, -0.045, 1.02, 0.014); add(rboxGeo(0.07, 0.1, 0.004, 0.006), mt.ink || brass, 0.045, 1.02, 0.014);
      }
      P.tris.forEach(function (i) { drop[i] = 1; });
    }
    var lastDbg = null;
    Object.keys(pieces).forEach(doPiece); scanning = false;
    Object.keys(pieces).forEach(function (r) { doPiece(r); if (lastDbg && !lastDbg.k) sanitarySkip.push(lastDbg); });
    // old taps on replaced counters: triangles wholly inside a basin's box move to the original-only mesh
    T.forEach(function (t, i) { if (t.chrome && cutBoxes.some(function (cb) { return cb.containsPoint(new THREE.Vector3(t.x0, t.y0, t.z0)) && cb.containsPoint(new THREE.Vector3(t.x1, t.y1, t.z1)); })) drop[i] = 1; });
    Object.keys(toBrass).forEach(function (i) { var t = T[i]; if (cutBoxes.some(function (cb) { return cb.containsPoint(new THREE.Vector3(t.x0, t.y0, t.z0)) && cb.containsPoint(new THREE.Vector3(t.x1, t.y1, t.z1)); })) { delete toBrass[i]; drop[i] = 1; } });
    function inCut(w) { // a small triangle centred in a replaced basin's box (taps reach down through the counter)
      var ctr = new THREE.Vector3().add(w[0]).add(w[1]).add(w[2]).divideScalar(3), bx = new THREE.Box3().setFromPoints(w), sz = bx.getSize(new THREE.Vector3());
      return Math.max(sz.x, sz.z) < 0.25 && sz.y < 0.5 && cutBoxes.some(function (cb) { return cb.containsPoint(ctr); }) &&
        sanitaryZone(ctr.x, ctr.y, ctr.z);
    }
    var cutCands = counterMeshes.slice(); Object.keys(meshGroups).filter(function (k) { return ['furn', 'floor', 'ceil', 'wall', 'pave'].indexOf(k) < 0; }).forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.visible && o.material.side !== THREE.BackSide) cutCands.push(o); }); });
    if (!MESH.fixtureCategories && cutBoxes.length) cutCands.forEach(function (m) {
      var g = m.geometry;
      if (g.index) { // indexed (arch, ext): cut triangles collapse in place; the original-only mesh keeps them
        var bb0 = new THREE.Box3().setFromObject(m); if (!cutBoxes.some(function (cb) { return cb.intersectsBox(bb0); })) return;
        var ix = g.index.array, pa0 = g.attributes.position, cutI = [], w = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        for (var t0 = 0; t0 < ix.length; t0 += 3) {
          for (var k0 = 0; k0 < 3; k0++) w[k0].fromBufferAttribute(pa0, ix[t0 + k0]).applyMatrix4(m.matrixWorld);
          if (inCut(w)) { cutI.push(ix[t0], ix[t0 + 1], ix[t0 + 2]); ix[t0 + 1] = ix[t0 + 2] = ix[t0]; }
        }
        if (cutI.length) { g.index.needsUpdate = true; var gi = new THREE.BufferGeometry(); Object.keys(g.attributes).forEach(function (an) { gi.setAttribute(an, g.attributes[an]); }); gi.setIndex(cutI); var oi = new THREE.Mesh(gi, m.material); oi.visible = !S.realFurn; m.parent.add(oi); wetOrig.push(oi); }
        return;
      }
      if (!g.attributes.normal) return;
      var bb = new THREE.Box3().setFromObject(m); if (!cutBoxes.some(function (cb) { return cb.intersectsBox(bb); })) return;
      var pa = g.attributes.position, na = g.attributes.normal, kV = [], kN = [], cV = [], cN = [], v3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (var t = 0; t < pa.count; t += 3) {
        for (var k = 0; k < 3; k++) v3[k].fromBufferAttribute(pa, t + k).applyMatrix4(m.matrixWorld);
        var cut = inCut(v3), V = cut ? cV : kV, N = cut ? cN : kN;
        for (k = 0; k < 3; k++) { V.push(pa.getX(t + k), pa.getY(t + k), pa.getZ(t + k)); N.push(na.getX(t + k), na.getY(t + k), na.getZ(t + k)); }
      }
      if (!cV.length) return;
      var g1 = new THREE.BufferGeometry(); g1.setAttribute('position', new THREE.Float32BufferAttribute(cV, 3)); g1.setAttribute('normal', new THREE.Float32BufferAttribute(cN, 3));
      var om2 = new THREE.Mesh(g1, m.material); om2.visible = !S.realFurn; m.parent.add(om2); wetOrig.push(om2);
      var g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(kV, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(kN, 3)); swapGeo(m, g2);
    });
    // split each wet mesh: kept triangles stay, replaced ones go to a mesh shown only without realistic furniture
    var dropBy = {}, brassBy = {};
    Object.keys(drop).forEach(function (i) { var t = T[i]; (dropBy[t.mi] || (dropBy[t.mi] = {}))[t.t] = 1; });
    Object.keys(toBrass).forEach(function (i) { var t = T[i]; (brassBy[t.mi] || (brassBy[t.mi] = {}))[t.t] = 1; });
    wetMeshes.forEach(function (wmI, mi) {
      var dS = dropBy[mi] || {}, bS = brassBy[mi] || {}; if (!dropBy[mi] && !brassBy[mi]) return;
      var m = wmI.m, pa = m.geometry.attributes.position, na = m.geometry.attributes.normal, keepV = [], keepN = [], gonV = [], gonN = [], brV = [], brN = [];
      for (var t = 0; t < pa.count; t += 3) {
        var gone = dS[t], br = !gone && bS[t], V = gone ? gonV : br ? brV : keepV, N = gone ? gonN : br ? brN : keepN;
        for (var k = 0; k < 3; k++) { V.push(pa.getX(t + k), pa.getY(t + k), pa.getZ(t + k)); N.push(na.getX(t + k), na.getY(t + k), na.getZ(t + k)); }
      }
      function geo(V2, N2) { var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V2, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N2, 3)); return g; }
      if (gonV.length) { var om = new THREE.Mesh(geo(gonV, gonN), m.material); om.visible = !S.realFurn; m.parent.add(om); wetOrig.push(om); }
      if (brV.length) { var bm = new THREE.Mesh(geo(brV, brN), brass); bm.castShadow = true; m.parent.add(bm); }
      swapGeo(m, geo(keepV, keepN));
    });
  }
  var tubG = null;
  function tubGeo() { // a soft oval freestanding tub, unit size (1 x 0.6 x 1), scaled to the Revit tub
    if (tubG) return tubG;
    var prof = [[0, 0.02], [0.36, 0.02], [0.43, 0.08], [0.48, 0.3], [0.5, 0.55], [0.497, 0.595], [0.48, 0.6], [0.462, 0.585], [0.45, 0.52], [0.42, 0.28], [0.35, 0.12], [0.2, 0.095], [0, 0.09]];
    tubG = new THREE.LatheGeometry(prof.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 72); tubG.computeVertexNormals();
    return tubG;
  }
  function swapGeo(m, g) { // the mesh and its section-cut cap share one geometry: swap both
    var old = m.geometry; m.parent.children.forEach(function (o) { if (o.geometry === old) o.geometry = g; });
  }
  function greedyRects(mask, nu, nv) {
    var used = new Uint8Array(nu * nv), out = [];
    for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
      var k = i * nv + j; if (!mask[k] || used[k]) continue;
      var w = 1; while (j + w < nv && mask[i * nv + j + w] && !used[i * nv + j + w]) w++;
      var h = 1, ok = true;
      while (ok && i + h < nu) { for (var q = 0; q < w; q++) if (!mask[(i + h) * nv + j + q] || used[(i + h) * nv + j + q]) { ok = false; break; } if (ok) h++; }
      for (var a = 0; a < h; a++) for (var b = 0; b < w; b++) used[(i + a) * nv + j + b] = 1;
      out.push({ i0: i, i1: i + h, j0: j, j1: j + w });
    }
    return out;
  }
  function morph(mask, nu, nv, r, grow) { // dilate (grow) or erode by r cells
    var out = new Uint8Array(nu * nv);
    for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
      var hit = !grow;
      for (var a = -r; a <= r && hit !== grow; a++) for (var b = -r; b <= r; b++) {
        var ii = i + a, jj = j + b, v = ii >= 0 && jj >= 0 && ii < nu && jj < nv ? mask[ii * nv + jj] : 0;
        if (grow && v) { hit = true; break; } if (!grow && !v) { hit = false; break; }
      }
      out[i * nv + j] = hit ? 1 : 0;
    }
    return out;
  }
  function kitchenDoorClearance(t, d, width, swing, approach) {
    return (approach && t >= -0.075 && t <= width + 0.075 && Math.abs(d) <= 0.95) ||
      (swing > 0 && d >= -0.025 && Math.atan2(d, t) <= swing + 0.06 && Math.hypot(t, d) <= width + 0.065);
  }
  function buildKitchen() {
    if (!kitchenParts.length) return;
    var lacq = new THREE.MeshStandardMaterial({ color: 0xEDE9E1, roughness: 0.42, envMapIntensity: 0.71, clippingPlanes: [cutPlane] });
    var plinth = new THREE.MeshStandardMaterial({ color: 0x79736B, roughness: 0.69, clippingPlanes: [cutPlane] });
    var pull = new THREE.MeshStandardMaterial({ color: 0xA8967A, metalness: 0.76, roughness: 0.36, clippingPlanes: [cutPlane] });
    var KX = MX(), quartz = KX.calacatta || KX.top, up = new THREE.Vector3(0, 1, 0);
    /* Kitchen board 05 (approved 2026-12-04): honey oak fronts without handles (a finger groove on
       base units, push-open uppers), travertine worktops on the wall runs, a fluted oak island under
       Calacatta, the range in off-white enamel with brass knobs, a gas top and a black glass oven, and
       a tapered plaster hood over a travertine backsplash. Runs keep their Revit lengths;
       ?kitchen=classic shows the earlier white lacquer kitchen. */
    var kitchenPreset = debugParams.get('kitchen');
    var KS = kitchenPreset !== 'classic';
    var oakFronts = KS && kitchenPreset !== 'white';
    var front = oakFronts ? woodMaterial(true) : lacq, carcass = oakFronts ? woodMaterial(false) : lacq;
    var wallTop = KS ? KX.travertine : quartz, groove = rmat('groove', 0.1, '#2E2924', 0.8);
    var enamel = KS ? rmat('enamel', 0.9, '#ECE6DA', 0.3) : lacq, hoodPlaster = rmat('plasterHood', 0.92, '#EEEAE3', 0.88, 'plaster', 0.6);
    var iron = rmat('castIron', 0.08, '#1E1F21', 0.55, null, 1, 0.35), fluteG = null;
    var walls = []; ['wall', 'ext'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material !== glassMat && o.material.side !== THREE.BackSide) walls.push(o); }); });
    var rc = new THREE.Raycaster(), CELLK = 0.05;
    var steel = new THREE.MeshStandardMaterial({ color: '#C3C5C4', metalness: 0.68, roughness: 0.37,
      envMapIntensity: 1.04, clippingPlanes: [cutPlane], clipShadows: true });
    var ovenGlass = new THREE.MeshStandardMaterial({ color: '#191D20', roughness: 0.22, metalness: 0.2,
      envMapIntensity: 0.8, clippingPlanes: [cutPlane], clipShadows: true });
    var ovenFrame = new THREE.MeshStandardMaterial({ color: '#303336', roughness: 0.45, metalness: 0.25,
      clippingPlanes: [cutPlane], clipShadows: true });
    triplanar(steel, procFor('brushedSteel'), 1.25, 0.32, 0.17);
    var hobSurfaces = new Map();
    function hobMaterial(width, depth) {
      // Draw the markings in physical proportions so a wide top still has round zones.
      var aspect = Math.round(width / depth * 100);
      if (hobSurfaces.has(aspect)) return hobSurfaces.get(aspect);
      var canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#202428'; ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#9ba0a2'; ctx.lineWidth = 1.8;
      [[0.28, 0.29, 0.135], [0.72, 0.29, 0.106], [0.28, 0.68, 0.106], [0.72, 0.68, 0.147]].forEach(function (zone) {
        var diameterScale = Math.min(width, depth) * 256 * zone[2];
        ctx.beginPath();
        ctx.ellipse(zone[0] * 256, zone[1] * 256, diameterScale / width, diameterScale / depth, 0, 0, 2 * Math.PI);
        ctx.stroke();
      });
      ctx.fillStyle = '#84898c';
      for (var i = 0; i < 6; i++) ctx.fillRect(101 + i * 10, 230, 5, 1.4);
      var map = new THREE.CanvasTexture(canvas);
      map.encoding = THREE.sRGBEncoding;
      map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      var hobSurface = ovenGlass.clone();
      hobSurface.color.set(0xffffff);
      hobSurface.map = map;
      hobSurfaces.set(aspect, hobSurface);
      return hobSurface;
    }
    scene.updateMatrixWorld(true);
    var vertex = new THREE.Vector3();
    D.levels.forEach(function (L) {
      var fy = L.elevation + (L._slabTop || 0);
      allRooms(L).forEach(function (room) {
        if (room.type !== 'kitchen' || !room.poly || room.poly.length < 3) return;
        var wp = room.poly.map(function (q) { return [q[0] - CX, -(q[1] - CY)]; }), best = 0, ang = 0;
        wp.forEach(function (q, i) { var n2 = wp[(i + 1) % wp.length], len = Math.hypot(n2[0] - q[0], n2[1] - q[1]); if (len > best) { best = len; ang = Math.atan2(n2[1] - q[1], n2[0] - q[0]); } });
        var A = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), C = new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang));
        var U0 = 1e9, U1 = -1e9, V0 = 1e9, V1 = -1e9;
        wp.forEach(function (q) { var u = q[0] * A.x + q[1] * A.z, v = q[0] * C.x + q[1] * C.z; U0 = Math.min(U0, u); U1 = Math.max(U1, u); V0 = Math.min(V0, v); V1 = Math.max(V1, v); });
        U0 -= 0.2; V0 -= 0.2; U1 += 0.2; V1 += 0.2;
        var nu = Math.ceil((U1 - U0) / CELLK), nv = Math.ceil((V1 - V0) / CELLK);
        var code = new Uint8Array(nu * nv), blocked = new Uint8Array(nu * nv), heights = [];
        function inRoom(x, z) { return inPoly(x + CX, -z + CY, room.poly); }
        var replaceable = [], roomParts = [], devices = [], sinks = [], triangles = [], hoodPlans = [], hasTallCasework = false, occupied = [];
        kitchenParts.forEach(function (part) {
          var p = part.mesh.geometry.attributes.position, mw = part.mesh.matrixWorld;
          var hits = 0, faces = [], bounds = new THREE.Box3(), horizontal = new Map();
          for (var i = 0; i < p.count; i += 3) {
            var v = [i, i + 1, i + 2].map(function (j) {
              vertex.fromBufferAttribute(p, j).applyMatrix4(mw);
              return [vertex.x, vertex.y, vertex.z];
            });
            var mx = (v[0][0] + v[1][0] + v[2][0]) / 3, mz = (v[0][2] + v[1][2] + v[2][2]) / 3;
            var hy = (v[0][1] + v[1][1] + v[2][1]) / 3 - fy;
            if (hy < -0.08 || hy > 3 || !inRoom(mx, mz)) continue;
            hits++;
            v.forEach(function (q) { bounds.expandByPoint(vertex.set(q[0], q[1], q[2])); });
            var spread = Math.max(v[0][1], v[1][1], v[2][1]) - Math.min(v[0][1], v[1][1], v[2][1]);
            if (part.role === 'device' && spread < 0.006 && hy >= 0.73 && hy <= 1.16) {
              var area = Math.abs((v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) -
                (v[1][2] - v[0][2]) * (v[2][0] - v[0][0])) / 2;
              var mm = Math.round(hy * 200);
              horizontal.set(mm, (horizontal.get(mm) || 0) + area);
            }
            if (part.role !== 'device' && spread < 0.02 && hy > 0.65 && hy < 1.08) {
              heights.push(hy);
              faces.push({ v: v, cd: part.role === 'counter' ? 2 : 1 });
            } else if (part.role === 'device' && hy < 0.64) faces.push({ v: v, cd: 3 });
          }
          if (part.role === 'device' && hits && /sink|basin|steel|stainless/i.test(part.materialName)) {
            var size = bounds.getSize(new THREE.Vector3());
            if (bounds.min.y - fy >= 0.44 && bounds.max.y - fy < 1.45 &&
                Math.min(size.x, size.z) >= 0.23 && Math.max(size.x, size.z) <= 1.65) {
              if (hits * 3 === p.count) {
                var rim = Array.from(horizontal).sort(function (a, b) { return b[1] - a[1]; })[0];
                bounds.rim = rim && rim[1] >= 0.035 ? rim[0] / 200 : null;
                sinks.push(bounds);
                part.mesh.material = steel;
                part.mesh.userData.appliance = 'sink';
              }
            }
          }
          if (hits) { roomParts.push(part); occupied.push({ b: bounds.clone(), cook: part.role === 'device' && /hob|cook|range|stove|oven|hood|extract/i.test(part.materialName) }); }
          if (part.role === 'device' && hits && hits * 3 === p.count) {
            devices.push({ part: part, bounds: bounds, size: bounds.getSize(new THREE.Vector3()) });
          }
          // Keep source surfaces that cannot be safely assigned to this room.
          if (part.role !== 'device') {
            if (!hits || hits * 3 !== p.count || !faces.length) return;
            if (MESH.furnitureCategories && bounds.max.y - fy > 1.17) hasTallCasework = true;
            replaceable.push({ part: part, faces: faces });
          }
          faces.forEach(function (face) { triangles.push(face); });
        });
        finishAppliances();
        if (hasTallCasework) return; // A single source assembly may contain both base and tall units.
        if (MESH.furnitureCategories) {
          var selected = new Set(replaceable.map(function (entry) { return entry.part; }));
          var selectedIds = new Set(replaceable.map(function (entry) { return entry.part.bucket.elem; }));
          if (roomParts.some(function (part) { return selectedIds.has(part.bucket.elem) && !selected.has(part); })) return;
        }
        triangles.forEach(function (t) {
          var v = t.v, cd = t.cd;
          var P2 = v.map(function (q) { return [(q[0] * A.x + q[2] * A.z - U0) / CELLK, (q[0] * C.x + q[2] * C.z - V0) / CELLK]; });
          var i0 = Math.max(0, Math.floor(Math.min(P2[0][0], P2[1][0], P2[2][0]))), i1 = Math.min(nu - 1, Math.ceil(Math.max(P2[0][0], P2[1][0], P2[2][0])));
          var j0 = Math.max(0, Math.floor(Math.min(P2[0][1], P2[1][1], P2[2][1]))), j1 = Math.min(nv - 1, Math.ceil(Math.max(P2[0][1], P2[1][1], P2[2][1])));
          for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) {
            var px = i + 0.5, py = j + 0.5, a = P2[0], b = P2[1], c = P2[2];
            var d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]), d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (py - c[1]), d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1]);
            if (cd !== 3 && (d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;
            var k = i * nv + j; if (cd === 3) blocked[k] = 1; else if (cd > code[k]) code[k] = cd;
          }
        });
        /* A pantry (or kitchen) with no casework in Revit (116: the ground floor pantry, the label
           "Pantry" upstairs) gets a run of cabinets on its longest solid wall, a second one facing
           it when the room is wide enough for a galley (user, 2026-12-05: "anything named pantry
           is treated like the kitchen cabinets"). */
        if ((!heights.length || (room.kitchenAnchor && !code.some(function (value) { return value === 1; }))) && /kitchen|pantry|مطبخ|بانتري|تحضير/i.test((room.name || '') + ' ' + (room.nameAr || ''))) {
          var edges = [], ro = new THREE.Vector3(), rd = new THREE.Vector3();
          wp.forEach(function (q, i) {
            var q2 = wp[(i + 1) % wp.length], dx = q2[0] - q[0], dz = q2[1] - q[1], len = Math.hypot(dx, dz);
            if (len < 1.0) return;
            var tx = dx / len, tz = dz / len, nx = -tz, nz = tx;
            if (!inRoom((q[0] + q2[0]) / 2 + nx * 0.2, (q[1] + q2[1]) / 2 + nz * 0.2)) { nx = -nx; nz = -nz; }
            // the stretches of the edge with a solid wall behind (no door, window or opening), 1 m or more
            var s0 = null;
            for (var s = 0.05; s <= len; s += 0.1) {
              var ok = s <= len - 0.05;
              if (ok) { rc.set(ro.set(q[0] + tx * s + nx * 0.3, fy + 1.0, q[1] + tz * s + nz * 0.3), rd.set(-nx, 0, -nz)); rc.near = 0; rc.far = 0.6; ok = rc.intersectObjects(walls, false).length > 0; }
              if (ok && s0 == null) s0 = s - 0.05;
              if (!ok && s0 != null) { if (s - 0.05 - s0 >= 1.0) edges.push({ q: [q[0] + tx * s0, q[1] + tz * s0], tx: tx, tz: tz, nx: nx, nz: nz, len: s - 0.05 - s0 }); s0 = null; }
            }
          });
          if (room.kitchenAnchor) {
            var marker = P(room.kitchenAnchor[0], room.kitchenAnchor[1]);
            edges = edges.filter(function (edge) {
              var dx = marker.x - edge.q[0], dz = marker.z - edge.q[1];
              var along = Math.max(0, Math.min(edge.len, dx * edge.tx + dz * edge.tz));
              return Math.hypot(dx - along * edge.tx, dz - along * edge.tz) <= 0.85;
            });
          }
          // A pantry label can sit over casework, inside the inferred rectangle
          // but offset from its edges. Find the actual backing wall there.
          if (!edges.length && room.kitchenAnchor) {
            [A, C].forEach(function (axis) {
              [-1, 1].forEach(function (sign) {
                var back = axis.clone().multiplyScalar(sign), tangent = new THREE.Vector3(-back.z, 0, back.x);
                function wallAt(offset, height) {
                  ro.copy(marker).addScaledVector(tangent, offset); ro.y = fy + height;
                  rc.set(ro, back); rc.near = 0.04; rc.far = 0.85;
                  return rc.intersectObjects(walls, false)[0];
                }
                var center = wallAt(0, 1.0);
                if (!center) return;
                var lo = 0, hi = 0;
                function supported(offset) {
                  return [0.4, 1.0, 1.65].every(function (height) {
                    var hit = wallAt(offset, height);
                    return hit && Math.abs(hit.distance - center.distance) <= 0.08;
                  });
                }
                if (!supported(0)) return;
                while (lo > -0.75 && supported(lo - 0.1)) lo -= 0.1;
                while (hi < 0.75 && supported(hi + 0.1)) hi += 0.1;
                if (hi - lo < 0.8) return;
                var start = center.point.clone().addScaledVector(tangent, lo);
                edges.push({ q: [start.x, start.z], tx: tangent.x, tz: tangent.z,
                  nx: -back.x, nz: -back.z, len: hi - lo, distance: center.distance });
              });
            });
          }
          edges.sort(function (a, b) { return (a.distance || 0) - (b.distance || 0) || b.len - a.len; });
          var runEdges = edges.slice(0, 1);
          if (edges[0]) edges.slice(1).some(function (e2) { // the facing wall, 2.2 m or more across
            if (e2.nx * edges[0].nx + e2.nz * edges[0].nz > -0.95) return false;
            var gap = (e2.q[0] - edges[0].q[0]) * edges[0].nx + (e2.q[1] - edges[0].q[1]) * edges[0].nz;
            if (gap >= 2.2) { runEdges.push(e2); return true; } return false;
          });
          runEdges.forEach(function (ed) {
            for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
              var cp = cellCenter(i, j), rx = cp.x - ed.q[0], rz = cp.z - ed.q[1], al = rx * ed.tx + rz * ed.tz, dp = rx * ed.nx + rz * ed.nz;
              if (al > 0.02 && al < ed.len - 0.02 && dp > 0 && dp < 0.6 && inRoom(cp.x, cp.z) && !devices.some(function (d) { return d.bounds.max.y - fy > 0.5 && cp.x > d.bounds.min.x - 0.05 && cp.x < d.bounds.max.x + 0.05 && cp.z > d.bounds.min.z - 0.05 && cp.z < d.bounds.max.z + 0.05; })) { code[i * nv + j] = 1; blocked[i * nv + j] = 0; } // a piece lying on the floor (116 upstairs: a 15 cm counter and sink) goes inside the cabinet
            }
          });
          if (runEdges.length) { heights.push(0.9); kitchenFromEmpty.push({ room: room.name, level: L.id, runs: runEdges.length, edges: runEdges.map(function (e2) { return [e2.q[0], e2.q[1], e2.tx, e2.tz, e2.len].map(function (v) { return +v.toFixed(2); }); }), cells: code.reduce(function (s, v) { return s + (v ? 1 : 0); }, 0) }); }
        }
        if (!heights.length) return;
        var H = median(heights);
        var runM = new Uint8Array(nu * nv);
        for (var k = 0; k < nu * nv; k++) runM[k] = code[k] ? 1 : 0;
        runM = morph(morph(runM, nu, nv, 2, true), nu, nv, 2, false);
        for (k = 0; k < nu * nv; k++) if (blocked[k]) runM[k] = 0;
        // Match the countertop support across the sink cutout before checking doors.
        function cellCenter(i, j) {
          return A.clone().multiplyScalar(U0 + (i + 0.5) * CELLK).addScaledVector(C, V0 + (j + 0.5) * CELLK);
        }
        for (var ui = 0; ui < nu; ui++) for (var vi = 0; vi < nv; vi++) {
          var point = cellCenter(ui, vi);
          if (!inRoom(point.x, point.z)) { runM[ui * nv + vi] = 0; continue; }
          if (sinks.some(function (sink) { return point.x >= sink.min.x - 0.08 && point.x <= sink.max.x + 0.08 &&
              point.z >= sink.min.z - 0.08 && point.z <= sink.max.z + 0.08; })) runM[ui * nv + vi] = 1;
        }
        // The closed opening and the actual swing sector share one clearance mask.
        var doorClear = new Uint8Array(nu * nv);
        var passageCount = 0;
        function reserveDoor(start, direction, width, sign, swing) {
          var side = new THREE.Vector3(direction.z * sign, 0, -direction.x * sign);
          var touches = [0.15, 0.5, 0.85].some(function (f) {
            var p = start.clone().addScaledVector(direction, width * f);
            return [-0.42, -0.24, 0, 0.24, 0.42].some(function (offset) {
              return inRoom(p.x + side.x * offset, p.z + side.z * offset);
            });
          });
          if (!touches) return;
          passageCount++;
          for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
            var q = cellCenter(i, j).sub(start);
            if (kitchenDoorClearance(q.dot(direction), q.dot(side), width, swing, true)) {
              runM[i * nv + j] = 0; doorClear[i * nv + j] = 1;
            }
          }
        }
        (L.doorOpenings || []).forEach(function (span) {
          var a = P(span[0][0], span[0][1]), b = P(span[1][0], span[1][1]), dir = b.sub(a), width = dir.length();
          if (width >= 0.35) reserveDoor(a, dir.normalize(), width, 1, 0);
        });
        leafPivots.forEach(function (lf) {
          var bx = new THREE.Box3().setFromObject(lf.inner);
          if (bx.isEmpty() || bx.min.y > fy + 0.3 || bx.max.y < fy + 1.65) return;
          var hinge = P(lf.x, lf.y), center = bx.getCenter(new THREE.Vector3());
          var along = new THREE.Vector3(center.x - hinge.x, 0, center.z - hinge.z), half = along.length();
          if (half < 0.15 || half > 0.85) return;
          along.normalize();
          reserveDoor(hinge, along, half * 2, lf.sign, Math.min(Math.PI, Math.abs(lf.ang)));
        });
        var previousRun = runM.slice(), infill = 0;
        function infillAlong(alongU) {
          var length = alongU ? nu : nv, depth = alongU ? nv : nu;
          function idx(t, j) { return alongU ? t * nv + j : j * nv + t; }
          var strips = new Map();
          for (var j = 0; j < depth; j++) {
            var t = 0;
            while (t < length) {
              if (previousRun[idx(t, j)]) { t++; continue; }
              var start = t;
              while (t < length && !previousRun[idx(t, j)]) t++;
              if (start < 5 || t + 4 >= length || t - start > 24) continue;
              if (!previousRun[idx(start - 5, j)] || !previousRun[idx(t + 4, j)]) continue;
              var k = start + ':' + t, rows = strips.get(k) || [];
              rows.push(j); strips.set(k, rows);
            }
          }
          strips.forEach(function (rows, key) {
            var ends = key.split(':').map(Number);
            for (var k = 0; k < rows.length;) {
              var first = rows[k], last = first;
              while (++k < rows.length && rows[k] === last + 1) last++;
              if (last - first < 7) continue; // a cabinet has at least 40 cm of usable depth
              var cells = [];
              for (var j = first; j <= last; j++) for (var t = ends[0]; t < ends[1]; t++) {
                cells.push({ index: idx(t, j), point: alongU ? cellCenter(t, j) : cellCenter(j, t) });
              }
              if (cells.some(function (c) {
                return doorClear[c.index] || blocked[c.index] || !inRoom(c.point.x, c.point.z) || devices.some(function (d) {
                  var b = d.bounds;
                  return b.min.y - fy < 1.1 && c.point.x >= b.min.x - 0.035 && c.point.x <= b.max.x + 0.035 &&
                    c.point.z >= b.min.z - 0.035 && c.point.z <= b.max.z + 0.035;
                });
              })) continue;
              var normal = alongU ? C : A;
              var probes = [cells[0].point, cells[Math.floor(cells.length / 2)].point, cells[cells.length - 1].point];
              if (![normal, normal.clone().negate()].some(function (dir) {
                return probes.every(function (p) {
                  return [0.42, 0.96, 1.65].every(function (h) {
                    rc.set(new THREE.Vector3(p.x, fy + h, p.z), dir); rc.near = 0; rc.far = 0.72;
                    return !!rc.intersectObjects(walls, false).length;
                  });
                });
              })) continue;
              cells.forEach(function (c) { if (!runM[c.index]) { runM[c.index] = 1; infill++; } });
            }
          });
        }
        if (!MESH.furnitureCategories) { infillAlong(true); infillAlong(false); }
        function frameOf(rr, minDepth) { // world frame of a cell rectangle: long axis, depth, which side is the wall
          var u0 = U0 + rr.i0 * CELLK, u1 = U0 + rr.i1 * CELLK, v0 = V0 + rr.j0 * CELLK, v1 = V0 + rr.j1 * CELLK, du = u1 - u0, dv = v1 - v0;
          if (Math.min(du, dv) < minDepth) return null;
          var alongU = du >= dv, len = alongU ? du : dv, dep = alongU ? dv : du;
          var cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, ctr = A.clone().multiplyScalar(cu).addScaledVector(C, cv);
          var sideN = alongU ? C : A, half = dep / 2;
          var pA = ctr.clone().addScaledVector(sideN, -(half + 0.12)), pB = ctr.clone().addScaledVector(sideN, half + 0.12);
          var inA = inRoom(pA.x, pA.z), inB = inRoom(pB.x, pB.z);
          var F = !inA && inB ? sideN.clone() : inA && !inB ? sideN.clone().negate() : !inA && !inB ? sideN.clone() : null; // F points into the room
          var island = !F; if (island) F = sideN.clone();
          return { ctr: ctr, len: len, dep: dep, F: F, X: new THREE.Vector3().crossVectors(up, F), island: island, rr: rr };
        }
        function wallAhead(G, x, y, z, far) { // solid wall straight in front of a local point?
          var o = new THREE.Vector3(x, y, z).applyMatrix4(G.matrix), d = new THREE.Vector3(0, 0, 1).transformDirection(G.matrix);
          rc.set(o, d); rc.near = 0; rc.far = far; return rc.intersectObjects(walls, false)[0];
        }
        function wallAt(G, x, y, z, far) { // solid wall straight behind a local point?
          var o = new THREE.Vector3(x, y, z).applyMatrix4(G.matrix), d = new THREE.Vector3(0, 0, -1).transformDirection(G.matrix);
          rc.set(o, d); rc.near = 0; rc.far = far; return rc.intersectObjects(walls, false)[0];
        }
        function upperTaken(G, x0, x1, z0, z1) {
          var ub = new THREE.Box3();
          [x0, x1].forEach(function (x) { [1.45, 2.17].forEach(function (y) { [z0, z1].forEach(function (z) { ub.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(G.matrix)); }); }); });
          return occupied.some(function (o) {
            if (o.cook) return o.b.max.x > ub.min.x && o.b.min.x < ub.max.x && o.b.max.z > ub.min.z && o.b.min.z < ub.max.z; // anything above a hob or a hood
            return o.b.intersectsBox(ub);
          });
        }
        function group(f, h) { var G = new THREE.Group(); G.matrixAutoUpdate = false; G.matrix.makeBasis(f.X, up, f.F).setPosition(f.ctr.x, fy, f.ctr.z); kitchenGroup.add(G); G.updateMatrixWorld(true); return G; }
        function box(G, mat, w, h, d, x, y, z, r) { var m = new THREE.Mesh(r ? rboxGeo(w, h, d, r) : new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.add(m); return m; }
        function handle(G, x, y, z, len, vertical) {
          if (KS) return box(G, groove, len * 2 - 0.012, 0.014, 0.004, x, y + 0.032, z + 0.009); // finger groove along the top edge
          var m = box(G, pull, vertical ? 0.012 : len, vertical ? len : 0.012, 0.014, x, y, z + 0.022, 0.004); return m;
        }
        function finishAppliances() {
          var details = devices.filter(function (d) { return /fridge|refrigerator|ice panel|freezer/i.test(d.part.materialName); });
          devices.forEach(function (device) {
            var b = device.bounds, size = device.size, part = device.part, short = Math.min(size.x, size.z), long = Math.max(size.x, size.z);
            if (part.rangeReplacement || short < 0.4 || long > 1.4 || b.min.y - fy > 0.18) return;
            var c = b.getCenter(new THREE.Vector3());
            var fridge = size.y > 1.45 && size.y < 2.4 && details.some(function (d) {
              var mark = d.bounds.getCenter(new THREE.Vector3());
              return mark.x > b.min.x - 0.055 && mark.x < b.max.x + 0.055 && mark.z > b.min.z - 0.055 && mark.z < b.max.z + 0.055 &&
                mark.y > b.min.y + 0.7 && mark.y < b.max.y + 0.06;
            });
            if (fridge) { part.mesh.material = steel; part.mesh.userData.appliance = 'fridge'; return; }
            if (size.y < 0.74 || size.y > 1.08 || long > 0.95 || short < 0.49) return;
            var match = devices.find(function (d) {
              var o = d.bounds;
              return d !== device && !d.part.rangeReplacement &&
                (!MESH.furnitureCategories || (part.bucket.elem != null && part.bucket.elem === d.part.bucket.elem)) &&
                d.size.y > 0.25 && d.size.y < 0.64 && d.size.x <= size.x + 0.05 && d.size.z <= size.z + 0.05 &&
                o.min.x >= b.min.x - 0.035 && o.max.x <= b.max.x + 0.035 && o.min.z >= b.min.z - 0.035 && o.max.z <= b.max.z + 0.035 &&
                o.min.y > b.min.y + 0.24 && Math.abs(o.max.y - b.max.y) < 0.05 &&
                d.part.mesh.material.color.getHSL({}).l < 0.47;
            });
            if (!match || (MESH.furnitureCategories && roomParts.some(function (other) {
              return other !== part && other !== match.part && other.bucket.elem === part.bucket.elem;
            }))) return;
            var burnerBoxes = [new THREE.Box3(), new THREE.Box3(), new THREE.Box3(), new THREE.Box3()];
            var source = match.part.mesh, points = source.geometry.attributes.position;
            for (var i = 0; i < points.count; i++) {
              var point = vertex.fromBufferAttribute(points, i).applyMatrix4(source.matrixWorld);
              if (point.y <= b.max.y + 0.004 || point.y > b.max.y + 0.036) continue;
              burnerBoxes[(point.x > c.x ? 1 : 0) + (point.z > c.z ? 2 : 0)].expandByPoint(point);
            }
            var burners = burnerBoxes.filter(function (bb) {
              var d = bb.getSize(new THREE.Vector3());
              return d.x >= 0.08 && d.z >= 0.08 && Math.max(d.x, d.z) <= 0.25;
            });
            if (burners.length !== 4) return;
            // The nearest wall determines the front of a wall-backed legacy cooking range.
            var front = null, distance = 0.58;
            [A, C, A.clone().negate(), C.clone().negate()].forEach(function (direction) {
              rc.set(c, direction); rc.near = 0.06; rc.far = distance;
              var wall = rc.intersectObjects(walls, false)[0];
              if (wall) { distance = wall.distance; front = direction.clone().negate(); }
            });
            if (!front) return;
            var X = new THREE.Vector3().crossVectors(up, front);
            var sourcePlan = new THREE.Box2(), projected = new THREE.Vector2();
            [part.mesh, source].forEach(function (mesh) {
              var positions = mesh.geometry.attributes.position;
              for (var i = 0; i < positions.count; i++) {
                vertex.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
                sourcePlan.expandByPoint(projected.set(vertex.dot(X), vertex.dot(front)));
              }
            });
            var footprint = sourcePlan.getSize(new THREE.Vector2());
            var width = footprint.x, depth = footprint.y, planCenter = sourcePlan.getCenter(new THREE.Vector2());
            var anchor = X.clone().multiplyScalar(planCenter.x).addScaledVector(front, planCenter.y);
            anchor.y = b.min.y;
            var nearbyCounters = triangles.filter(function (face) {
              return face.cd === 2 && face.v.some(function (v) {
                var side = v[0] * X.x + v[2] * X.z, along = v[0] * front.x + v[2] * front.z;
                return Math.abs(side - planCenter.x) <= width / 2 + 0.20 &&
                  Math.abs(along - planCenter.y) < depth / 2 + 0.10 &&
                  Math.abs(v[1] - b.max.y) <= 0.075;
              });
            }).map(function (face) { return face.v[0][1]; });
            var top = nearbyCounters.length ? median(nearbyCounters) : b.max.y;
            var G = new THREE.Group(), height = top - anchor.y;
            G.matrixAutoUpdate = false;
            G.matrix.makeBasis(X, up, front).setPosition(anchor);
            G.userData.integratedRange = { anchor: anchor, sources: [part, match.part] };
            kitchenGroup.add(G);
            part.rangeReplacement = match.part.rangeReplacement = G;
            part.mesh.userData.appliance = 'cooker';
            hoodPlans.push({ c: anchor, X: X, F: front, width: width, depth: depth, y: top });

            var faceZ = depth / 2 - 0.014, panelWidth = width - 0.018;
            box(G, plinth, width - 0.035, 0.10, depth - 0.06, 0, 0.05, -0.02);
            box(G, enamel, width - 0.006, height - 0.10, depth - 0.035, 0, (height + 0.10) / 2, -0.017);
            box(G, wallTop, width - 0.004, 0.035, depth, 0, height - 0.0175, 0);
            var hobWidth = width - 0.052, hobDepth = depth - 0.078;
            box(G, ovenGlass, hobWidth, 0.008, hobDepth, 0, height + 0.0035, -0.006, 0.002);
            var surface = new THREE.Mesh(new THREE.PlaneGeometry(hobWidth - 0.004, hobDepth - 0.004), hobMaterial(hobWidth, hobDepth));
            surface.rotation.x = -Math.PI / 2;
            surface.position.set(0, height + 0.0077, -0.006);
            surface.receiveShadow = true;
            G.add(surface);

            var panelTop = height - 0.070, panelBottom = 0.11, fasciaH = 0.062;
            box(G, ovenFrame, panelWidth, panelTop - panelBottom, 0.024, 0, (panelTop + panelBottom) / 2, faceZ, 0.003);
            box(G, KS ? enamel : steel, panelWidth - 0.006, fasciaH, 0.010, 0, panelTop - fasciaH / 2, faceZ + 0.013, 0.002);
            if (KS) for (var kn = 0; kn < 5; kn++) { // five brass knobs: four burners and the oven
              var knob = put(G, new THREE.CylinderGeometry(0.017, 0.019, 0.022, 20), KX.brass, (kn - 2) * Math.min(0.13, panelWidth * 0.17), panelTop - fasciaH / 2, faceZ + 0.029);
              knob.rotation.x = Math.PI / 2;
            } else box(G, ovenGlass, Math.min(width * 0.21, 0.13), 0.027, 0.005, 0, panelTop - fasciaH / 2, faceZ + 0.019, 0.002);
            var glassTop = panelTop - fasciaH - 0.008;
            box(G, ovenGlass, panelWidth - 0.012, glassTop - panelBottom - 0.008, 0.012, 0,
              (glassTop + panelBottom + 0.008) / 2, faceZ + 0.012, 0.004);
            box(G, KS ? KX.brass : steel, panelWidth * 0.85, 0.015, 0.031, 0, glassTop - 0.035, faceZ + 0.031, 0.004);
            if (KS) { // a gas top: four burners under cast-iron grate bars
              [[-0.25, -0.22, 0.045], [0.25, -0.22, 0.036], [-0.25, 0.2, 0.036], [0.25, 0.2, 0.045]].forEach(function (b) {
                put(G, new THREE.CylinderGeometry(b[2], b[2] + 0.006, 0.014, 24), iron, b[0] * hobWidth * 1.6, height + 0.0147, b[1] * hobDepth * 1.6 - 0.006);
              });
              [-0.46, -0.02, 0.02, 0.46].forEach(function (fx) { box(G, iron, 0.012, 0.012, hobDepth - 0.02, fx * hobWidth, height + 0.027, -0.006); });
              [-0.3, 0.3].forEach(function (fz) { box(G, iron, hobWidth - 0.02, 0.012, 0.012, 0, height + 0.027, fz * hobDepth - 0.006); });
            }

          });
        }
        // base runs
        var sinkRects = [];
        sinks.forEach(function (sink) {
          var plan = new THREE.Box2();
          [sink.min.x, sink.max.x].forEach(function (x) {
            [sink.min.z, sink.max.z].forEach(function (z) {
              var point = new THREE.Vector3(x, 0, z);
              plan.expandByPoint(new THREE.Vector2(point.dot(A), point.dot(C)));
            });
          });
          var r = { i0: Math.max(0, Math.floor((plan.min.x - U0 - 0.025) / CELLK)),
            i1: Math.min(nu, Math.ceil((plan.max.x - U0 + 0.025) / CELLK)),
            j0: Math.max(0, Math.floor((plan.min.y - V0 - 0.025) / CELLK)),
            j1: Math.min(nv, Math.ceil((plan.max.y - V0 + 0.025) / CELLK)) };
          var alongU = r.i1 - r.i0 >= r.j1 - r.j0;
          function strip(t) {
            var occupied = false;
            for (var k = alongU ? r.j0 : r.i0; k < (alongU ? r.j1 : r.i1); k++) {
              var i = alongU ? t : k, j = alongU ? k : t, o = i * nv + j, at = cellCenter(i, j);
              if (doorClear[o] || !inRoom(at.x, at.z)) return false;
              occupied = occupied || !!runM[o];
            }
            return occupied;
          }
          var start = alongU ? 'i0' : 'j0', end = alongU ? 'i1' : 'j1';
          // A glazing edge can fall a few millimetres inside the hull of the sink.
          while (r[start] < r[end] && !strip(r[start])) r[start]++;
          while (r[end] > r[start] && !strip(r[end] - 1)) r[end]--;
          if (r[end] <= r[start]) return;
          for (var t = r[start]; t < r[end]; t++) if (!strip(t)) return;
          while (r[start] > 0 && strip(r[start] - 1)) r[start]--;
          while (r[end] < (alongU ? nu : nv) && strip(r[end])) r[end]++;
          var f = frameOf(r, 0.4);
          if (!f) return;
          sinkRects.push(f);
          for (var i = r.i0; i < r.i1; i++) for (var j = r.j0; j < r.j1; j++) runM[i * nv + j] = 0;
        });
        function fit(rects) {
          return rects.map(function (rr) { return frameOf(rr, 0.4); }).filter(function (f) { return f && f.len >= 0.4; });
        }
        var transposed = new Uint8Array(nu * nv);
        for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) transposed[j * nu + i] = runM[i * nv + j];
        var forward = fit(greedyRects(runM, nu, nv));
        var reverse = fit(greedyRects(transposed, nv, nu).map(function (r) {
          return { i0: r.j0, i1: r.j1, j0: r.i0, j1: r.i1 };
        }));
        function area(list) { return list.reduce(function (sum, f) { return sum + f.len * f.dep; }, 0); }
        // Choose the fit that retains more of the supported countertop at L-shaped corners.
        var runs = sinkRects.concat(area(reverse) > area(forward) + 0.01 ? reverse : forward);
        if (!runs.length) return;
        if (MESH.furnitureCategories && !replaceable.every(function (entry) {
          return entry.faces.every(function (face) {
            return face.v.every(function (v) {
              var u = (v[0] * A.x + v[2] * A.z - U0) / CELLK, j = (v[0] * C.x + v[2] * C.z - V0) / CELLK;
              return runs.some(function (f) { return u >= f.rr.i0 - 1 && u <= f.rr.i1 + 1 && j >= f.rr.j0 - 1 && j <= f.rr.j1 + 1; });
            });
          });
        })) return; // Keep the whole source run if a doorway or an appliance prevents a full fit.
        sinks.forEach(function (bounds) { kitchenPlanAudit.push({ level: L.name, room: room.name, bounds: bounds }); });
        if (!MESH.furnitureCategories) hoodPlans.forEach(function (h) {
          var behind = h.c.clone().addScaledVector(h.F, -h.depth / 2 + 0.07);
          var covered = [-0.4, 0, 0.4].every(function (offset) {
            return [h.y + 0.60, h.y + 0.92, h.y + 1.13].every(function (height) {
              var p = behind.clone().addScaledVector(h.X, h.width * offset); p.y = height;
              rc.set(p, h.F.clone().negate()); rc.near = 0; rc.far = 0.30;
              return rc.intersectObjects(walls, false).length > 0;
            });
          });
          if (!covered || devices.some(function (d) {
            var b = d.bounds;
            return /hood|extractor/i.test(d.part.materialName) && h.c.x > b.min.x - 0.5 && h.c.x < b.max.x + 0.5 &&
              h.c.z > b.min.z - 0.5 && h.c.z < b.max.z + 0.5;
          })) return;
          var hood = new THREE.Group(), base = h.y + 0.68;
          hood.matrixAutoUpdate = false;
          hood.matrix.makeBasis(h.X, up, h.F).setPosition(behind.x, base, behind.z);
          kitchenGroup.add(hood);
          var top = Math.min(fy + 2.58, base + 0.8);
          if (KS && top > base + 0.2) {
            // the hood and the backsplash sit on the wall behind the range
            var back = behind.clone(); back.y = h.y + 0.3; rc.set(back, h.F.clone().negate()); rc.near = 0; rc.far = 0.3;
            var wallHit = rc.intersectObjects(walls, false)[0], zw = wallHit ? -wallHit.distance : -0.03;
            var hw = Math.min(1.0, h.width + 0.15), lip = 0.07, taper = Math.min(0.42, top - base - lip), hd = 0.5;
            box(hood, hoodPlaster, hw, lip, hd, 0, lip / 2, zw + hd / 2, 0.006);
            var tg = new THREE.BoxGeometry(hw, taper, hd).translate(0, taper / 2, hd / 2), tp = tg.attributes.position;
            for (var q = 0; q < tp.count; q++) if (tp.getY(q) > taper / 2) tp.setXYZ(q, tp.getX(q) * 0.4 / hw, tp.getY(q), tp.getZ(q) * 0.28 / hd);
            tg.computeVertexNormals();
            put(hood, tg, hoodPlaster, 0, lip, zw);
            if (top - base - lip - taper > 0.02) box(hood, hoodPlaster, 0.4, top - base - lip - taper, 0.28, 0, (top - base + lip + taper) / 2, zw + 0.14);
            box(hood, KX.travertine, hw, base - h.y, 0.014, 0, (h.y - base) / 2, zw + 0.007); // backsplash, counter to hood
          } else if (top > base + 0.16) {
            box(hood, steel, Math.min(0.9, h.width + 0.09), 0.065, 0.43, 0, 0.034, 0.185, 0.007);
            box(hood, steel, 0.26, top - base - 0.062, 0.23, 0, (top - base + 0.062) / 2, 0.095, 0.004);
          }
        });
        replaceable.forEach(function (entry) {
          var part = entry.part;
          part.replaced = true;
          part.mesh.visible = part.cap.visible = false;
        });
        runs.forEach(function (f) {
          if (f.island) { // both sides read as room: still face the doors away from a wall right behind them
            var probe = function (dir, half) { var o = f.ctr.clone(); o.y = fy + 0.5; rc.set(o, dir); rc.near = 0; rc.far = half + 0.25; return !!rc.intersectObjects(walls, false).length; };
            var turns = [f.F.clone(), f.F.clone().negate()].concat(Math.abs(f.len - f.dep) < 0.06 ? [f.X.clone(), f.X.clone().negate()] : []); // a square module may turn
            var face = turns.filter(function (d) { return !probe(d, f.dep / 2) && probe(d.clone().negate(), f.dep / 2); })[0];
            if (face) { f.F = face; f.X = new THREE.Vector3().crossVectors(up, face); }
          }
          var G = group(f), Lr = f.len, Dd = Math.min(f.dep, 0.66), zb = -f.dep / 2, zf = zb + Dd, n = Math.max(1, Math.round(Lr / 0.6)), wm = Lr / n;
          var counterH = H, sourceRim = null;
          var left = -Lr / 2, right = Lr / 2;
          var sinkHole = null;
          sinks.forEach(function (sink) {
            var uv = new THREE.Box2();
            [sink.min.x, sink.max.x].forEach(function (x) {
              [sink.min.z, sink.max.z].forEach(function (z) {
                var point = new THREE.Vector3(x - f.ctr.x, 0, z - f.ctr.z);
                uv.expandByPoint(new THREE.Vector2(point.dot(f.X), point.dot(f.F)));
              });
            });
            var ix = Math.max(left, uv.min.x + 0.025), ax = Math.min(right, uv.max.x - 0.025);
            var iz = Math.max(zb, uv.min.y + 0.025), az = Math.min(zf, uv.max.y - 0.025);
            if (ax - ix > 0.08 && az - iz > 0.08) {
              sinkHole = { left: ix, right: ax, back: iz, front: az };
              if (sink.rim != null && Math.abs(sink.rim - H) <= 0.14) {
                sourceRim = sink.rim; counterH = sourceRim - 0.004;
              }
            }
          });
          var top = counterH - 0.035, fh = top - 0.1;
          box(G, plinth, Lr, 0.1, Dd - 0.07, 0, 0.05, zb + (Dd - 0.07) / 2);
          // Lower the hidden carcass beneath the basin while keeping full-height doors out front.
          var bodyHeight = sinkHole ? Math.min(fh, 0.50) : fh;
          box(G, carcass, Lr, bodyHeight, Dd - 0.02, 0, 0.1 + bodyHeight / 2, zb + (Dd - 0.02) / 2);
          var island = f.island && Lr >= 1.2 && !wallAt(G, 0, 0.5, zb + 0.05, 0.4) && !wallAhead(G, 0, 0.5, zf - 0.05, 0.4); // a free-standing island, not a module boxed in by the range
          var topMat = island ? quartz : wallTop;
          function counter(x0, x1, z0, z1) {
            if (x1 - x0 < 0.008 || z1 - z0 < 0.008) return;
            box(G, topMat, x1 - x0, 0.035, z1 - z0, (x0 + x1) / 2, counterH - 0.0175, (z0 + z1) / 2);
          }
          if (KS && island) { // fluted oak on the back and both ends of the island
            fluteG = fluteG || new THREE.CylinderGeometry(0.011, 0.011, 1, 8);
            var fl = top - 0.1, nb = Math.floor((Lr - 0.04) / 0.04), nd = Math.floor((Dd - 0.06) / 0.04);
            for (var fb = 0; fb < nb; fb++) put(G, fluteG, front, -Lr / 2 + 0.02 + (fb + 0.5) * (Lr - 0.04) / nb, 0.1 + fl / 2, zb - 0.002).scale.y = fl;
            [-1, 1].forEach(function (sd) {
              for (var fe = 0; fe < nd; fe++) put(G, fluteG, front, sd * (Lr / 2 + 0.002), 0.1 + fl / 2, zb + 0.03 + (fe + 0.5) * (Dd - 0.06) / nd).scale.y = fl;
            });
          }
          if (sinkHole) {
            counter(left, sinkHole.left, zb, zf);
            counter(sinkHole.right, right, zb, zf);
            counter(sinkHole.left, sinkHole.right, zb, sinkHole.back);
            counter(sinkHole.left, sinkHole.right, sinkHole.front, zf);
          } else counter(left, right, zb, zf);
          G.userData.kitchenRun = { doorClear: doorClear, width: nv, rect: f.rr, sink: !!sinkHole,
            passages: passageCount, infill: infill,
            footprint: { center: [+(f.ctr.x + CX).toFixed(2), +(CY - f.ctr.z).toFixed(2)], width: +Lr.toFixed(2), depth: +Dd.toFixed(2) },
            rimGap: sourceRim == null ? null : sourceRim - counterH };
          var win = [];
          for (var m = 0; m < n; m++) {
            var x = -Lr / 2 + (m + 0.5) * wm, zF = zf - 0.009;
            win.push(!f.island && !wallAt(G, x, 1.75, zb + 0.05, 0.3));
            if (m % 3 === 1 && !sinkHole) { // a drawer stack
              [[0.1, 0.2], [0.3, 0.26], [0.56, top - 0.56 - 0.1]].forEach(function (d) {
                var y0 = top - d[0] - 0.003, h2 = Math.max(0.12, d[1]) - 0.004; box(G, front, wm - 0.004, h2, 0.018, x, y0 - h2 / 2, zF, 0.002); handle(G, x, y0 - 0.04, zF, wm * 0.5);
              });
            } else { box(G, front, wm - 0.004, fh - 0.006, 0.018, x, 0.1 + fh / 2, zF, 0.002); handle(G, x, top - 0.05, zF, wm * 0.5); }
          }
          // Upper cabinets read as a row. Keep windows, tall gaps and isolated modules clear.
          var upper = win.map(function (windowAtModule, index) {
            if (f.island || windowAtModule) return false;
            var x = -Lr / 2 + (index + 0.5) * wm;
            // A Revit export with categories: the uppers the model left out (the owner, 2026-12-12), only
            // where nothing of the model's kitchen is in the way, and never over the cooker.
            if (MESH.furnitureCategories && upperTaken(G, x - wm / 2 + 0.02, x + wm / 2 - 0.02, zb, zb + 0.33)) return false;
            return [x - wm / 2 + 0.06, x, x + wm / 2 - 0.06].every(function (xx) {
              return [1.5, 1.85, 2.15].every(function (height) { return !!wallAt(G, xx, height, zb + 0.05, 0.3); });
            });
          });
          for (m = 0; m < n; m++) {
            if (!upper[m] || (!upper[m - 1] && !upper[m + 1])) continue;
            var x2 = -Lr / 2 + (m + 0.5) * wm;
            box(G, carcass, wm - 0.004, 0.72, 0.33, x2, 1.45 + 0.36, zb + 0.165, 0.002);
            box(G, front, wm - 0.006, 0.716, 0.018, x2, 1.45 + 0.36, zb + 0.339, 0.002);
            if (!KS) handle(G, x2, 1.49, zb + 0.339, wm * 0.5); // board 05 uppers open with a push
            var led = new THREE.Mesh(new THREE.BoxGeometry(wm - 0.04, 0.006, 0.012), ledMat); led.position.set(x2, 1.447, zb + 0.29); G.add(led);
          }
          var styled = false;
          if (!MESH.furnitureCategories && !f.island && Lr > 0.52 && Dd >= 0.47) {
            for (var s = 0; s < n && !styled; s++) {
              var x = -Lr / 2 + (s + 0.5) * wm, z = zb + 0.14;
              if (wm < 0.44 || !wallAt(G, x, counterH + 0.35, z, 0.32)) continue;
              var world = new THREE.Vector3(x, counterH, z).applyMatrix4(G.matrix);
              if (devices.some(function (d) {
                var b = d.bounds;
                return world.x >= b.min.x - 0.25 && world.x <= b.max.x + 0.25 &&
                  world.z >= b.min.z - 0.25 && world.z <= b.max.z + 0.25;
              })) continue;
              var board = box(G, KX.walnutH, 0.28, 0.33, 0.019, x + 0.02, counterH + 0.163, z - 0.075, 0.008);
              board.rotation.x = -0.11;
              [[-0.10, 0.15, 0.048], [0.035, 0.12, 0.047], [0.151, 0.092, 0.041]].forEach(function (jar) {
                put(G, new THREE.CylinderGeometry(jar[2], jar[2], jar[1], 18), KX.ceramic, x + jar[0], counterH + jar[1] / 2, z + 0.09);
                put(G, new THREE.CylinderGeometry(jar[2] + 0.002, jar[2] + 0.002, 0.013, 18), KX.walnutH, x + jar[0], counterH + jar[1] + 0.006, z + 0.09);
              });
              styled = true;
            }
          }
        });
      });
    });
  }
  var skirtMat = new THREE.MeshStandardMaterial({ color: 0xD9CFBF, roughness: 0.5, clippingPlanes: [cutPlane] }); // the wall colour, a touch deeper and satin
  var skirtGroup = new THREE.Group(), skirtSupport = null, skirtRuns = [], skippedSkirtSpans = 0;
  scene.add(skirtGroup);
  function supportedSkirtSpans(length, supported) {
    var cells = Math.ceil(length / 0.18), spans = [], start = null;
    for (var i = 0; i < cells; i++) {
      var t = (i + 0.5) / cells;
      if (supported(t)) {
        if (start === null) start = i / cells;
      } else if (start !== null) {
        spans.push([start, i / cells]); start = null;
      }
    }
    if (start !== null) spans.push([start, 1]);
    return spans;
  }
  var skirtReject = [];
  function buildSkirting() {
    if (!meshGroups.wall) return;
    var floors = D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); }), segs = [];
    var walkingSurfaces = [];
    ['floor', 'pave'].forEach(function (kind) {
      if (meshGroups[kind]) meshGroups[kind].traverse(function (o) {
        if (o.isMesh && o.material.side !== THREE.BackSide && !isGlass(o)) walkingSurfaces.push(o);
      });
    });
    var paveSurf = []; if (meshGroups.pave) meshGroups.pave.traverse(function (o) { if (o.isMesh) paveSurf.push(o); });
    var rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), probe = new THREE.Vector3();
    rc.far = 0.15;
    skirtSupport = function (a, b, normal, y, t) {
      probe.lerpVectors(a, b, t).addScaledVector(normal, 0.10);
      probe.y = y + 0.075;
      rc.set(probe, down);
      return rc.intersectObjects(walkingSurfaces, false).length > 0;
    };
    // the inside faces of exterior walls get a skirting too (they live in the 'ext' group): only
    // where the face stands on an indoor floor and has a ceiling or the next floor over it, so the
    // facade and the terraces stay bare
    var covers = [];
    ['ceil', 'floor', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && !isGlass(o)) covers.push(o); }); });
    var rcu = new THREE.Raycaster(), upv = new THREE.Vector3(0, 1, 0);
    function indoor(a, b, normal, y) {
      var hitsAt = 0;
      [0.25, 0.5, 0.75].forEach(function (t) {
        probe.lerpVectors(a, b, t).addScaledVector(normal, 0.3); probe.y = y + 0.3;
        rcu.set(probe, upv); rcu.near = 0; rcu.far = 6;
        if (!rcu.intersectObjects(covers, false).length) return;
        rcu.set(probe, down); rcu.near = 0; rcu.far = 0.6; var g = rcu.intersectObjects(walkingSurfaces, false)[0];
        if (g && paveSurf.indexOf(g.object) >= 0) return; // paving under a balcony: a terrace, not a room
        hitsAt++;
      });
      return hitsAt >= 2;
    }
    var e = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    [meshGroups.wall, meshGroups.ext].forEach(function (grp) { if (grp) grp.traverse(function (mesh) {
      if (!mesh.isMesh || mesh.material.side === THREE.BackSide || isGlass(mesh)) return;
      var outer = grp === meshGroups.ext;
      var g = mesh.geometry, idx = g.index ? g.index.array : null, pos = g.attributes.position, cnt = idx ? idx.length : pos.count;
      for (var t = 0; t < cnt; t += 3) {
        var vs = [0, 1, 2].map(function (i) { return new THREE.Vector3().fromBufferAttribute(pos, idx ? idx[t + i] : t + i).applyMatrix4(mesh.matrixWorld); });
        n.crossVectors(e.subVectors(vs[1], vs[0]), c.subVectors(vs[2], vs[0])); n.y = 0;
        if (n.lengthSq() < 1e-8) continue; n.normalize();
        var ymin = Math.min(vs[0].y, vs[1].y, vs[2].y), ymax = Math.max(vs[0].y, vs[1].y, vs[2].y), low = vs.filter(function (v) { return v.y - ymin < 0.004; });
        var cand = [];
        // short faces too (wall returns beside doors and corners, 4-25 cm): skipping them left the
        // skirting stopping short of every corner and door (user, 2026-12-05)
        /* a sliver of a fanned face: its foot is the whole wall's foot, its top a corner past either end
           (the owner, 2026-12-18: villa 4067's bedroom walls had no skirting, their foot in a 20 cm high
           sliver); a step's riser has its top corners over its foot, so it still gets none */
        var top = vs.filter(function (v) { return low.indexOf(v) < 0; })[0], sliver = false;
        if (low.length === 2 && top) {
          var ex = low[1].x - low[0].x, ez = low[1].z - low[0].z, el = ex * ex + ez * ez;
          var tt = el > 1e-8 ? ((top.x - low[0].x) * ex + (top.z - low[0].z) * ez) / el : 0.5;
          sliver = tt < -0.02 || tt > 1.02;
        }
        if (low.length === 2 && low[0].distanceTo(low[1]) >= 0.04 && (ymax - ymin >= 0.3 || sliver) &&
            (floors.some(function (q) { return Math.abs(ymin - q) < 0.04; }) || skirtSupport(low[0], low[1], n, ymin, 0.5))) cand.push({ a: low[0], b: low[1], y: ymin });
        /* a face that runs down past a level's finished floor (villa 116 models its walls down to the
           slab, 45 cm under the floor, and a face whose foot steps from the slab to the floor is cut
           in slanted triangles): the face's own cut at the floor height, where a floor is in front
           (user, 2026-12-05: whole rooms and corridors without skirting, a stub at a corner) */
        floors.forEach(function (f) {
          if (f < ymin + 0.04 || f > ymax - 0.3) return;
          var yc = f + 0.02, pts = [];
          for (var k = 0; k < 3; k++) {
            var p0 = vs[k], p1 = vs[(k + 1) % 3];
            if ((p0.y - yc) * (p1.y - yc) >= 0 || p0.y === p1.y) continue;
            pts.push(p0.clone().lerp(p1, (yc - p0.y) / (p1.y - p0.y)));
          }
          if (pts.length === 2 && pts[0].distanceTo(pts[1]) >= 0.04) cand.push({ a: pts[0], b: pts[1], y: f });
        });
        cand.forEach(function (cd) {
          var yf = cd.y, A = cd.a, B = cd.b;
          if (outer && !indoor(A, B, n, yf)) { skirtReject.push(['out', A.x, A.z, B.x, B.z, yf]); return; }
          var flen = A.distanceTo(B);
          var spans = flen < 0.36 ? (skirtSupport(A, B, n, yf, 0.5) ? [[0, 1]] : []) : supportedSkirtSpans(flen, function (t) {
            return skirtSupport(A, B, n, yf, t);
          });
          if (spans.length !== 1 || spans[0][0] !== 0 || spans[0][1] !== 1) { skippedSkirtSpans++; skirtReject.push(['span', A.x, A.z, B.x, B.z, yf, JSON.stringify(spans)]); }
          spans.forEach(function (span) {
            var a = A.clone().lerp(B, span[0]), b = A.clone().lerp(B, span[1]);
            if (a.distanceTo(b) >= 0.04) segs.push({ a: a.setY(yf), b: b.setY(yf), n: n.clone(), y: yf });
          });
        });
      }
    }); });
    if (!segs.length) return;
    var mat = skirtMat;
    var inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, segs.length), M4 = new THREE.Matrix4(), S4 = new THREE.Matrix4(), R4 = new THREE.Matrix4(), mid = new THREE.Vector3(), d = new THREE.Vector3();
    segs.forEach(function (sg, i) {
      var len = sg.a.distanceTo(sg.b) + 0.024; d.subVectors(sg.b, sg.a).normalize(); // + a board's thickness each end: outside corners close
      var th = Math.atan2(-d.z, d.x); R4.makeRotationY(th);
      mid.addVectors(sg.a, sg.b).multiplyScalar(0.5).addScaledVector(sg.n, 0.006);
      M4.makeTranslation(mid.x, sg.y + 0.045, mid.z).multiply(R4).multiply(S4.makeScale(len, 0.09, 0.012));
      inst.setMatrixAt(i, M4);
    });
    skirtRuns = segs;
    inst.name = 'Floor-supported skirting'; inst.receiveShadow = true; skirtGroup.add(inst);
  }
  /* The shadow gap (the owner, 2026-12-24: "always a shadow gap along the walls"). It follows the walls
     themselves, not the rooms' outlines: every upright wall face is walked along under its ceiling, on every
     storey, in baths, kitchens and halls as in the main rooms, and a run stops exactly where the wall or the
     ceiling does. Each run: a and b on the wall's face at the ceiling, n into the room, off = n . a, lit = a main
     room (hidden LED), glow = how much clear wall is under it for the LED's wash.
     Worked out a few milliseconds at a time (about a second in all on 4067), so opening never waits for it. */
  var GAP_W = 0.04, GAP_H = 0.07, gapU = { gapAmb: { value: 1 }, gapLed: { value: 0.2 } }, gapInfo = null, gapDrawn = false;
  function shadowGapRuns(ceils, encl, paves, isMain, done) {
    var planes = [], byKey = {}, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), out = [], asked = 0, spent = 0;
    ['wall', 'ext', 'arch'].forEach(function (k) {
      if (meshGroups[k]) meshGroups[k].traverse(function (mesh) {
        if (!mesh.isMesh || mesh.material.side === THREE.BackSide || isGlass(mesh)) return;
        var g = mesh.geometry, idx = g.index ? g.index.array : null, pos = g.attributes.position, cnt = idx ? idx.length : pos.count;
        for (var t = 0; t < cnt; t += 3) {
          var vs = [0, 1, 2].map(function (i) { return new THREE.Vector3().fromBufferAttribute(pos, idx ? idx[t + i] : t + i).applyMatrix4(mesh.matrixWorld); });
          n.crossVectors(e1.subVectors(vs[1], vs[0]), e2.subVectors(vs[2], vs[0])); var ar = n.length(); if (ar < 1e-6) continue; n.divideScalar(ar);
          if (Math.abs(n.y) > 0.05) continue; n.y = 0; n.normalize();
          var d = n.x * vs[0].x + n.z * vs[0].z, ka = Math.round(Math.atan2(n.z, n.x) * 50), kd = Math.round(d * 50), pl = null;
          for (var q = -1; q < 2 && !pl; q++) pl = (byKey[ka + '|' + (kd + q)] || []).find(function (x) { return Math.abs(x.d - d) < 0.008 && x.n.dot(n) > 0.9999; });
          if (!pl) { pl = { n: n.clone(), d: d, tan: new THREE.Vector3(-n.z, 0, n.x), tris: [] }; (byKey[ka + '|' + kd] = byKey[ka + '|' + kd] || []).push(pl); planes.push(pl); }
          var p2 = vs.map(function (v) { return [v.x * pl.tan.x + v.z * pl.tan.z, v.y]; });
          p2.t0 = Math.min(p2[0][0], p2[1][0], p2[2][0]); p2.t1 = Math.max(p2[0][0], p2[1][0], p2[2][0]); p2.y0 = Math.min(p2[0][1], p2[1][1], p2[2][1]); p2.y1 = Math.max(p2[0][1], p2[1][1], p2[2][1]);
          pl.tris.push(p2);
        }
      });
    });
    function onWall(pl, t, y) {
      return pl.tris.some(function (q) {
        if (t < q.t0 - 1e-4 || t > q.t1 + 1e-4 || y < q.y0 - 1e-4 || y > q.y1 + 1e-4) return false;
        var a = q[0], b = q[1], c = q[2];
        var d1 = (t - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]), d2 = (t - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (y - c[1]), d3 = (t - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1]);
        return !((d1 < -1e-5 || d2 < -1e-5 || d3 < -1e-5) && (d1 > 1e-5 || d2 > 1e-5 || d3 > 1e-5));
      });
    }
    var rc = new THREE.Raycaster(), o = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), dn = new THREE.Vector3(0, -1, 0), hn = new THREE.Vector3();
    var grounds = paves.slice(); ['floor', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (m) { if (m.isMesh && m.material.side !== THREE.BackSide && !isGlass(m)) grounds.push(m); }); });
    var sus = new Map(); suspendedCeilings.forEach(function (c) { sus.set(c.mesh, c); });
    var floorsY = D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); });
    function state(pl, t, li) { // what the wall meets at t: null, or the ceiling's height there and what kind of room
      var fy = floorsY[li], x = pl.n.x * (pl.d + 0.05) + pl.tan.x * t, z = pl.n.z * (pl.d + 0.05) + pl.tan.z * t; asked++;
      rc.set(o.set(x, fy + 1.6, z), up); rc.near = 0; rc.far = 9;
      var h = rc.intersectObjects(ceils, false)[0]; if (!h) return null;
      var y = h.point.y, dropped = sus.has(h.object);
      if (y - fy < (dropped ? 1.9 : 2.3) || !onWall(pl, t, y - 0.03)) return null;
      if (floorsY.some(function (f) { return f > fy + 0.5 && f < y - 2; })) return null; // the storey above asks for it (a void)
      rc.set(o.set(x, y - 0.04, z), pl.tan); rc.near = 0; rc.far = 6; // inside another wall that meets this one?
      var w = rc.intersectObjects(encl, false)[0];
      if (w && hn.copy(w.face.normal).transformDirection(w.object.matrixWorld).dot(pl.tan) > 0.05) return null;
      x += pl.n.x * 0.35; z += pl.n.z * 0.35;
      rc.set(o.set(x, fy + 1, z), dn); rc.far = 12; var g = rc.intersectObjects(grounds, false)[0];
      if (!g || paves.indexOf(g.object) >= 0) return null; // a terrace or a canopy
      return { y: y, lit: !dropped && isMain(li, x, z), drop: dropped, glow: onWall(pl, t, y - 0.72) ? 0.75 : onWall(pl, t, y - 0.36) ? 0.38 : 0 };
    }
    function same(a, b) { return a && b ? Math.abs(a.y - b.y) < 0.008 && a.lit === b.lit && a.glow === b.glow : a === b; }
    var sides = new Map(); encl.forEach(function (m) { sides.set(m.material, m.material.side); });
    function walk(pl) {
        D.levels.forEach(function (L, li) {
          if (!L.rooms.length && !(L.notes || []).length) return;
          var fy = floorsY[li], iv = [];
          pl.tris.filter(function (q) { return q.y1 > fy + 1.9 && q.y0 < fy + 10; }).sort(function (a, b) { return a.t0 - b.t0; }).forEach(function (q) {
            var l = iv[iv.length - 1]; if (l && q.t0 <= l[1] + 0.004) l[1] = Math.max(l[1], q.t1); else iv.push([q.t0, q.t1]);
          });
          iv.forEach(function (r) {
            var len = r[1] - r[0]; if (len < 0.2) return;
            var cells = Math.ceil(len / 0.25), step = len / cells, run = null, was = null, wasT = r[0];
            function open(t, st) { run = st ? { t0: t, st: st } : null; }
            function close(t) { if (run && t - run.t0 > 0.05) out.push({ pl: pl, t0: run.t0, t1: t, y: run.st.y, lit: run.st.lit, drop: run.st.drop, glow: run.st.glow, li: li }); run = null; }
            for (var i = 0; i < cells; i++) {
              var t = r[0] + (i + 0.5) * step, st = state(pl, t, li);
              if (i === 0) open(r[0], st);
              else if (!same(was, st)) { // the exact place it changes
                var a = wasT, b = t; for (var k = 0; k < 7; k++) { var m = (a + b) / 2; if (same(was, state(pl, m, li))) a = m; else b = m; }
                close((a + b) / 2); open((a + b) / 2, st);
              }
              was = st; wasT = t;
            }
            close(r[1]);
          });
        });
    }
    var at0 = 0;
    (function next() {
      var t0 = performance.now();
      sides.forEach(function (v, m) { m.side = THREE.DoubleSide; }); // both faces answer, to know inside a wall from outside
      try { while (at0 < planes.length && performance.now() - t0 < 10) walk(planes[at0++]); } finally { sides.forEach(function (v, m) { m.side = v; }); }
      spent += performance.now() - t0;
      if (at0 < planes.length) setTimeout(next, 4); else finish();
    })();
    function finish() {
    var runs = out.map(function (r) {
      var n0 = r.pl.n, tn = r.pl.tan, at = function (t) { return new THREE.Vector3(n0.x * r.pl.d + tn.x * t, r.y, n0.z * r.pl.d + tn.z * t); };
      return { a: at(r.t0), b: at(r.t1), n: n0, off: r.pl.d, y: r.y, lit: r.lit, drop: r.drop, glow: r.glow, li: r.li };
    });
    /* A main room's outline (grown from its label) can stop short of its own walls, which left one wall dark
       beside three lit ones: the LED goes on along the walls that touch, round inside corners and curves, and
       stops at an outside corner. */
    var ends = {}, todo = runs.filter(function (r) { return r.lit; });
    function endKey(i, j) { return i + '|' + j; }
    runs.forEach(function (r) { [r.a, r.b].forEach(function (p) { var k = endKey(Math.round(p.x * 5), Math.round(p.z * 5)); (ends[k] = ends[k] || []).push({ p: p, q: p === r.a ? r.b : r.a, r: r }); }); });
    while (todo.length) {
      var cur = todo.pop();
      [cur.a, cur.b].forEach(function (p) {
        for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) (ends[endKey(Math.round(p.x * 5) + i, Math.round(p.z * 5) + j)] || []).forEach(function (e) {
          if (e.r.lit || e.r.drop || e.r.li !== cur.li || Math.abs(e.r.y - cur.y) > 0.01 || Math.hypot(e.p.x - p.x, e.p.z - p.z) > 0.03) return;
          var dx = e.q.x - e.p.x, dz = e.q.z - e.p.z, l = Math.hypot(dx, dz);
          if ((dx * cur.n.x + dz * cur.n.z) / l < -0.35 || cur.n.dot(e.r.n) < -0.5) return; // behind this face: an outside corner
          e.r.lit = true; todo.push(e.r);
        });
      });
    }
    if (perfEnabled) { gapInfo = { runs: runs, asked: asked, ms: Math.round(spent) }; if (window.__walk) window.__walk.gaps = gapInfo; }
    done(runs);
    }
  }
  /* The gap is drawn with depth: one flat strip whose pixels look up into a channel 4 cm wide and 7 cm deep:
     the wall going on up, the edge of the gypsum board (12 mm), dark above, and at the main rooms the hidden LED's
     light on the wall inside. Runs that meet at a corner are mitred, inside corners and outside ones. */
  function gapMaterial() {
    var m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, clippingPlanes: [cutPlane] });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.gapAmb = gapU.gapAmb; sh.uniforms.gapLed = gapU.gapLed;
      // (three.js r128 gives a basic material no cameraPosition, so the eye is taken from the view matrix)
      sh.vertexShader = 'attribute vec4 gapN;\nvarying vec4 vGapN;\nvarying vec3 vGapP;\nvarying vec3 vGapE;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGapN = gapN; vGapP = (modelMatrix * vec4(position, 1.0)).xyz; vGapE = -(viewMatrix[3].xyz * mat3(viewMatrix));');
      sh.fragmentShader = 'uniform float gapAmb;\nuniform float gapLed;\nvarying vec4 vGapN;\nvarying vec3 vGapP;\nvarying vec3 vGapE;\n' + sh.fragmentShader.replace('#include <map_fragment>', [
        'float gW = ' + GAP_W.toFixed(3) + ', gH = ' + GAP_H.toFixed(3) + ';',
        'vec3 gd = normalize(vGapP - vGapE); float ga = clamp(dot(vGapP.xz, vGapN.xy) - vGapN.z, 0.0, gW), gda = dot(gd.xz, vGapN.xy), gdy = max(gd.y, 0.02);',
        'float gTop = gH / gdy, gSide = gda < 0.0 ? ga / max(-gda, 1e-4) : (gW - ga) / max(gda, 1e-4), gh = min(gTop, gSide) * gdy;',
        'vec3 gLit = vec3(1.0, 0.72, 0.42) * gapLed * vGapN.w, gc;',
        'if (gSide < gTop && gda < 0.0) gc = vec3(0.012) + vec3(0.20, 0.19, 0.175) * gapAmb * exp(-gh / 0.012) + gLit * (0.35 + 0.65 * smoothstep(0.0, 0.035, gh));', // the wall, up into the gap
        'else if (gSide < gTop) gc = gh < 0.0125 ? vec3(0.30, 0.29, 0.275) * gapAmb + gLit * 0.1 : vec3(0.012);', // the board's edge, then the void over it
        'else gc = vec3(0.012) + gLit * 0.45;',
        'diffuseColor.rgb = gc;'].join('\n'));
    };
    return m;
  }
  function drawShadowGaps(runs) {
    if (!runs.length) return;
    var pos = [], att = [], ix = [], grid = {}, W = GAP_W;
    function cell(p) { return Math.round(p.x * 5) + '|' + Math.round(p.z * 5); }
    runs.forEach(function (r) { [r.a, r.b].forEach(function (p) { (grid[cell(p)] = grid[cell(p)] || []).push({ p: p, r: r }); }); });
    function inner(p, r) { // the far edge's corner: where the two far edges meet, or straight across
      var best = null, bd = 0.03, cx = Math.round(p.x * 5), cz = Math.round(p.z * 5);
      for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) (grid[(cx + i) + '|' + (cz + j)] || []).forEach(function (q) {
        var c = q.r.n.dot(r.n), d = Math.hypot(q.p.x - p.x, q.p.z - p.z);
        if (q.r !== r && Math.abs(q.r.y - r.y) < 0.01 && Math.abs(c) < 0.97 && d < bd) { bd = d; best = q.r; }
      });
      if (!best) return [p.x + r.n.x * W, p.z + r.n.z * W];
      // on both far edges: n . x = off + W for each wall
      var a = r.n, b = best.n, da = r.off + W, db = best.off + W, det = a.x * b.z - a.z * b.x;
      return [(da * b.z - db * a.z) / det, (a.x * db - b.x * da) / det];
    }
    runs.forEach(function (r) {
      var i0 = pos.length / 3, y = r.y - 0.003, ia = inner(r.a, r), ib = inner(r.b, r);
      pos.push(r.a.x, y, r.a.z, r.b.x, y, r.b.z, ib[0], y, ib[1], ia[0], y, ia[1]);
      for (var k = 0; k < 4; k++) att.push(r.n.x, r.n.z, r.off, r.lit ? 1 : 0);
      ix.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('gapN', new THREE.Float32BufferAttribute(att, 4)); g.setIndex(ix); g.computeVertexNormals();
    var gapMesh = new THREE.Mesh(g, gapMaterial()); gapMesh.userData.shadowGap = gapDrawn = true; coveGroup.add(gapMesh);
    /* The sun crept in under the ceiling: a shadow texel is 2.5 cm on a whole plot and the slab's shadow is taken
       from its underside, so the top 4 cm of a sunlit wall showed a row of bright teeth. A strip nobody sees,
       5 cm above the ceiling along each wall, closes that joint in the sun's picture only. */
    var cp = [], ci = [];
    runs.forEach(function (r) {
      var i0 = cp.length / 3, y = r.y + 0.05, n = r.n;
      [[r.a, -0.1], [r.b, -0.1], [r.b, 0.2], [r.a, 0.2]].forEach(function (c) { cp.push(c[0].x + n.x * c[1], y, c[0].z + n.z * c[1]); });
      ci.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    });
    var cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci); cg.computeVertexNormals();
    var seal = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    seal.castShadow = true; seal.userData.sunSeal = true; coveGroup.add(seal); renderer.shadowMap.needsUpdate = true;
    // the hidden LED's wash down the top of the wall, only as far down as there is wall
    var lit = runs.filter(function (r) { return r.lit && r.glow; });
    if (!lit.length) return;
    var gp = [], guv = [], gi = [];
    lit.forEach(function (r) {
      var i0 = gp.length / 3, x = r.n.x * 0.004, z = r.n.z * 0.004, y0 = r.y - 0.004, y1 = r.y - r.glow;
      gp.push(r.a.x + x, y0, r.a.z + z, r.b.x + x, y0, r.b.z + z, r.b.x + x, y1, r.b.z + z, r.a.x + x, y1, r.a.z + z);
      guv.push(0, 1, 1, 1, 1, 0, 0, 0); gi.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    });
    var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(guv, 2)); gg.setIndex(gi);
    glowMat = glowMat.clone(); glowMat.clippingPlanes = [cutPlane]; glowMat.map = coveWashTexture(); glowMat.side = THREE.DoubleSide;
    var glow = new THREE.Mesh(gg, glowMat); glow.renderOrder = 2; coveGroup.add(glow);
  }
  /* Downlights set out room by room: centred on the room, square to its longest wall, never on a joint of the
     60 x 60 tiles (every second tile's middle). The plain 1.5 m grid stays only where a space has no outline. */
  function layoutSpots(ceilingAbove) {
    D.levels.forEach(function (L, li) {
      var fy = L.elevation + (L._slabTop || 0), rooms = suspendedCeilings.filter(function (c) { return c.level === li; }).map(function (c) { return { r: c.room, mesh: c.mesh }; });
      allRooms(L).forEach(function (r) { if (r.poly && r.poly.length >= 3 && !rooms.some(function (q) { return q.r === r; })) rooms.push({ r: r, mesh: null }); });
      rooms.forEach(function (q) {
        var plan = q.r.poly.map(function (p) { return [p[0] - CX, CY - p[1]]; }), ax = [1, 0], longest = 0;
        plan.forEach(function (p, k) { var e = plan[(k + 1) % plan.length], dx = e[0] - p[0], dz = e[1] - p[1], l = dx * dx + dz * dz; if (l > longest) { longest = l; ax = [dx / Math.sqrt(l), dz / Math.sqrt(l)]; } });
        var ac = [-ax[1], ax[0]], u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        plan.forEach(function (p) { var u = p[0] * ax[0] + p[1] * ax[1], v = p[0] * ac[0] + p[1] * ac[1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); });
        function line(a, b) { // even places along one side
          var len = b - a, n, st; if (q.mesh) { st = 1.2; n = Math.max(1, Math.floor((len - 0.7) / st) + 1); } else { n = Math.max(1, Math.round(len / 1.5)); st = len / n; }
          var l = []; for (var i = 0; i < n; i++) l.push((a + b) / 2 + (i - (n - 1) / 2) * st); return l;
        }
        var made = [];
        line(u0, u1).forEach(function (u) { line(v0, v1).forEach(function (v) {
          var x = ax[0] * u + ac[0] * v, z = ax[1] * u + ac[1] * v; if (!inPoly(x + CX, CY - z, q.r.poly)) return;
          var h = ceilingAbove(x, fy + 1.6, z); if (!h || (q.mesh ? h.object !== q.mesh : h.point.y - fy <= 2.3)) return;
          made.push({ p: new THREE.Vector3(x, h.point.y - 0.012, z), level: li, ceiling: h.object, set: true });
        }); });
        if (!made.length) return;
        spots = spots.filter(function (s) { return s.set || s.level !== li || !inPoly(s.p.x + CX, CY - s.p.z, q.r.poly); }).concat(made);
      });
    });
  }
  function buildCeilings() {
    var ceils = [];
    if (meshGroups.ceil) meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceils.push(o); });
    if (!ceils.length) return;
    var cr = new THREE.Raycaster(), upV = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3();
    function ceilingAbove(x, y, z) {
      cr.set(o.set(x, y, z), upV); cr.near = 0; cr.far = 4.6;
      var h = cr.intersectObjects(ceils, false)[0];
      return h || null;
    }
    // Downlights: a 1.5 m grid over each level, wherever a ceiling is 2.3-4.6 m above the floor.
    D.levels.forEach(function (L, li) {
      if (!L.rooms.length && !(L.notes || []).length) return;
      var fy = L.elevation + (L._slabTop || 0), x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      (L.slabs || []).forEach(function (s) { s.poly.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }); });
      for (var x = x0 + 0.75; x < x1; x += 1.5) {
        for (var y = y0 + 0.75; y < y1; y += 1.5) {
          var w = P(x, y), ceiling = ceilingAbove(w.x, fy + 1.6, w.z);
          if (ceiling && (ceiling.point.y - fy > 2.3 || suspendedCeilings.some(function (c) { return c.mesh === ceiling.object; }))) {
            spots.push({ p: new THREE.Vector3(w.x, ceiling.point.y - 0.012, w.z), level: li, ceiling: ceiling.object });
          }
        }
      }
    });
    layoutSpots(ceilingAbove);
    suspendedCeilings.forEach(function (c) {
      if (spots.some(function (s) { return s.ceiling === c.mesh; })) return;
      spots.push({ p: new THREE.Vector3(c.center.x, c.finishedY - 0.012, c.center.y), level: c.level, ceiling: c.mesh });
    });
    // Cove: along the top edge of each interior wall face that meets a ceiling.
    var segs = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    var paves = []; if (meshGroups.pave) meshGroups.pave.traverse(function (o) { if (o.isMesh) paves.push(o); });
    var grounds = paves.slice(); ['floor', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide && !isGlass(o)) grounds.push(o); }); });
    var dnV = new THREE.Vector3(0, -1, 0);
    // Walls often run past the ceiling (exterior walls up to the parapet, partitions to the slab), so
    // a face's top edge is not where it meets the ceiling: each face is cut at every level's ceiling
    // height instead, and the cuts on one line are merged into runs.
    var cuts = {}, washSegs = [];
    var encl = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) encl.push(o); }); });
    function onPaving(x, fy, z) { cr.set(o.set(x, fy + 1.0, z), dnV); cr.near = 0; cr.far = 2; var g = cr.intersectObjects(grounds, false)[0]; return !!(g && paves.indexOf(g.object) >= 0); }
    [meshGroups.wall, meshGroups.ext].filter(Boolean).forEach(function (grp) {
      grp.traverse(function (mesh) {
        if (!mesh.isMesh || mesh.material.side === THREE.BackSide || isGlass(mesh)) return;
        var g = mesh.geometry, idx = g.index ? g.index.array : null, pos = g.attributes.position, cnt = idx ? idx.length : pos.count;
        for (var t = 0; t < cnt; t += 3) {
          var vs = [0, 1, 2].map(function (i) { return new THREE.Vector3().fromBufferAttribute(pos, idx ? idx[t + i] : t + i).applyMatrix4(mesh.matrixWorld); });
          n.crossVectors(e.subVectors(vs[1], vs[0]), c.subVectors(vs[2], vs[0])); n.y = 0;
          if (n.lengthSq() < 1e-8) continue;
          n.normalize();
          var ymin = Math.min(vs[0].y, vs[1].y, vs[2].y), ymax = Math.max(vs[0].y, vs[1].y, vs[2].y);
          if (ymax - ymin < 0.2) continue;
          D.levels.forEach(function (L, li) {
            var fy = L.elevation + (L._slabTop || 0);
            if (ymax < fy + 2.3) return; // (a face above a window head starts high: it still meets the ceiling)
            function sect(y) { // the triangle's horizontal cut at height y
              var q = [];
              for (var k = 0; k < 3; k++) { var A = vs[k], B = vs[(k + 1) % 3]; if ((A.y - y) * (B.y - y) < 0) { var f = (y - A.y) / (B.y - A.y); q.push(A.clone().lerp(B, f)); } else if (Math.abs(A.y - y) < 1e-4) q.push(A.clone()); }
              return q.length >= 2 ? [q[0], q[1]] : null;
            }
            var lo = sect(Math.min(fy + 1.6, ymax - 0.01)) || sect((ymin + ymax) / 2); if (!lo) return;
            var mx = (lo[0].x + lo[1].x) / 2, mz = (lo[0].z + lo[1].z) / 2;
            var ceilingHit = ceilingAbove(mx + n.x * 0.3, fy + 1.6, mz + n.z * 0.3);
            var cy = ceilingHit ? ceilingHit.point.y : null;
            if (cy == null || suspendedCeilings.some(function (c) { return c.mesh === ceilingHit.object; }) || cy - fy < 2.3) return;
            if (ymax < cy - 0.02 || ymin > cy - 0.25) return; // the face must reach the ceiling
            var hi = sect(cy - 0.01); if (!hi || hi[0].distanceTo(hi[1]) < 0.02) return;
            if (onPaving(mx + n.x * 0.8, fy, mz + n.z * 0.8)) return;
            var main = !!curtainRoom(mx + n.x * 0.8, fy + 0.3, mz + n.z * 0.8);
            var dir = new THREE.Vector3(-n.z, 0, n.x), off = n.x * hi[0].x + n.z * hi[0].z;
            var key = li + '|' + main + '|' + Math.round(Math.atan2(n.z, n.x) * 100) + '|' + Math.round(off * 50) + '|' + Math.round(cy * 20);
            var cut = cuts[key] || (cuts[key] = { n: n.clone(), dir: dir, off: off, y: cy, li: li, main: main, iv: [] });
            var t0 = dir.x * hi[0].x + dir.z * hi[0].z, t1 = dir.x * hi[1].x + dir.z * hi[1].z;
            cut.iv.push([Math.min(t0, t1), Math.max(t0, t1)]);
          });
        }
      });
    });
    Object.keys(cuts).forEach(function (k) {
      var cut = cuts[k], runs = [];
      cut.iv.sort(function (p, q) { return p[0] - q[0]; }).forEach(function (q) { var r = runs[runs.length - 1]; if (r && q[0] <= r[1] + 0.03) r[1] = Math.max(r[1], q[1]); else runs.push(q.slice()); });
      runs.forEach(function (r) {
        if (r[1] - r[0] < 0.3) return;
        var pa = new THREE.Vector3(cut.n.x * cut.off + cut.dir.x * r[0], cut.y, cut.n.z * cut.off + cut.dir.z * r[0]);
        var pb = new THREE.Vector3(cut.n.x * cut.off + cut.dir.x * r[1], cut.y, cut.n.z * cut.off + cut.dir.z * r[1]);
        var sg = { a: pa, b: pb, n: cut.n.clone(), y: cut.y, li: cut.li };
        if (r[1] - r[0] >= 0.5) washSegs.push(sg);
      });
    });
    buildWashers(washSegs);
    /* The ceiling of the main rooms (user, 2026-12-05: "the band ceilings are ugly", with photos of
       the look wanted): the ceiling stays one clean flat plane. Along every wall a 4 cm shadow gap
       (shadowGapRuns) holds a hidden warm LED that washes the top of the walls; across the field, slim black linear tracks
       run along the room's length with lit segments in them. No dropped band, nothing in a void. */
    var MAIN = { living: 1, majlis: 1, dining: 1, bedroom: 1 };
    // the main rooms: Revit rooms, and spaces Revit only labels (villa 4067 downstairs), grown from the label over the floor
    var zoneCuts = null, ceilRooms = D.levels.map(function (L, li) {
      var list = allRooms(L).filter(function (r) { return MAIN[r.type] && r.poly && r.poly.length >= 3; });
      if ((L.notes || []).length) {
        zoneCuts = zoneCuts || planSections(D.levels.map(function (L2) { return L2.elevation + (L2._slabTop || 0); }));
        list = list.concat(planZones(L, zoneCuts[li], planAxis()).filter(function (z) { return MAIN[z.type] && z.poly && z.poly.length >= 3; }));
      }
      return list;
    });
    function plainCeiling(h, fy) { return !!h && h.point.y - fy >= 2.3 && !suspendedCeilings.some(function (c) { return c.mesh === h.object; }); }
    shadowGapRuns(ceils, encl, paves, function (li, x, z) { return ceilRooms[li].some(function (r) { return inPoly(x + CX, CY - z, r.poly); }); },
      function (runs) { drawShadowGaps(runs); applyCeiling(); });
    // linear tracks over each main room, along its length
    var tracks = [], lit = [], trackRooms = [];
    D.levels.forEach(function (L, li) {
      var fy = L.elevation + (L._slabTop || 0);
      ceilRooms[li].forEach(function (r) {
        var plan = r.poly.map(function (p) { return [p[0] - CX, CY - p[1]]; }), ax = [1, 0], longest = 0;
        plan.forEach(function (p, k) { var nx = plan[(k + 1) % plan.length], dx = nx[0] - p[0], dz = nx[1] - p[1], l = dx * dx + dz * dz; if (l > longest) { longest = l; ax = [dx / Math.sqrt(l), dz / Math.sqrt(l)]; } });
        var ac = [-ax[1], ax[0]], u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        plan.forEach(function (p) { var u = p[0] * ax[0] + p[1] * ax[1], v = p[0] * ac[0] + p[1] * ac[1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); });
        var Wd = v1 - v0, Ln = u1 - u0;
        if (Wd < 2.4 || Ln < 2.6) return;
        var lines = Wd < 3.6 ? [(v0 + v1) / 2] : [v0 + Math.max(0.8, Wd * 0.25), v1 - Math.max(0.8, Wd * 0.25)];
        lines.forEach(function (v) {
          var run = null, runs = [];
          for (var u = u0 + 0.55; u <= u1 - 0.55 + 1e-6; u += 0.1) {
            var x = ax[0] * u + ac[0] * v, z = ax[1] * u + ac[1] * v, ok = inPoly(x + CX, CY - z, r.poly), h = null;
            if (ok) { h = ceilingAbove(x, fy + 1.6, z); ok = plainCeiling(h, fy) && (!run || Math.abs(h.point.y - run.y) < 0.03); }
            // 50 cm clear of the walls across the track
            if (ok) ok = [1, -1].every(function (sg) { cr.set(o.set(x, fy + 1.6, z), new THREE.Vector3(ac[0] * sg, 0, ac[1] * sg)); cr.near = 0; cr.far = 0.5; return !cr.intersectObjects(encl, false).length; });
            if (ok && !run) runs.push(run = { a: u, b: u, y: h.point.y });
            else if (ok) run.b = u;
            else run = null;
          }
          runs.forEach(function (rn) {
            if (rn.b - rn.a < 1.0) return;
            var tr = { a: new THREE.Vector3(ax[0] * rn.a + ac[0] * v, rn.y, ax[1] * rn.a + ac[1] * v), b: new THREE.Vector3(ax[0] * rn.b + ac[0] * v, rn.y, ax[1] * rn.b + ac[1] * v), li: li };
            tracks.push(tr);
            if (!trackRooms.some(function (q) { return q.r === r; })) trackRooms.push({ r: r, li: li });
            // lit segments of 60 cm with 60 cm of dark track between, centred on the run
            var len = rn.b - rn.a, nSeg = Math.max(1, Math.floor((len + 0.6) / 1.2)), span = nSeg * 1.2 - 0.6, st = (len - span) / 2;
            for (var k = 0; k < nSeg; k++) {
              var c0 = rn.a + st + k * 1.2 + 0.3;
              lit.push({ c: new THREE.Vector3(ax[0] * c0 + ac[0] * v, rn.y, ax[1] * c0 + ac[1] * v), th: tr });
              bandLights.push({ p: new THREE.Vector3(ax[0] * c0 + ac[0] * v, rn.y - 0.02, ax[1] * c0 + ac[1] * v), level: li, band: true });
            }
          });
        });
      });
    });
    if (tracks.length) {
      var trk = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), trackMat, tracks.length);
      var seg = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ledMat, lit.length);
      var M2 = new THREE.Matrix4(), R2 = new THREE.Matrix4(), S2 = new THREE.Matrix4(), dv = new THREE.Vector3();
      tracks.forEach(function (tr, i) {
        dv.subVectors(tr.b, tr.a); var len = dv.length(), th = Math.atan2(-dv.z, dv.x), mid = tr.a.clone().add(tr.b).multiplyScalar(0.5);
        tr.th = th;
        trk.setMatrixAt(i, M2.makeTranslation(mid.x, mid.y - 0.009, mid.z).multiply(R2.makeRotationY(th)).multiply(S2.makeScale(len, 0.018, 0.035)));
      });
      lit.forEach(function (l, i) { seg.setMatrixAt(i, M2.makeTranslation(l.c.x, l.c.y - 0.0205, l.c.z).multiply(R2.makeRotationY(l.th.th)).multiply(S2.makeScale(0.6, 0.007, 0.022))); }); // 6 mm proud of the track: flush, it broke into dashes from across the room
      coveGroup.add(trk, seg);
    }
    ceilingTracks = tracks.length;
    // the downlight grid stays out of a room lit by its tracks (a dropped ceiling keeps its own light)
    spots = spots.filter(function (s) {
      if (suspendedCeilings.some(function (c) { return c.mesh === s.ceiling; })) return true;
      var px = s.p.x + CX, py = CY - s.p.z;
      return !trackRooms.some(function (q) { return q.li === s.level && inPoly(px, py, q.r.poly); });
    });
    buildSpotFixtures();
  }
  var spotTrim = new THREE.MeshStandardMaterial({ color: 0x514d47, roughness: 0.72, clippingPlanes: [cutPlane] });
  var spotLens = new THREE.MeshStandardMaterial({ color: 0xbab2a3, emissive: 0xffdbb2, roughness: 0.6, clippingPlanes: [cutPlane] });
  function buildSpotFixtures() {
    if (spotMesh) {
      ceilGroup.remove(spotMesh);
      spotMesh.children.forEach(function (mesh) { mesh.geometry.dispose(); mesh.dispose(); });
    }
    spotMesh = null;
    if (!spots.length) return;
    spotMesh = new THREE.Group();
    var trim = new THREE.RingGeometry(0.026, 0.046, 20).rotateX(Math.PI / 2);
    var lens = new THREE.CircleGeometry(0.028, 20).rotateX(Math.PI / 2);
    [[trim, spotTrim, 0], [lens, spotLens, 0.006]].forEach(function (part) {
      var mesh = new THREE.InstancedMesh(part[0], part[1], spots.length), matrix = new THREE.Matrix4();
      spots.forEach(function (s, i) { mesh.setMatrixAt(i, matrix.makeTranslation(s.p.x, s.p.y + part[2], s.p.z)); });
      spotMesh.add(mesh);
    });
    ceilGroup.add(spotMesh);
  }
  /* Revit's own downlights, shown with "السقف الأصلي" (user, 2026-12-19, diba): their trims
     are octagons drawn exactly in the ceiling plane, so the edge flickered against the ceiling,
     and a twin spot came out green with nothing to say it was lit. Each lighting fixture lying
     flat against a ceiling becomes a round downlight at the same place and size, 1.5 mm under the
     ceiling: white trim, a warm reflector and a lit lens, with a soft glow on the ceiling round it.
     A twin (one side about twice the other) becomes two spots along its long side. */
  var revitSpotGroup = new THREE.Group(), revitSpotList = [], revitSpotElems = [], revitSpotBoxes = null, ceilLines = null, ceilAdds = [], coveLedMat = null;
  /* Revit cuts a hole in the ceiling for each fixture; its edges are steps for ceilOutline. The lines
     inside a fixture's footprint go (whichever of the two passes runs last does it). */
  function pruneSpotLines() {
    if (!ceilLines || !revitSpotBoxes || !revitSpotBoxes.length) return;
    ceilLines.updateMatrixWorld(true);
    var p = ceilLines.geometry.attributes.position.array, keep = [], a = new THREE.Vector3(), b = new THREE.Vector3();
    for (var i = 0; i < p.length; i += 6) {
      a.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(ceilLines.matrixWorld); b.set(p[i + 3], p[i + 4], p[i + 5]).applyMatrix4(ceilLines.matrixWorld);
      a.add(b).multiplyScalar(0.5);
      if (!revitSpotBoxes.some(function (B) { return B.containsPoint(a); })) for (var k = 0; k < 6; k++) keep.push(p[i + k]);
    }
    if (keep.length === p.length) return;
    ceilLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  }
  revitSpotGroup.visible = false; scene.add(revitSpotGroup);
  function downlightTexture(lens, emit) { // the face of a downlight, seen from below; lens = lit lens radius / disc radius
    // emit: the light it gives (black trim, a lit reflector, a bright lens) for the emissive map
    var n = 256, c = document.createElement('canvas'); c.width = c.height = n;
    var x = c.getContext('2d'), m = n / 2, rr = Math.min(0.8, lens + 0.22) * m;
    x.fillStyle = emit ? '#3A3631' : '#F4F2EE'; x.fillRect(0, 0, n, n); // white trim, a little lit by the lamp beside it (as light as the ceiling round it)
    var g = x.createRadialGradient(m, m, lens * m, m, m, rr); // the reflector: lit by the lamp, darker towards the trim
    if (emit) { g.addColorStop(0, '#B89A70'); g.addColorStop(1, '#1A140C'); } else { g.addColorStop(0, '#F3E6CF'); g.addColorStop(0.75, '#B9A68A'); g.addColorStop(1, '#8D7B64'); }
    x.fillStyle = g; x.beginPath(); x.arc(m, m, rr, 0, Math.PI * 2); x.fill();
    if (!emit) { x.strokeStyle = 'rgba(70,60,48,.6)'; x.lineWidth = 2.5; x.beginPath(); x.arc(m, m, rr, 0, Math.PI * 2); x.stroke(); } // the trim's inner edge
    var l = x.createRadialGradient(m, m, 0, m, m, lens * m); // the lens: brightest at the lamp
    l.addColorStop(0, '#FFFFFF'); l.addColorStop(0.6, emit ? '#FFF4E2' : '#FFFFFF'); l.addColorStop(1, emit ? '#E8D2B0' : '#FBF4E8');
    x.fillStyle = l; x.beginPath(); x.arc(m, m, lens * m, 0, Math.PI * 2); x.fill();
    var t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  function downlightGlow() { // light on the ceiling round the spot: strong at the trim, gone at 1 m
    var n = 128, c = document.createElement('canvas'); c.width = c.height = n;
    var x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, n, n);
    return new THREE.CanvasTexture(c);
  }
  var revitSpotMats = null;
  function buildRevitSpots() {
    revitSpotGroup.children.slice().forEach(function (m) { revitSpotGroup.remove(m); m.geometry.dispose(); });
    revitSpotList = []; revitSpotElems = []; revitSpotBoxes = []; var revitSpotPlates = [], patches = [];
    if (!meshGroups.furn || !meshGroups.ceil) return;
    // the ceiling faces, by half-metre cell: the plane each fixture is flush with
    var H = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    meshGroups.ceil.updateMatrixWorld(true);
    meshGroups.ceil.traverse(function (o) {
      if (!o.isMesh || o.material.side === THREE.BackSide || !o.geometry.index) return;
      var p = o.geometry.attributes.position, ix = o.geometry.index.array;
      for (var t = 0; t < ix.length; t += 3) {
        a.fromBufferAttribute(p, ix[t]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, ix[t + 1]).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, ix[t + 2]).applyMatrix4(o.matrixWorld);
        if (Math.abs(a.y - b.y) > 0.005 || Math.abs(a.y - c.y) > 0.005) continue;
        var x0 = Math.floor(Math.min(a.x, b.x, c.x) * 2), x1 = Math.floor(Math.max(a.x, b.x, c.x) * 2), z0 = Math.floor(Math.min(a.z, b.z, c.z) * 2), z1 = Math.floor(Math.max(a.z, b.z, c.z) * 2);
        if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4000) continue;
        for (var X = x0; X <= x1; X++) for (var Z = z0; Z <= z1; Z++) { var L = H[X + ',' + Z] || (H[X + ',' + Z] = []); if (L.indexOf(a.y) < 0) L.push(a.y); }
      }
    });
    var boxes = {}, groups = {}, bb = new THREE.Box3();
    meshGroups.furn.updateMatrixWorld(true);
    meshGroups.furn.traverse(function (o) {
      var bk = o.isMesh && o.userData.bk;
      if (!bk || bk.sourceCategory !== 'equipment' || !o.geometry.attributes.position.count) return;
      bb.setFromObject(o);
      if (boxes[bk.elem]) boxes[bk.elem].union(bb); else { boxes[bk.elem] = bb.clone(); groups[bk.elem] = elemGroups[bk.elem] || o.parent; }
    });
    var size = new THREE.Vector3();
    Object.keys(boxes).forEach(function (id) {
      var B = boxes[id]; B.getSize(size);
      var w = Math.max(size.x, size.z), sh = Math.min(size.x, size.z);
      if (size.y > 0.15 || w > 0.6 || sh < 0.04) return; // flat ceiling pieces only: no pendants, wall lights or strips
      var cx = (B.min.x + B.max.x) / 2, cz = (B.min.z + B.max.z) / 2, L = H[Math.floor(cx * 2) + ',' + Math.floor(cz * 2)] || [];
      var cy = null; L.forEach(function (y) { if (y >= B.min.y - 0.005 && y <= B.max.y + 0.005 && (cy == null || y < cy)) cy = y; });
      if (cy == null) return; // not against a ceiling
      var twin = w > sh * 1.6, r = (twin ? Math.min(sh, w / 2) : sh) / 2, li = D.levels.indexOf(levelAt(cy - 0.6)); // the storey under this ceiling
      (twin ? [-1, 1] : [0]).forEach(function (k) {
        var off = k * w / 4, p = new THREE.Vector3(cx + (size.x >= size.z ? off : 0), cy - (twin ? 0.008 : 0), cz + (size.x >= size.z ? 0 : off)); // a twin's two flanges stand on its plate
        revitSpotList.push({ p: p, r: r, level: li });
      });
      if (twin) revitSpotPlates.push({ x: cx, y: cy, z: cz, sx: size.x + 0.03, sz: size.z + 0.03 });
      else patches.push({ x: cx, y: cy, z: cz, sx: size.x + 0.004, sz: size.z + 0.004, bi: revitSpotBoxes.length });
      revitSpotBoxes.push(new THREE.Box3(new THREE.Vector3(B.min.x - 0.02, cy - 0.03, B.min.z - 0.02), new THREE.Vector3(B.max.x + 0.02, cy + 0.03, B.max.z + 0.02))); // a twin sits in one white trim plate, over Revit's cut-out
      revitSpotElems.push(groups[id]);
    });
    if (!revitSpotList.length) return;
    /* A real fixture, not a picture of one (diba, 2026-12-19: "flat, not like the AC grille beside it"):
       a white satin flange 2 cm deep with a rounded edge, a satin-metal baffle cone set back inside it
       and the lens at its top. All below the ceiling (the ceiling has no hole), so the depth reads from
       the flange to the lens. A twin stands on a white trim plate 8 mm thick. Sizes in metres; x by r. */
    if (!revitSpotMats) {
      var cm = { clippingPlanes: [cutPlane] };
      revitSpotMats = {
        trim: new THREE.MeshStandardMaterial(Object.assign({ color: 0xF6F4F0, emissive: 0xFFFFFF, emissiveIntensity: 0.36, roughness: 0.55, metalness: 0, envMapIntensity: 0.35, side: THREE.DoubleSide }, cm)), // glows like the ceiling round it (2729), or the white trim reads grey
        baffle: new THREE.MeshStandardMaterial(Object.assign({ color: 0x1A1918, roughness: 0.5, metalness: 0.25, envMapIntensity: 0.6, emissive: 0x000000, side: THREE.DoubleSide }, cm)), // matte black anti-glare cone: no gold ring round the lens (user, 2026-12-20)
        plate: new THREE.MeshStandardMaterial(Object.assign({ color: 0xF6F4F0, emissive: 0xFFFFFF, emissiveIntensity: 0.36, roughness: 0.55, metalness: 0, envMapIntensity: 0.35 }, cm)),
        glow: new THREE.MeshBasicMaterial({ map: downlightGlow(), color: 0xFFC98A, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false,
          clippingPlanes: [cutPlane], polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })
      };
      revitSpotMats.big = revitSpotMats.small = new THREE.MeshStandardMaterial(Object.assign({ color: 0xFFF8EE, emissive: 0xFFE7C8, roughness: 0.2, side: THREE.DoubleSide }, cm)); // the lens
      /* as a real architectural downlight (the owner's AI renders, then every villa, 2026-12-20): a black baffle round a bright lens, the
         contrast of a real architectural downlight; a round fixture of 30 cm and more is one lit diffuser
         in a slim white rim, not a small lamp in a wide ring */
      revitSpotMats.panel = new THREE.MeshStandardMaterial(Object.assign({ color: 0xFFFAF2, emissive: 0xFFEAD0, roughness: 0.6, side: THREE.DoubleSide }, cm)); // every villa since 2026-12-20
    }
    var V2 = THREE.Vector2;
    // profiles from the outer edge in (x: share of the radius, y: metres below the ceiling, negative)
    var flange = new THREE.LatheGeometry([new V2(1.0, -0.0005), new V2(0.995, -0.008), new V2(0.975, -0.016), new V2(0.94, -0.0195), new V2(0.82, -0.02), new V2(0.785, -0.0185), new V2(0.77, -0.016)].reverse(), 48);
    var cone = new THREE.LatheGeometry([new V2(0.77, -0.016), new V2(0.72, -0.011), new V2(0.64, -0.006), new V2(0.56, -0.004)], 48);
    var lens = new THREE.CircleGeometry(0.56, 40).rotateX(Math.PI / 2).translate(0, -0.0042, 0);
    var mx = new THREE.Matrix4(), halo = new THREE.CircleGeometry(1, 48).rotateX(Math.PI / 2);
    var isPanel = function (s) { return !!revitSpotMats.panel && s.r >= 0.15; }, lamps = revitSpotList.filter(function (s) { return !isPanel(s); }), panels = revitSpotList.filter(isPanel);
    var pRim = new THREE.LatheGeometry([new V2(1.0, -0.0005), new V2(0.995, -0.005), new V2(0.98, -0.008), new V2(0.955, -0.008), new V2(0.945, -0.006)].reverse(), 64);
    var pLens = new THREE.CircleGeometry(0.95, 64).rotateX(Math.PI / 2).translate(0, -0.006, 0);
    [[flange, revitSpotMats.trim, lamps], [cone, revitSpotMats.baffle, lamps], [lens, revitSpotMats.big, lamps], [pRim, revitSpotMats.trim, panels], [pLens, revitSpotMats.panel, panels]].forEach(function (part) {
      if (!part[2].length) { part[0].dispose(); return; }
      var m = new THREE.InstancedMesh(part[0], part[1], part[2].length);
      part[2].forEach(function (s, i) { m.setMatrixAt(i, mx.makeScale(s.r, 1, s.r).setPosition(s.p)); });
      m.castShadow = false; m.receiveShadow = true; revitSpotGroup.add(m);
    });
    if (revitSpotPlates.length) {
      var pm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.008, 1).translate(0, -0.004, 0), revitSpotMats.plate, revitSpotPlates.length);
      revitSpotPlates.forEach(function (q, i) { pm.setMatrixAt(i, mx.makeScale(q.sx, 1, q.sz).setPosition(q.x, q.y, q.z)); });
      pm.receiveShadow = true; revitSpotGroup.add(pm);
    }
    // the hole round a single fixture: filled flush with the ceiling's own finish (found just beside it)
    var ceilMeshes = []; meshGroups.ceil.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) ceilMeshes.push(o); });
    var rcp = new THREE.Raycaster(), upV = new THREE.Vector3(0, 1, 0), byMat = new Map();
    /* the cut-out turns with the fixture and is wider than its box (diba): the ceiling is only its
       underside, so the gap is measured from its corners, the ceiling's vertices within 20 cm */
    var pCell = {};
    patches.forEach(function (q) { q.h = null; var k = Math.floor(q.x * 2) + ',' + Math.floor(q.z * 2); (pCell[k] || (pCell[k] = [])).push(q); });
    ceilMeshes.forEach(function (o) {
      if (!o.geometry.index) return;
      var p = o.geometry.attributes.position, ix = o.geometry.index.array;
      for (var t = 0; t < ix.length; t += 3) {
        a.fromBufferAttribute(p, ix[t]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, ix[t + 1]).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, ix[t + 2]).applyMatrix4(o.matrixWorld);
        if (Math.abs(a.y - b.y) > 0.002 || Math.abs(a.y - c.y) > 0.002) continue;
        [a, b, c].forEach(function (v) {
          var gx = Math.floor(v.x * 2), gz = Math.floor(v.z * 2);
          for (var u = -1; u <= 1; u++) for (var w2 = -1; w2 <= 1; w2++) (pCell[(gx + u) + ',' + (gz + w2)] || []).forEach(function (q) {
            if (Math.abs(v.y - q.y) > 0.002 || (v.x - q.x) * (v.x - q.x) + (v.z - q.z) * (v.z - q.z) > 0.04) return; // the gap's own corners, within 20 cm
            q.h = q.h || [Infinity, -Infinity, Infinity, -Infinity];
            q.h[0] = Math.min(q.h[0], v.x); q.h[1] = Math.max(q.h[1], v.x); q.h[2] = Math.min(q.h[2], v.z); q.h[3] = Math.max(q.h[3], v.z);
          });
        });
      }
    });
    patches.forEach(function (q) {
      if (q.h) { var x0 = Math.min(q.h[0], q.x - q.sx / 2), x1 = Math.max(q.h[1], q.x + q.sx / 2), z0 = Math.min(q.h[2], q.z - q.sz / 2), z1 = Math.max(q.h[3], q.z + q.sz / 2);
        q.x = (x0 + x1) / 2; q.z = (z0 + z1) / 2; q.sx = x1 - x0 + 0.006; q.sz = z1 - z0 + 0.006; }
      var bx = revitSpotBoxes[q.bi]; bx.min.x = Math.min(bx.min.x, q.x - q.sx / 2 - 0.02); bx.max.x = Math.max(bx.max.x, q.x + q.sx / 2 + 0.02); bx.min.z = Math.min(bx.min.z, q.z - q.sz / 2 - 0.02); bx.max.z = Math.max(bx.max.z, q.z + q.sz / 2 + 0.02);
    });
    patches.forEach(function (q) {
      rcp.set(new THREE.Vector3(q.x + q.sx / 2 + 0.06, q.y - 0.3, q.z), upV); rcp.near = 0; rcp.far = 0.35;
      var h = rcp.intersectObjects(ceilMeshes, false)[0]; if (!h || Math.abs(h.point.y - q.y) > 0.01) return;
      (byMat.get(h.object.material) || byMat.set(h.object.material, []).get(h.object.material)).push(q);
    });
    byMat.forEach(function (list, mat) {
      // one plain mesh, not instances: the ceiling's shader places its finish by world position
      var pos = [], nor = [];
      list.forEach(function (q) {
        var y = q.y - 0.0006, x0 = q.x - q.sx / 2, x1 = q.x + q.sx / 2, z0 = q.z - q.sz / 2, z1 = q.z + q.sz / 2;
        pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1);
        for (var k = 0; k < 6; k++) nor.push(0, -1, 0);
      });
      var pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      var pm2 = new THREE.Mesh(pg, mat); pm2.receiveShadow = true; revitSpotGroup.add(pm2);
    });
    pruneSpotLines();
    /* no glow disc on the ceiling round each fixture: a downlight's cone points down, so the ceiling
       round it stays unlit (the owner, 2026-12-20: "why do circles show on the ceiling?"); the light
       shows in the lens itself, on the floor and on the walls (the night spots below) */
    halo.dispose();
  }
  // Night: the downlights nearest the visitor light the space (a few real lights, reused).
  var pool = [];
  // downlights shine down, as the real ones do: a point light just under a white ceiling lit the
  // ceiling itself and burnt it white at night (user, 2026-12-05). A chandelier gets a wide cone.
  for (var pi = 0; pi < 8; pi++) { var pl = new THREE.SpotLight(0xFFD2A0, 0, 7, Math.PI / 3, 0.7, 2); pool.push(pl); scene.add(pl); scene.add(pl.target); }
  var lastPick = 0;
  function nightLights(now) {
    var outside = MESH && S.night && S.walk && S.garden && gardenLamps.length > 0 && openSkyAbove();
    var on = MESH && S.night && (outside || spots.length || bandLights.length || revitSpotList.length);
    if (!on) { if (glassMat && FRESH) glassMat.emissive.setHex(0x000000); pool.forEach(function (l) { l.intensity = 0; }); return; }
    if (now - lastPick < 250) return;
    lastPick = now;
    var focus = S.walk ? W.eye : cam.t, li = S.level;
    var near = function (p, q) { return p.p.distanceToSquared(focus) - q.p.distanceToSquared(focus); };
    var ch = S.ceil === 'flat' ? [] : chandSpots.filter(function (s) { return s.level === li && s.p.distanceTo(focus) < 9; }).sort(near).slice(0, 2);
    // the nearest lights, at least 2.2 m apart: the lit segments of one track sit 1.2 m apart, and six
    // of them together burnt the living room white at night (user, 2026-12-05)
    var picked = ch.slice();
    if (FRESH && S.walk) { // under the open sky the blue hour lights the facades and the rooms' warm fill stays indoors, so the wall lights read
      hemi.intensity = outside ? 0.3 : 0.15; hemi.color.set(outside ? 0x93A6DC : 0xB08A62);
      keyLight.intensity = outside ? 0.05 : 0.2; fillLight.intensity = keyLight.intensity * 0.55;
      renderer.toneMappingExposure = outside ? 0.72 : 1.12;
      if (glassMat) { glassMat.emissive.setHex(outside ? 0xFFB26B : 0x000000); glassMat.emissiveIntensity = 0.12; } // rooms lit warm, seen through the glass
    }
    if (outside) picked = gardenLamps.slice().sort(near).slice(0, 4); // the wall lights nearest the visitor, then the rooms behind the glass
    (S.ceil === 'revit' && revitSpotList.length ? revitSpotList : spots.concat(bandLights)).filter(function (s) { return s.level === li; }).sort(near).some(function (s) {
      if (picked.length >= pool.length) return true;
      if (!picked.some(function (q) { return q.p.distanceToSquared(s.p) < 2.2 * 2.2; })) picked.push(s);
      return false;
    });
    picked.forEach(function (s, i) {
        pool[i].position.set(s.p.x, s.p.y - (s.chand ? 0 : 0.05), s.p.z);
        pool[i].target.position.set(s.p.x, s.p.y - 3, s.p.z); pool[i].target.updateMatrixWorld();
        pool[i].angle = s.chand ? Math.PI * 0.45 : Math.PI / 3;
        pool[i].intensity = (S.walk ? 0.9 : 0.65) * (s.out ? 0.8 : s.chand ? 1.25 : s.wash ? 0.45 : s.band ? 0.6 : 1); pool[i].distance = s.chand ? 9 : 8;
      });
    for (var k = picked.length; k < pool.length; k++) pool[k].intensity = 0;
  }
  /* One ceiling (user, 2026-12-05: the dropped band was ugly; photos of the look wanted). Main rooms
     (living, majlis, dining, bedrooms): one flat clean ceiling, a 4 cm shadow gap round its edge with
     a hidden warm LED washing the top of the walls, and slim black linear tracks with lit segments
     along the room. Baths, kitchens and dressing rooms: a dropped ceiling with downlights. Halls and
     service rooms: a flat ceiling with a 1.5 m downlight grid. */
  var CEILS = [{ id: 'cove', ar: 'سقف مودرن بسيط', en: 'Minimal modern ceiling',
    arD: 'في الصالات والمجالس والطعام وغرف النوم: سقف جبس مستوي نظيف، فاصل ظل 4 سم عند كل الحوائط بإضاءة LED دافئة 3000K مخفية تغسل أعلاها، ومسارات إضاءة خطية سوداء رفيعة بطول الغرفة · الحمامات والمطابخ والدريسنج: سقف ساقط بنفس فاصل الظل وسبوتات في منتصف البلاطات · الممرات والخدمات: سقف مستوي بنفس فاصل الظل وسبوتات متمركزة في المكان',
    enD: 'Living rooms, majlis, dining and bedrooms: a clean flat gypsum ceiling, a 4 cm perimeter shadow gap with a hidden warm 3000K LED washing the top of the walls, and slim black linear light tracks along the room · baths, kitchens and dressing rooms: a dropped ceiling with the same shadow gap and downlights centred on the tiles · halls and service rooms: flat, the same shadow gap, downlights centred on the room' },
    // the ceilings exactly as modelled in Revit: none of the gypsum, coves, tracks, downlights, dropped ceilings or chandeliers (the owner, 2026-12-19); ?ceil=revit
    { id: 'revit', ar: 'السقف الأصلي', en: 'Original ceiling', // every project type (villas, buildings, hospitals), user 2026-12-19
      arD: 'السقف زي ما هو في الموديل الأصلي بالظبط: من غير جبس ولا إضاءة مخفية ولا مسارات ولا سبوتات ولا سقف ساقط ولا نجف.',
      enD: 'The ceilings exactly as in the original model: no gypsum details, hidden LEDs, tracks, downlights, dropped ceilings or chandeliers.' }];
  function applyCeiling() {
    var sc = CEILS.filter(function (c) { return c.id === S.ceil; })[0] || CEILS[0], plain = sc.id === 'flat' || sc.id === 'revit';
    if (spotMesh) spotMesh.visible = !plain;
    if (washMesh) { washMesh.visible = !plain; washMat.opacity = S.night ? 0.32 : 0.10; }
    coveGroup.visible = sc.id === 'cove';
    chandGroup.visible = !plain;
    suspendedCeilings.forEach(function (c) { c.mesh.visible = sc.id !== 'revit'; }); // the dropped ceilings of baths, kitchens, dressing rooms
    // the step faces and recess shades go with their ceiling; the hidden LED is lit on the original ceiling only (ours has its own coves)
    ceilAdds.forEach(function (m) { m.visible = m.userData.ceilSrc.visible && (m.userData.coveLed ? sc.id === 'revit' : !(m.userData.shade && sc.id === 'revit')); });
    gapU.gapAmb.value = S.night ? 0.3 : 1; gapU.gapLed.value = S.night ? 1.1 : 0.02;
    if (coveLedMat) coveLedMat.opacity = S.night ? 1 : 0.6;
    revitSpotGroup.visible = sc.id === 'revit' && revitSpotList.length > 0; // Revit's downlights, round and lit
    if (trimParts.gap) { var fin = SCHEMES.filter(function (x) { return x.id === S.finish; })[0] || SCHEMES[0]; trimParts.gap.visible = !gapDrawn && (fin.id === 'warm' || fin.id === 'calm') && sc.id !== 'revit'; } // the shadow gap is ours, not Revit's
    revitSpotElems.forEach(function (g) { g.visible = !revitSpotGroup.visible; });
    if (revitSpotMats) { revitSpotMats.big.emissiveIntensity = revitSpotMats.small.emissiveIntensity = COVE_LED ? (S.night ? 2.2 : 1.3) : S.night ? 1.6 : 0.9; if (revitSpotMats.panel) revitSpotMats.panel.emissiveIntensity = S.night ? 1.5 : 0.95; revitSpotMats.glow.opacity = S.night ? 0.5 : 0.14; revitSpotMats.trim.emissiveIntensity = revitSpotMats.plate.emissiveIntensity = S.night ? 0.05 : 0.36; }
    dirtyShadow();
    ledMat.emissiveIntensity = S.night ? 1.25 : 0.5;
    spotLens.emissiveIntensity = S.night ? 0.85 : 0.08;
    glowMat.opacity = S.night ? 0.55 : 0.15; // a soft wash, not a stripe of light
    [].forEach.call($('ceils').children, function (b) { b.classList.toggle('on', b.dataset.id === sc.id); });
    $('ceilNote').textContent = S.lang === 'ar' ? sc.arD : sc.enD;
  }
  function renderCeilings() {
    var box = $('ceils'); $('kCeil').textContent = T('ceiling');
    box.innerHTML = ''; box.hidden = CEILS.length < 2;
    CEILS.forEach(function (c) {
      var b = document.createElement('button'); b.className = 'fin'; b.dataset.id = c.id;
      b.textContent = S.lang === 'ar' ? c.ar : c.en;
      b.onclick = function () { S.ceil = c.id; applyCeiling(); };
      box.appendChild(b);
    });
    applyCeiling();
  }
  /* ---------- proposed garden and facade lighting (the owner, 2026-12-23) ----------
     A bare plot reads as an unfinished model. Palms, shrubs, path lights and wall lights are placed
     where the exported model proves there is room for them, and nowhere else. They are a display
     proposal, not part of the Revit design: one button (S.garden) hides them and their light, and the palms have
     their own (S.palms), off at first.
     Two kinds of small GPU maps answer "what is here": one from straight above (lawn, building, height)
     and one per facade (solid wall or opening), so no slow ray casting is needed.
     Everything is instanced geometry without see-through textures, and adds no lamps to the scene. */
  var gardenGroup = new THREE.Group(), palmGroup = new THREE.Group(), gardenFar = new THREE.Group(), gardenGlow = [], gardenLamps = [], gardenLens = null, gardenInfo = null;
  scene.add(gardenGroup); scene.add(palmGroup);
  function gardenShow() {
    gardenGroup.visible = S.garden;
    palmGroup.visible = gardenFar.visible = S.palms; // palms are optional, off until asked for (the owner, 2026-12-23)
    gardenGlow.forEach(function (m) { m.visible = S.night; });
    if (gardenLens) gardenLens.emissiveIntensity = S.night ? 1.6 : 0.12;
  }
  // Renders the given meshes with an orthographic camera; each pixel holds an id and a 16-bit distance from the camera.
  function idMap(list, cam2, w, h) {
    var sc2 = new THREE.Scene(), mats = {}, buf = new Uint8Array(w * h * 4), far = cam2.far;
    list.forEach(function (it) {
      var mat = mats[it.id] || (mats[it.id] = new THREE.ShaderMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { id: { value: it.id }, far: { value: far } },
        vertexShader: 'varying float d; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); d = -p.z; gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform float id; uniform float far; varying float d; void main() { float v = floor(clamp(d / far, 0.0, 1.0) * 65535.0); gl_FragColor = vec4(id / 255.0, floor(v / 256.0) / 255.0, mod(v, 256.0) / 255.0, 1.0); }' }));
      var m = new THREE.Mesh(it.o.geometry, mat); m.matrixAutoUpdate = false; m.matrix.copy(it.o.matrixWorld); m.frustumCulled = false; sc2.add(m);
    });
    var rt = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    var old = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()).clone(), al = renderer.getClearAlpha(), sh = renderer.shadowMap.needsUpdate;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc2, cam2);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    renderer.setRenderTarget(old); renderer.setClearColor(col, al); renderer.shadowMap.needsUpdate = sh; rt.dispose();
    Object.keys(mats).forEach(function (k) { mats[k].dispose(); });
    return { w: w, h: h, id: function (i) { return buf[i * 4]; }, d: function (i) { return (buf[i * 4 + 1] * 256 + buf[i * 4 + 2]) / 65535 * far; } };
  }
  // Distance (in cells) from every cell to the nearest cell where test(i) holds: two sweeps.
  function distField(w, h, test) {
    var f = new Float32Array(w * h), i, x, y, R2 = Math.SQRT2;
    for (i = 0; i < f.length; i++) f[i] = test(i) ? 0 : 1e6;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x;
      if (x) f[i] = Math.min(f[i], f[i - 1] + 1);
      if (y) { f[i] = Math.min(f[i], f[i - w] + 1); if (x) f[i] = Math.min(f[i], f[i - w - 1] + R2); if (x < w - 1) f[i] = Math.min(f[i], f[i - w + 1] + R2); } }
    for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) { i = y * w + x;
      if (x < w - 1) f[i] = Math.min(f[i], f[i + 1] + 1);
      if (y < h - 1) { f[i] = Math.min(f[i], f[i + w] + 1); if (x < w - 1) f[i] = Math.min(f[i], f[i + w + 1] + R2); if (x) f[i] = Math.min(f[i], f[i + w - 1] + R2); } }
    return f;
  }
  // Triangle soup with its own normals and colours.
  function soup() {
    var P3 = [], N3 = [], C3 = [];
    return {
      tri: function (a, b, c, n, col) { [a, b, c].forEach(function (p) { P3.push(p[0], p[1], p[2]); N3.push(n[0], n[1], n[2]); C3.push(col.r, col.g, col.b); }); },
      count: function () { return P3.length / 9; },
      geo: function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N3, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C3, 3));
        return g;
      }
    };
  }
  function linCol(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  // A date palm: a ringed trunk and arching fronds, every leaflet one thin triangle.
  function palmGeo(H, fronds, pairs, seed) {
    var s = soup(), r = rng(seed), segs = 18, sides = 9, i, j, k, a, b, bark = [linCol('#AD997F'), linCol('#A08B72')], leaf = [linCol('#7A9650'), linCol('#668546'), linCol('#8E9F5E')];
    var lean = 0.25 * (r() - 0.5), ring = function (t) { return { x: lean * t * t, y: H * t, r: 0.2 - 0.05 * t + (t < 0.06 ? 0.06 : 0) }; };
    for (i = 0; i < segs; i++) { a = ring(i / segs); b = ring((i + 1) / segs);
      for (j = 0; j < sides; j++) {
        var u0 = j / sides * Math.PI * 2, u1 = (j + 1) / sides * Math.PI * 2, um = (u0 + u1) / 2, n = [Math.cos(um), 0, Math.sin(um)], wide = 1.07;
        var p0 = [a.x + Math.cos(u0) * a.r, a.y, Math.sin(u0) * a.r], p1 = [a.x + Math.cos(u1) * a.r, a.y, Math.sin(u1) * a.r];
        var q0 = [b.x + Math.cos(u0) * b.r * wide, b.y, Math.sin(u0) * b.r * wide], q1 = [b.x + Math.cos(u1) * b.r * wide, b.y, Math.sin(u1) * b.r * wide];
        s.tri(p0, q0, p1, n, bark[i % 2]); s.tri(p1, q0, q1, n, bark[i % 2]);
      } }
    var top = [ring(1).x, H, 0];
    for (k = 0; k < fronds; k++) {
      var az = k * 2.39996 + r() * 0.3, f = k / fronds, el = (78 - 100 * f) * Math.PI / 180, L = 2.0 + r() * 0.5, sag = 0.9 + 0.5 * f;
      var dx = Math.cos(az), dz = Math.sin(az), at = function (t) { var h = L * t * Math.cos(el * (1 - 0.35 * t)); return [top[0] + dx * h, top[1] + L * t * Math.sin(el) - sag * t * t, top[2] + dz * h]; };
      var col = leaf[k % 3];
      for (i = 0; i < pairs; i++) {
        var t = 0.12 + 0.86 * i / (pairs - 1), c = at(t), c2 = at(Math.min(1, t + 0.5 / pairs)), len = 0.10 + 0.46 * Math.sin(Math.PI * (0.18 + 0.74 * t));
        for (j = -1; j <= 1; j += 2) {
          var tip = [c[0] - dz * j * len * 0.8 + dx * len * 0.55, c[1] - len * 0.32, c[2] + dx * j * len * 0.8 + dz * len * 0.55];
          var nn = new THREE.Vector3(dx * 0.35 - dz * j * 0.4, 1, dz * 0.35 + dx * j * 0.4).normalize();
          s.tri(c, c2, tip, [nn.x, nn.y, nn.z], col);
        }
      }
    }
    return s.geo();
  }
  // A shrub: arching blades from one crown, broad and short.
  function shrubGeo(blades, h, spread, seed) {
    var s = soup(), r = rng(seed), cols = [linCol('#6B8A49'), linCol('#82995A'), linCol('#587A40')];
    for (var i = 0; i < blades; i++) {
      var az = i * 2.39996, f = 0.35 + 0.65 * r(), dx = Math.cos(az), dz = Math.sin(az), w = 0.035 + 0.02 * r(), hh = h * (0.65 + 0.35 * r()) * (1.15 - 0.4 * f), sp = spread * f;
      var a = [-dz * w * 0.6, 0, dx * w * 0.6], b = [dz * w * 0.6, 0, -dx * w * 0.6], m1 = [dx * sp * 0.45 - dz * w, hh * 0.8, dz * sp * 0.45 + dx * w], m2 = [dx * sp * 0.45 + dz * w, hh * 0.8, dz * sp * 0.45 - dx * w], tip = [dx * sp, hh * (0.75 + 0.25 * r()), dz * sp];
      var n1 = new THREE.Vector3(dx * 0.6, 0.8, dz * 0.6).normalize(), n = [n1.x, n1.y, n1.z], c = cols[i % 3];
      s.tri(a, m1, b, n, c); s.tri(b, m1, m2, n, c); s.tri(m1, tip, m2, n, c);
    }
    return s.geo();
  }
  function glowTex(draw, w, h) {
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
  }
  function buildGarden() {
    if (!outsideGround || !plotBounds || gardenInfo) return;
    var t0 = performance.now(), PX = 0.125, size = plotBounds.getSize(new THREE.Vector3()), r = rng(41), phone = MOB.matches;
    PX = Math.max(PX, Math.max(size.x, size.z) / 900);
    var w = Math.ceil(size.x / PX), h = Math.ceil(size.z / PX), grade = outsideGround.position.y, top = plotBounds.max.y + 30, ctr = plotBounds.getCenter(new THREE.Vector3());
    scene.updateMatrixWorld(true);
    var LAWN = 1, PAVE = 2, BUILT = 3, LEAF = 4, THING = 5, all = [], walls = [], doors = [];
    Object.keys(meshGroups).forEach(function (k) {
      if (!meshGroups[k]) return;
      meshGroups[k].traverse(function (o) {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position || Array.isArray(o.material) || o.material.side === THREE.BackSide || o.material.depthWrite === false) return;
        var bk = o.userData.bk, kind = bk ? outdoorKind(bk, lookOf(bk)) : null;
        var id = kind === 'grass' ? LAWN : k === 'pave' || k === 'floor' ? PAVE : k === 'door' || k === 'leaf' ? LEAF : k === 'furn' ? THING : BUILT;
        if (o.material.transparent && id === BUILT) id = LEAF; // glass
        all.push({ o: o, id: id }); if (id === BUILT || id === LEAF) walls.push({ o: o, id: id }); if (k === 'door' || k === 'leaf') doors.push({ o: o, id: LEAF });
      });
    });
    function above(list, from) { // looking straight down from the height `from`
      var c = new THREE.OrthographicCamera(-w * PX / 2, w * PX / 2, h * PX / 2, -h * PX / 2, 0, from - grade + 4);
      c.position.set(ctr.x, from, ctr.z); c.up.set(0, 0, -1); c.lookAt(ctr.x, from - 1, ctr.z); c.updateMatrixWorld(); c.updateProjectionMatrix();
      return idMap(list, c, w, h);
    }
    var map = above(all, top), low = doors.length ? above(doors, grade + 2.4) : null; // doors and windows at ground level
    var X = function (i) { return ctr.x + ((i % w) + 0.5 - w / 2) * PX; }, Z = function (i) { return ctr.z - (Math.floor(i / w) + 0.5 - h / 2) * PX; }, Y = function (i) { return top - map.d(i); };
    var lawnD = distField(w, h, function (i) { return map.id(i) !== LAWN || i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1); });
    var paveD = distField(w, h, function (i) { return map.id(i) === PAVE; });
    var builtD = distField(w, h, function (i) { var k = map.id(i); return (k === BUILT || k === LEAF || k === THING) && Y(i) > grade + 0.9; });
    var doorD = low ? distField(w, h, function (i) { return low.id(i) === LEAF; }) : null;
    var arr = arrival(), ax = arr.look.x - arr.p.x, az = arr.look.z - arr.p.z, al = Math.hypot(ax, az) || 1;
    function offWay(x, z) { // distance from the line the visitor arrives along
      var t = Math.max(0, Math.min(1, ((x - arr.p.x) * ax + (z - arr.p.z) * az) / (al * al))); return Math.hypot(x - arr.p.x - ax * t, z - arr.p.z - az * t);
    }
    var cells = []; for (var i = 0; i < w * h; i++) if (map.id(i) === LAWN && Y(i) < grade + 1.6) cells.push(i);
    for (i = cells.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), q = cells[i]; cells[i] = cells[j]; cells[j] = q; } // no visible grid
    function scatter(cap, gap, ok) {
      var out = [];
      for (var n = 0; n < cells.length && out.length < cap; n++) {
        var c = cells[n]; if (!ok(c)) continue;
        var x = X(c), z = Z(c); if (out.some(function (p) { return Math.hypot(p.x - x, p.z - z) < gap; })) continue;
        out.push(new THREE.Vector3(x, Y(c), z));
      }
      return out;
    }
    var M = function (f, i) { return f ? f[i] * PX : 1e6; };
    // the view out of each entrance, and the way up to it, stays open: no palm within 1.8 m of a door's axis, 14 m out
    var hinges = []; ((D.mesh && D.mesh.doors) || []).forEach(function (d) { (Array.isArray(d[0]) ? d : [d]).forEach(function (q) { hinges.push(P(q[0], q[1])); }); });
    function cellAt(x, z) { return Math.round((ctr.z - z) / PX + h / 2 - 0.5) * w + Math.round((x - ctr.x) / PX + w / 2 - 0.5); }
    hinges = hinges.filter(function (q) { return doorD && doorD[cellAt(q.x, q.z)] * PX < 0.4; }); // ground-level doors only
    var pa = planAxis();
    function onDoorAxis(x, z) {
      return hinges.some(function (q) {
        var vx = q.x - x, vz = q.z - z, a = Math.abs(vx * pa[0] - vz * pa[1]), b = Math.abs(vx * pa[1] + vz * pa[0]), len = Math.hypot(vx, vz);
        if (Math.min(a, b) > 1.8 || Math.max(a, b) > 14) return false;
        for (var t = 0.5; t < len - 1.5; t += 0.4) { // a door inside the house does not count (1.5 m allows for a porch)
          if (builtD[cellAt(x + vx * t / len, z + vz * t / len)] === 0) return false;
        }
        return true;
      });
    }
    var palms = scatter(phone ? 6 : 9, 4.6, function (c) { return M(lawnD, c) > 0.55 && M(builtD, c) > 2.5 && M(doorD, c) > 2.6 && offWay(X(c), Z(c)) > 2.2 && !onDoorAxis(X(c), Z(c)); });
    var shrubs = scatter(phone ? 110 : 200, 0.5, function (c) { return M(lawnD, c) > 0.24 && M(lawnD, c) < 0.8 && M(builtD, c) < 1.1 && M(doorD, c) > 1.5 && offWay(X(c), Z(c)) > 1.2; });
    var posts = scatter(14, 3.2, function (c) { return M(lawnD, c) > 0.18 && M(lawnD, c) < 0.36 && M(paveD, c) < 0.6 && M(builtD, c) > 0.7 && M(doorD, c) > 1.3; });
    // outside the plot: palms around, so the house does not stand in an empty plain
    var far = [], start = exteriorStart();
    for (i = 0; i < 400 && far.length < (phone ? 22 : 38); i++) {
      var an = r() * Math.PI * 2, rad = Math.max(size.x, size.z) * 0.5 + 5 + Math.pow(r(), 1.3) * 40, fx = ctr.x + Math.cos(an) * rad, fz = ctr.z + Math.sin(an) * rad;
      if (fx > plotBounds.min.x - 5 && fx < plotBounds.max.x + 5 && fz > plotBounds.min.z - 5 && fz < plotBounds.max.z + 5) continue;
      if (Math.hypot(fx - start.x, fz - start.z) < 9 || far.some(function (p) { return Math.hypot(p.x - fx, p.z - fz) < 5; })) continue;
      if (exteriorGates.some(function (g) { var along = g.side.axis === 'x' ? fz : fx, out = (g.side.axis === 'x' ? fx : fz) - g.side.at; return Math.abs(along - g.center) < 6 && out * g.side.sign > 0; })) continue; // the way to each gate stays open
      far.push(new THREE.Vector3(fx, grade, fz));
    }
    var o3 = new THREE.Object3D(), tint = new THREE.Color();
    function instances(geo, mat, pts, parent, shadow, size2) {
      if (!pts.length) return null;
      var im = new THREE.InstancedMesh(geo, mat, pts.length);
      pts.forEach(function (p, n) {
        o3.position.copy(p); o3.rotation.set(0, size2 ? r() * Math.PI * 2 : 0, 0); o3.scale.setScalar(size2 ? size2[0] + r() * size2[1] : 1); o3.updateMatrix(); im.setMatrixAt(n, o3.matrix);
        if (size2) im.setColorAt(n, tint.setScalar(0.85 + r() * 0.3));
      });
      im.castShadow = !!shadow; im.receiveShadow = !!shadow; im.frustumCulled = false; parent.add(im); return im;
    }
    var green = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, envMapIntensity: 0.5, clippingPlanes: [cutPlane], clipShadows: true });
    instances(palmGeo(4.6, phone ? 24 : 32, phone ? 20 : 26, 7), green, palms, palmGroup, true, [0.85, 0.35]);
    instances(shrubGeo(26, 0.62, 0.48, 13), green, shrubs, gardenGroup, true, [0.75, 0.6]);
    instances(palmGeo(5.4, 20, 10, 23), green, far, gardenFar, false, [0.8, 0.6]);
    outsideGround.parent.add(gardenFar);
    // solid wall faces round the house, one small map per side
    var hb = houseBox(), hc = hb.getCenter(new THREE.Vector3()), hs = hb.getSize(new THREE.Vector3()), R = Math.hypot(hs.x, hs.z) / 2 + 5, ua = planAxis(), phi = Math.atan2(ua[0], -ua[1]);
    var fpx = 0.1, fw = Math.ceil(2 * R / fpx), lo = grade - 0.2, fh = 48, sconces = [];
    for (var sd = 0; sd < 4; sd++) {
      var dir = new THREE.Vector3(Math.sin(phi + sd * Math.PI / 2), 0, Math.cos(phi + sd * Math.PI / 2)), right = new THREE.Vector3().crossVectors(UPV, dir);
      var reach = (Math.abs(dir.x) * hs.x + Math.abs(dir.z) * hs.z) / 2 + 2.5, fc = new THREE.OrthographicCamera(-fw * fpx / 2, fw * fpx / 2, fh * fpx / 2, -fh * fpx / 2, 0, reach + 2);
      fc.position.copy(hc).addScaledVector(dir, reach); fc.position.y = lo + fh * fpx / 2; fc.lookAt(fc.position.clone().sub(dir)); fc.updateMatrixWorld(); fc.updateProjectionMatrix();
      var fm = idMap(walls, fc, fw, fh), depth = [];
      for (var cx = 0; cx < fw; cx++) { // a column is wall when it is one flat face from 1.0 to 3.3 m
        var d0 = null; for (var ry = 12; ry <= 35; ry++) { var ci = ry * fw + cx, dd = fm.d(ci); if (fm.id(ci) !== BUILT || (d0 != null && Math.abs(dd - d0) > 0.04)) { d0 = null; break; } if (d0 == null) d0 = dd; }
        depth.push(d0);
      }
      for (cx = 0; cx < fw;) {
        if (depth[cx] == null) { cx++; continue; }
        var end = cx; while (end + 1 < fw && depth[end + 1] != null && Math.abs(depth[end + 1] - depth[cx]) < 0.04) end++;
        var len = (end - cx + 1) * fpx, n2 = len < 0.9 ? 0 : Math.max(1, Math.round(len / 4.2));
        for (var s2 = 0; s2 < n2; s2++) {
          var u = (cx + (s2 + 0.5) * (end - cx + 1) / n2 - fw / 2) * fpx, p = fc.position.clone().addScaledVector(right, u).addScaledVector(dir, -depth[cx]);
          var fp = p.clone().addScaledVector(dir, 0.4), mi = Math.round((ctr.z - fp.z) / PX + h / 2 - 0.5) * w + Math.round((fp.x - ctr.x) / PX + w / 2 - 0.5);
          if (mi < 0 || mi >= w * h || !map.id(mi)) continue; // off the plot
          var ground = map.id(mi) === LAWN || map.id(mi) === PAVE ? Y(mi) : grade; if (ground > grade + 1.2 || ground < grade - 0.5) ground = grade; // a balcony overhead, a light well below
          if (sconces.some(function (q) { return Math.hypot(q.p.x - p.x, q.p.z - p.z) < 2.4; })) continue;
          p.y = ground + 2.05; sconces.push({ p: p, dir: dir, g: ground, w: Math.min(1.9, len / n2 - 0.1), t: Math.min(grade + 3.3, ground + 3.4) });
        }
        cx = end + 1;
      }
    }
    sconces.sort(function (a, b) { return a.p.distanceToSquared(arr.p) - b.p.distanceToSquared(arr.p); }); sconces = sconces.slice(0, 26);
    // fixtures: bronze bodies, one warm lens material; the light on walls and ground is drawn, not computed
    var bronze = new THREE.MeshStandardMaterial({ color: linCol('#3A332B'), roughness: 0.45, metalness: 0.6, clippingPlanes: [cutPlane] });
    gardenLens = new THREE.MeshStandardMaterial({ color: 0xFFF1DC, emissive: 0xFFB56B, emissiveIntensity: 0.12, roughness: 0.5, clippingPlanes: [cutPlane] });
    var body = new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10); body.translate(0, 0.31, 0);
    var lens = new THREE.CylinderGeometry(0.047, 0.047, 0.09, 10); lens.translate(0, 0.52, 0);
    instances(body, bronze, posts, gardenGroup, true); instances(lens, gardenLens, posts, gardenGroup, false);
    function facing(geo, mat, list, fn) {
      if (!list.length) return null;
      var im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(function (it, n) { fn(it); o3.updateMatrix(); im.setMatrixAt(n, o3.matrix); });
      im.frustumCulled = false; gardenGroup.add(im); return im;
    }
    var onWall = function (it) { o3.rotation.set(0, Math.atan2(it.dir.x, it.dir.z), 0); o3.scale.setScalar(1); o3.position.copy(it.p).addScaledVector(it.dir, 0.05); };
    facing(new THREE.BoxGeometry(0.1, 0.3, 0.1), bronze, sconces, onWall);
    facing(new THREE.BoxGeometry(0.075, 0.31, 0.075), gardenLens, sconces, onWall);
    var wash = glowTex(function (c, W2, H2) { // two cones, up and down from the fixture
      var im = c.createImageData(W2, H2);
      for (var y = 0; y < H2; y++) for (var x = 0; x < W2; x++) {
        var v = (y + 0.5) / H2 - 0.4, up = Math.abs(v) / (v < 0 ? 0.4 : 0.6), half = 0.10 + 0.40 * Math.pow(up, 0.7), e = Math.abs((x + 0.5) / W2 - 0.5) / half;
        var k = Math.exp(-e * e * 2.2) * Math.pow(1 - up, 1.3) * Math.min(1, 0.55 + up * 2), edge = Math.min(1, Math.min(x, W2 - 1 - x) / (W2 * 0.12)), i4 = (y * W2 + x) * 4;
        im.data[i4] = im.data[i4 + 1] = im.data[i4 + 2] = 255 * Math.max(0, k * edge); im.data[i4 + 3] = 255;
      }
      c.putImageData(im, 0, 0);
    }, 64, 128);
    var pool2 = glowTex(function (c, W2) { var g = c.createRadialGradient(W2 / 2, W2 / 2, 0, W2 / 2, W2 / 2, W2 / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#999'); g.addColorStop(0.6, '#333'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, W2, W2); }, 64, 64);
    function glowMat2(map2, col) { return new THREE.MeshBasicMaterial({ color: col, map: map2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: [cutPlane] }); }
    var washM = facing(new THREE.PlaneGeometry(1, 1), glowMat2(wash, new THREE.Color(1.15, 0.64, 0.27)), sconces, function (it) {
      var H3 = Math.min(it.t - it.p.y, (it.p.y - it.g - 0.05) / 1.5) / 0.4; // the fixture sits 40% down the picture
      onWall(it); o3.position.copy(it.p).addScaledVector(it.dir, 0.012); o3.position.y = it.p.y - 0.1 * H3; o3.scale.set(it.w, H3, 1); });
    var poolG = new THREE.PlaneGeometry(1, 1); poolG.rotateX(-Math.PI / 2);
    var spill = sconces.map(function (it) { return { x: it.p.x + it.dir.x * 0.45, y: it.g, z: it.p.z + it.dir.z * 0.45, s: 1.5 }; }).concat(posts.map(function (p) { return { x: p.x, y: p.y, z: p.z, s: 2.2 }; }));
    var poolM = facing(poolG, glowMat2(pool2, new THREE.Color(0.55, 0.32, 0.14)), spill, function (it) { o3.rotation.set(0, 0, 0); o3.position.set(it.x, it.y + 0.02, it.z); o3.scale.set(it.s, 1, it.s); });
    [washM, poolM].forEach(function (m) { if (m) { m.renderOrder = 2; gardenGlow.push(m); } });
    gardenLamps = sconces.map(function (it) { return { p: it.p.clone().addScaledVector(it.dir, 0.7).setY(it.p.y + 0.5), out: true }; });
    gardenInfo = { ms: Math.round(performance.now() - t0), lawnCells: cells.length, palms: palms.length, shrubs: shrubs.length, posts: posts.length, far: far.length, sconces: sconces.length, at: { palms: palms, posts: posts, sconces: sconces } };
    if (perfEnabled && window.__walk) window.__walk.garden = gardenInfo;
    aoSkip = null; gardenShow(); syncDock(); dirtyShadow();
  }

  function setupInterior(root) {
    root.updateMatrixWorld(true);
    setTimeout(function () { buildCeilings(); buildRevitSpots(); buildSkirting(); buildTrim(); applyCeiling(); dirtyShadow(); queueGlassEnv(); }, 80);
  }

  /* ---------- proposed materials ----------
     Revit families carry flat shading colours (a yellow "teak", a cyan "stone", saturated
     fabric blues). Instead of copying them, each furniture colour is read as the material it
     most likely is (wood, fabric, foliage, stone, metal, porcelain...) and given a realistic
     finish: a natural colour in that family, a generated texture at a real-world scale laid in
     world space (the mesh has no UVs), and a fitting roughness. Material names from the export,
     when present, sharpen the guess. Walls and slabs keep their colours (finish schemes apply). */
  var PROPOSE = { furn: 1, door: 1, leaf: 1 }, procTex = {};
  function lookOf(b) { return b.look != null && MESH.looks ? MESH.looks[b.look] : null; }
  function nameKind(l) {
    var t = l ? ((l.cls || '') + ' ' + (l.schema || '') + ' ' + (l.name || '')).toLowerCase() : '';
    if (/tv|televis|display|screen|monitor/.test(t)) return 'screen'; // a Revit TV (116: "TV", "Display"): black glass, not grey plastic
    if (/metal|steel|chrome|alumin|acciaio|allumin|brass|iron/.test(t)) return 'metal';
    if (/wood|teak|oak|walnut|birch|pine|abete|pioppo|legno|hardwood|veneer/.test(t)) return 'wood';
    if (/carpet|rug|tappeto/.test(t)) return 'rug';
    if (/fabric|textile|tessuto|linen|lino|cotton|velvet|leather|cuscino|cushion/.test(t)) return 'fabric';
    if (/leaf|vegetation|plant|ficus|grass/.test(t)) return 'foliage';
    if (/stone|marble|granite|concrete|terrazzo/.test(t)) return 'stone';
    if (/porcelain|ceramic|toilet|basin/.test(t)) return 'porcelain';
    return '';
  }
  function isVisibleWood(look) {
    if (!look) return false;
    var name = look.name || '';
    if (/lacquer|painted|laque|laquer|cardboard|furring|لاكيه|دهان/i.test(name) ||
        /glass|glazing/i.test((look.cls || '') + ' ' + name)) return false;
    return nameKind(look) === 'wood' ||
      /rustic[ _-]*oak|wood[ _-]*grain|wooden[ _-]*alumin/i.test(name);
  }
  // Colour → most likely material, by hue/saturation/lightness.
  function colourKind(hsl) {
    var h = hsl.h * 360, s = hsl.s, l = hsl.l;
    if (l < 0.1) return 'black';
    if (l > 0.9) return 'fabric'; // a near-white with a faint tint (RAL 9010 #f7f9ef, diba spots) is white paint or linen, never leaves
    if (s > 0.2 && h >= 70 && h <= 160) return 'foliage';
    if (s > 0.22 && h >= 15 && h < 55 && l < 0.75) return 'wood';
    if (s > 0.25 && h >= 160 && h < 200 && l > 0.35) return 'stone'; // Revit's cyan "Stone"
    if (s > 0.3) return 'accent';
    if (l > 0.62) return 'fabric'; // white/light upholstery; sanitary ware is picked out by room (furnParts)
    if (l > 0.3) return s < 0.06 ? 'metal' : 'fabric';
    return 'charcoal';
  }
  function finish(kind, c, hsl) {
    var out = { kind: kind, color: c.clone(), rough: 0.85, metal: 0, tex: null, scale: 1 };
    switch (kind) {
      case 'wood':
        out.color.set(HONEY_OAK.color);
        out.rough = HONEY_OAK.rough; out.tex = 'wood'; out.scale = HONEY_OAK.scale; break;
      case 'foliage':
        out.color.setHSL(0.22 + (hsl.h - 0.22) * 0.4, Math.min(hsl.s, 0.45), Math.min(Math.max(hsl.l * 0.8, 0.18), 0.36)); out.rough = 0.6; break;
      case 'stone': out.color.set('#CFC6B8'); out.rough = 0.4; out.tex = 'stone'; out.scale = 0.5; break;
      case 'black': out.color.set('#161616'); out.rough = 0.35; out.metal = 0.25; break;
      case 'screen': out.color.set('#08090B'); out.rough = 0.06; out.metal = 0; break; // switched off: deep black glass with the room in it
      case 'metal': out.color.set('#B8BABC'); out.rough = 0.3; out.metal = 0.9; break;
      case 'porcelain': out.color.set('#F4F2EE'); out.rough = 0.3; break;
      case 'fabric': // linen / boucle in the same light family
        out.color.setHSL(hsl.h, Math.min(hsl.s, 0.12), Math.min(Math.max(hsl.l, 0.55), 0.79)); out.rough = 0.95; out.tex = 'fabric'; out.scale = 0.18; break;
      case 'charcoal': out.color.set(hsl.l < 0.2 ? '#2B2B2D' : '#4A4947'); out.rough = 0.95; out.tex = 'fabric'; out.scale = 0.18; break;
      case 'accent': // saturated upholstery reads better as a muted velvet of the same hue
        out.color.setHSL(hsl.h, Math.min(hsl.s * 0.55, 0.45), Math.min(Math.max(hsl.l, 0.22), 0.45)); out.rough = 0.85; out.tex = 'fabric'; out.scale = 0.18; break;
      case 'rug': out.color.set('#E2D9CB'); out.rough = 1; out.tex = 'rug'; out.scale = 1.2; break;
    }
    return out;
  }
  function proposal(b) {
    var c = new THREE.Color(b.color), hsl = {}; c.getHSL(hsl);
    var out = finish(nameKind(lookOf(b)) || colourKind(hsl), c, hsl);
    out.hsl = hsl; return out;
  }
  // Generated textures: light, near-neutral, so the proposed colour tints them.
  function grain(c, n, r) {
    c.fillStyle = '#F2F0EB'; c.fillRect(0, 0, n, n);
    var turn = 2 * Math.PI / n;
    for (var i = 0; i < 260; i++) {
      var y = r() * n, phase = r() * Math.PI * 2, a = 0.4 + r() * 2, light = r() < 0.3;
      c.strokeStyle = 'rgba(' + (light ? '255,255,255,' : '145,138,126,') + (0.02 + r() * 0.05) + ')';
      c.lineWidth = 0.4 + r() * 0.9;
      [-n, 0, n].forEach(function (offset) {
        c.beginPath();
        for (var x = 0; x <= n; x += 8) {
          c[x ? 'lineTo' : 'moveTo'](x, y + offset + a * Math.sin(x * turn + phase) + 0.7 * Math.sin(x * turn * 3 + phase));
        }
        c.stroke();
      });
    }
  }
  function brushedSteel(c, n, r) {
    c.fillStyle = '#f3f3f3'; c.fillRect(0, 0, n, n);
    for (var y = 0; y < n; y++) {
      c.fillStyle = r() < 0.6 ? 'rgba(71,72,73,' + (r() * 0.11) + ')' : 'rgba(255,255,255,.17)';
      c.fillRect(0, y, n, 1);
    }
  }
  function weave(c, n, r) {
    // Alternating warp and weft, with thicker yarn at irregular intervals.
    // Keep a whole number of crossings across the tile so it repeats cleanly.
    var pitch = n / 128, image = c.createImageData(n, n), pixels = image.data;
    var warp = [], weft = [], crown = [];
    for (var j = 0; j < 128; j++) { warp.push(r()); weft.push(r()); }
    for (var k = 0; k < pitch; k++) crown.push(Math.sin(Math.PI * (k + 0.5) / pitch));
    /* linen slub (2026-12-05, against the board renders): yarns are uneven over a few millimetres,
       so runs of 2-7 weft rows (and, fainter, warp columns) come out lighter or darker. These
       streaks are what make a linen read as cloth from a couple of metres, where single threads
       are far below a pixel. The runs wrap, so the tile still repeats cleanly. */
    function runs(amp) {
      var out = new Float32Array(128), i = 0;
      while (i < 128) { var len = 2 + Math.floor(r() * 6), off = (r() - 0.5) * 2 * amp; for (var q = 0; q < len && i < 128; q++, i++) out[i] = off * Math.sin(Math.PI * (q + 0.5) / len); }
      return out;
    }
    var rowRun = runs(6), colRun = runs(2);
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var u = Math.floor(x / pitch), v = Math.floor(y / pitch), vertical = (u + v) % 2 === 0;
      var thread = vertical ? crown[x % pitch] : crown[y % pitch];
      var yarn = vertical ? warp[u] : weft[v];
      var slub = Math.pow(yarn, 4) * 10 * (vertical ? crown[y % pitch] : crown[x % pitch]);
      var tone = Math.round(226 + 18 * thread + slub + rowRun[v] + colRun[u] + (r() - 0.5) * 4);
      var i = (y * n + x) * 4;
      pixels[i] = tone + 2; pixels[i + 1] = tone; pixels[i + 2] = tone - 3; pixels[i + 3] = 255;
    }
    c.putImageData(image, 0, 0);
  }
  function speckle(c, n, r) { // honed travertine / terrazzo
    c.fillStyle = '#eeeae3'; c.fillRect(0, 0, n, n);
    for (var i = 0; i < 2600; i++) {
      var g = 120 + r() * 100 | 0; c.fillStyle = 'rgba(' + g + ',' + (g - 8) + ',' + (g - 18) + ',' + (0.06 + r() * 0.14) + ')'; // was .15-.50: dotted
      c.beginPath(); c.arc(r() * n, r() * n, 0.8 + r() * 3, 0, Math.PI * 2); c.fill();
    }
    for (var k = 0; k < 18; k++) { c.fillStyle = 'rgba(170,160,145,.12)'; c.fillRect(0, r() * n, n, 2 + r() * 6); } // travertine banding
  }
  function wool(c, n, r) { // hand-tufted rug: soft field with a quiet lattice
    c.fillStyle = '#f1ece3'; c.fillRect(0, 0, n, n);
    for (var i = 0; i < 26000; i++) { c.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '255,255,255') + ',.05)'; c.fillRect(r() * n, r() * n, 2.5, 2.5); }
    c.strokeStyle = 'rgba(110,100,85,.18)'; c.lineWidth = 6;
    for (var d = -n; d < n * 2; d += n / 4) {
      c.beginPath(); c.moveTo(d, 0); c.lineTo(d + n, n); c.stroke();
      c.beginPath(); c.moveTo(d + n, 0); c.lineTo(d, n); c.stroke();
    }
  }
  function plaster(c, n, r) { // limewash over skimmed plaster: cloudy mottling, crossed brush marks, fine stipple (tiles seamlessly)
    c.fillStyle = '#f7f6f3'; c.fillRect(0, 0, n, n);
    function wrap(fn) { [-n, 0, n].forEach(function (ox) { [-n, 0, n].forEach(function (oy) { fn(ox, oy); }); }); }
    for (var i = 0; i < 46; i++) { (function (gx, gy, rad, dark, a) {
      wrap(function (ox, oy) { var g = c.createRadialGradient(gx + ox, gy + oy, 0, gx + ox, gy + oy, rad);
        g.addColorStop(0, dark ? 'rgba(122,104,86,' + a + ')' : 'rgba(255,255,255,' + (a * 1.4) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(gx + ox - rad, gy + oy - rad, rad * 2, rad * 2); });
    })(r() * n, r() * n, n * (0.08 + r() * 0.22), r() < 0.45, 0.004 + r() * 0.007); }
    for (i = 0; i < 240; i++) { (function (x, y, len, ang, w, dark) { // the brush: short arcs in every direction
      wrap(function (ox, oy) { c.strokeStyle = dark ? 'rgba(110,95,80,.009)' : 'rgba(255,255,255,.018)'; c.lineWidth = w; c.beginPath();
        c.arc(x + ox, y + oy, len, ang, ang + 0.9); c.stroke(); });
    })(r() * n, r() * n, n * (0.04 + r() * 0.1), r() * Math.PI * 2, 4 + r() * 10, r() < 0.5); }
    for (i = 0; i < 16000; i++) { c.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0,.018' : '255,255,255,.04') + ')'; c.fillRect(r() * n, r() * n, 1.4, 1.4); }
  }
  /* Outdoor surfaces (user, 2026-12-06: water, lawns, outdoor seating areas and interlock kept the
     flat Revit colour and read as white). Light, near-neutral like the others: the colour tints. */
  function lawn(c, n, r) { // cut lawn: soft patches, then thousands of short blades in every direction
    c.fillStyle = '#d9d9d9'; c.fillRect(0, 0, n, n);
    function wrap(fn) { [-n, 0, n].forEach(function (ox) { [-n, 0, n].forEach(function (oy) { fn(ox, oy); }); }); }
    for (var i = 0; i < 40; i++) { (function (gx, gy, rad, light, a) {
      wrap(function (ox, oy) { var g = c.createRadialGradient(gx + ox, gy + oy, 0, gx + ox, gy + oy, rad);
        g.addColorStop(0, light ? 'rgba(255,255,235,' + a + ')' : 'rgba(40,50,20,' + a + ')'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(gx + ox - rad, gy + oy - rad, rad * 2, rad * 2); });
    })(r() * n, r() * n, n * (0.1 + r() * 0.25), r() < 0.5, 0.025 + r() * 0.03); }
    c.lineCap = 'round';
    for (i = 0; i < 14000; i++) {
      var x = r() * n, y = r() * n, a = r() * Math.PI * 2, L = 2 + r() * 5, v = r();
      c.strokeStyle = v < 0.45 ? 'rgba(30,40,15,' + (0.12 + r() * 0.2) + ')' : v < 0.85 ? 'rgba(255,255,240,' + (0.1 + r() * 0.2) + ')' : 'rgba(120,110,70,.2)';
      c.lineWidth = 0.8 + r() * 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke();
    }
  }
  function interlock(c, n, r) { // 20 x 10 cm concrete pavers in running bond, sand joints (the tile is 1.2 m: 12 x 6 units)
    c.fillStyle = '#8f8a82'; c.fillRect(0, 0, n, n); // the joints
    var u = n / 12, gap = 1.6;
    function paver(x, y, w, h) {
      var k = 0.86 + r() * 0.2, base = Math.round(232 * k);
      [-n, 0].forEach(function (ox) { [-n, 0].forEach(function (oy) {
        c.fillStyle = 'rgb(' + base + ',' + Math.round(base * 0.985) + ',' + Math.round(base * 0.955) + ')';
        c.fillRect(x + ox + n + gap / 2, y + oy + n + gap / 2, w - gap, h - gap);
        for (var s = 0; s < 18; s++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.06)'; c.fillRect(x + ox + n + r() * w, y + oy + n + r() * h, 1.5, 1.5); }
      }); });
    }
    // running bond: rows of 20 x 10 cm, every other row shifted half a paver (6 across, 12 rows per tile)
    for (var row = 0; row < 12; row++) for (var col = -1; col < 6; col++) paver(col * 2 * u + (row % 2) * u, row * u, 2 * u, u);
    for (var i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.03)' : 'rgba(255,255,255,.04)'; c.fillRect(r() * n, r() * n, 1.3, 1.3); }
  }
  function ripple(c, n, r) { // still water: broad soft swells for the relief, a few brighter caustic bands
    c.fillStyle = '#c8c8c8'; c.fillRect(0, 0, n, n);
    function wrap(fn) { [-n, 0, n].forEach(function (ox) { [-n, 0, n].forEach(function (oy) { fn(ox, oy); }); }); }
    for (var i = 0; i < 70; i++) { (function (gx, gy, rad, light) {
      wrap(function (ox, oy) { var g = c.createRadialGradient(gx + ox, gy + oy, 0, gx + ox, gy + oy, rad);
        g.addColorStop(0, light ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.045)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(gx + ox - rad, gy + oy - rad, rad * 2, rad * 2); });
    })(r() * n, r() * n, n * (0.04 + r() * 0.1), r() < 0.5); }
  }
  function gypsum(c, n, r) { // smooth painted gypsum board
    c.fillStyle = '#fbfbfa'; c.fillRect(0, 0, n, n);
    for (var i = 0; i < 6000; i++) { c.fillStyle = 'rgba(0,0,0,.018)'; c.fillRect(r() * n, r() * n, 1.2, 1.2); }
  }
  function boucle(c, n, r) { // Soft broken yarn loops with varied orientation and length.
    c.fillStyle = '#f4efe7'; c.fillRect(0, 0, n, n);
    for (var i = 0; i < 5200; i++) {
      var x = r() * n, y = r() * n, rad = 1.1 + r() * 1.8, angle = r() * Math.PI * 2;
      var light = r() < 0.53, length = Math.PI * (0.67 + r() * 0.45);
      c.strokeStyle = light ? 'rgba(255,255,255,.45)' : 'rgba(112,97,79,.11)';
      c.lineWidth = 0.8 + r() * 0.6;
      var xs = x < 4 ? [x, x + n] : x > n - 4 ? [x, x - n] : [x];
      var ys = y < 4 ? [y, y + n] : y > n - 4 ? [y, y - n] : [y];
      xs.forEach(function (px) { ys.forEach(function (py) {
        c.beginPath(); c.ellipse(px, py, rad, rad * 0.68, angle, 0, length); c.stroke();
      }); });
    }
  }
  function travertine(c, n, r) { // warm travertine: soft horizontal veining and small pits
    c.fillStyle = '#ece4d6'; c.fillRect(0, 0, n, n);
    for (var k = 0; k < 40; k++) { c.fillStyle = 'rgba(190,170,140,' + (0.05 + r() * 0.08) + ')'; c.fillRect(0, r() * n, n, 1 + r() * 7); }
    for (var i = 0; i < 1400; i++) { c.fillStyle = 'rgba(150,128,100,' + (0.08 + r() * 0.14) + ')'; c.beginPath(); c.ellipse(r() * n, r() * n, 0.4 + r() * 1.4, 0.2 + r() * 0.5, 0, 0, Math.PI * 2); c.fill(); }
    for (i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.025)' : 'rgba(255,255,255,.05)'; c.fillRect(r() * n, r() * n, 1.3, 1.3); }
  }
  function woolPlain(c, n, r) { // cut-pile wool: an even field with soft tonal variation
    c.fillStyle = '#efe9df'; c.fillRect(0, 0, n, n);
    for (var k = 0; k < 30; k++) { var gx = r() * n, gy = r() * n, g = c.createRadialGradient(gx, gy, 0, gx, gy, 60 + r() * 120); g.addColorStop(0, 'rgba(' + (r() < 0.5 ? '0,0,0,.025' : '255,255,255,.04') + ')'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }
    for (var i = 0; i < 42000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.06)'; c.fillRect(r() * n, r() * n, 1.5, 1.5); }
  }
  function carved(c, n, r) { // hand-carved rug: fields of parallel grooves and concentric arcs
    c.fillStyle = '#efe9df'; c.fillRect(0, 0, n, n);
    c.strokeStyle = 'rgba(120,110,95,.22)'; c.lineWidth = 1.6;
    for (var y = 0; y < n / 2; y += 7) { c.beginPath(); c.moveTo(0, y); c.lineTo(n / 2, y); c.stroke(); }
    for (var x = n / 2; x < n; x += 7) { c.beginPath(); c.moveTo(x, n / 2); c.lineTo(x, n); c.stroke(); }
    [[n / 2, n / 2, n / 2], [0, n, n / 2], [n, 0, n / 2]].forEach(function (o) {
      for (var rr = 8; rr < o[2]; rr += 7) { c.beginPath(); c.arc(o[0], o[1], rr, 0, Math.PI * 2); c.stroke(); }
    });
    c.strokeStyle = 'rgba(120,110,95,.3)'; c.lineWidth = 3; c.strokeRect(0, 0, n, n);
    for (var i = 0; i < 30000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.06)'; c.fillRect(r() * n, r() * n, 1.5, 1.5); } // wool pile
  }

  function calacatta(c, n, r) { // warm white marble, soft grey veins with a few gold ones
    c.fillStyle = '#F5F2EC'; c.fillRect(0, 0, n, n);
    for (var k = 0; k < 14; k++) { var gx = r() * n, gy = r() * n, g = c.createRadialGradient(gx, gy, 0, gx, gy, 80 + r() * 160); g.addColorStop(0, r() < 0.5 ? 'rgba(225,219,208,.35)' : 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }
    var cv = document.createElement('canvas'); cv.width = cv.height = n; var v = cv.getContext('2d');
    veins(v, n, r, 7, '120,118,122', 1.4); veins(v, n, r, 4, '176,142,88', 1.1); veins(v, n, r, 10, '150,148,150', 0.6);
    [-n, 0, n].forEach(function (ox) { [-n, 0, n].forEach(function (oy) { c.drawImage(cv, ox, oy); }); }); // veins that cross an edge come back on the other side
  }
  function leather(c, n, r) { // cognac leather: tonal clouds and a fine pebble grain
    c.fillStyle = '#7A4C33'; c.fillRect(0, 0, n, n);
    for (var k = 0; k < 24; k++) { var gx = r() * n, gy = r() * n, rad = 40 + r() * 120;
      [-n, 0, n].forEach(function (ox) { [-n, 0, n].forEach(function (oy) { var g = c.createRadialGradient(gx + ox, gy + oy, 0, gx + ox, gy + oy, rad); g.addColorStop(0, r() < 0.5 ? 'rgba(50,28,16,.1)' : 'rgba(170,120,88,.08)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }); }); }
    for (var i = 0; i < 12000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(40,20,10,.035)' : 'rgba(255,220,190,.025)'; c.beginPath(); c.arc(r() * n, r() * n, 0.5 + r() * 0.7, 0, 6.283); c.fill(); }
  }
  function texMean(tx) { // the average brightness of a canvas texture, 0..1
    var c = tx.image, x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data, s = 0;
    for (var i = 0; i < d.length; i += 16) s += d[i] + d[i + 1] + d[i + 2];
    return s / (d.length / 16) / 765;
  }
  /* Photo materials (the user, 2026-12-12: "real materials first", after comparing with a render
     video). CC0 scans from ambientCG (textures/LICENSE.md) take the place of the drawn patterns once
     they load, in the same texture, so materials, shaders and draw calls do not change. Each photo is
     brought to the drawn pattern's average colour, so the approved tones and the scheme's tints stay
     as they were; k scales the photo's contrast around its average (the limewash stays quiet). The
     floor keeps its 120 x 120 slabs: each slab is its own quarter of the scan, with a joint. Until a
     photo arrives, or if it fails, the drawn pattern stays. Phones take 512 px, desktops 1024. */
  var PHOTO = {
    floorMarble: { f: 'marble-floor', k: 0.7, slabs: true }, marble: { f: 'marble-tops', k: 1 }, calacatta: { f: 'marble-tops', k: 1 },
    travertine: { f: 'travertine', k: 1 }, wood: { f: 'oak', k: 1 }, woodV: { f: 'oak', k: 1, rot: true },
    fabric: { f: 'linen', k: 1 }, leather: { f: 'leather', k: 1.2 }, plaster: { f: 'plaster', k: 0.3 }
  };
  var photoImgs = {}, photoLog = [];
  function loadPhoto(f) {
    if (!photoImgs[f]) photoImgs[f] = new Promise(function (ok) {
      var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { photoLog.push(f + ': failed'); ok(null); };
      im.src = new URL(f + '.jpg', photoDir).href;
    });
    return photoImgs[f];
  }
  function meanRGB(px) { var m = [0, 0, 0], n = 0; for (var i = 0; i < px.length; i += 16) { m[0] += px[i]; m[1] += px[i + 1]; m[2] += px[i + 2]; n++; } return m.map(function (v) { return v / n; }); }
  function photoUpgrade(tex, spec) {
    if (!PHOTOS_ON) return;
    loadPhoto(spec.f).then(function (im) {
      if (!im) return;
      var t0 = performance.now(), old = tex.image, target = meanRGB(old.getContext('2d').getImageData(0, 0, old.width, old.height).data);
      var N = PILOT_LOD1 ? 512 : 1024, c = document.createElement('canvas'); c.width = c.height = N;
      var x = c.getContext('2d'), h = N / 2, q = im.width / 2;
      if (spec.slabs) { for (var s = 0; s < 4; s++) x.drawImage(im, (s % 2) * q, (s >> 1) * q, q, q, (s % 2) * h, (s >> 1) * h, h, h); }
      else { if (spec.rot) { x.translate(N, 0); x.rotate(Math.PI / 2); } x.drawImage(im, 0, 0, N, N); x.setTransform(1, 0, 0, 1, 0, 0); }
      var d = x.getImageData(0, 0, N, N), p = d.data, m = meanRGB(p), k = spec.k, g = [0, 1, 2].map(function (i) { return target[i] / Math.max(1, m[i]); });
      for (var i = 0; i < p.length; i += 4) for (var ch = 0; ch < 3; ch++) p[i + ch] = (m[ch] + (p[i + ch] - m[ch]) * k) * g[ch];
      x.putImageData(d, 0, 0);
      if (spec.slabs) { x.strokeStyle = 'rgba(115,110,105,.34)'; x.lineWidth = 1.3 * N / 1024; for (s = 0; s < 4; s++) x.strokeRect((s % 2) * h, (s >> 1) * h, h, h); }
      tex.image = c; tex.needsUpdate = true; photoLog.push(spec.f + ' ' + N + ' ' + Math.round(performance.now() - t0) + 'ms');
    });
  }
  function procFor(kind) {
    if (!procTex[kind]) {
      var c = document.createElement('canvas'); c.width = c.height = 512;
      var cx = c.getContext('2d');
      if (kind === 'woodV') { cx.translate(512, 0); cx.rotate(Math.PI / 2); } // grain running up the door
      ({ wood: grain, woodV: grain, fabric: weave, stone: speckle, rug: woolPlain, marble: marble, boucle: boucle, travertine: travertine, plaster: plaster, gypsum: gypsum, calacatta: calacatta, leather: leather, brushedSteel: brushedSteel, grass: lawn, interlock: interlock, ripple: ripple })[kind](cx, 512, rng({ grass: 71, interlock: 73, ripple: 79, wood: 29, woodV: 29, fabric: 13, stone: 17, rug: 19, marble: 23, boucle: 31, travertine: 37, plaster: 41, gypsum: 43, calacatta: 53, leather: 59, brushedSteel: 67 }[kind]));
      var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      if (PHOTO[kind]) photoUpgrade(t, PHOTO[kind]);
      procTex[kind] = t;
    }
    return procTex[kind];
  }
  // World-space texture projection blended by the face's normal (works without UVs).
  function triplanar(mat, tex, sx, sy, variation, zones, verticalPaint) {
    mat.userData.triTex = tex;
    mat.onBeforeCompile = function (sh) {
      if (zones || verticalPaint) { var Z = zoneUniforms(); Object.keys(Z).forEach(function (k) { sh.uniforms[k] = Z[k]; }); }
      if (zones) sh.uniforms.zoneSrc = mat.userData.zoneSrcU || (mat.userData.zoneSrcU = { value: new THREE.Color(mat.userData.srcColor || '#ffffff') });
      sh.uniforms.triMap = mat.userData.triMapU || (mat.userData.triMapU = { value: tex }); mat.userData.triTex = tex; sh.uniforms.triScale = { value: new THREE.Vector2(1 / sx, 1 / sy) };
      if (variation) sh.uniforms.triRoughness = { value: variation };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriPos;')
        .replace('#include <project_vertex>', [
          '#include <project_vertex>',
          'vec4 triPosition = vec4(transformed, 1.0);',
          '#ifdef USE_INSTANCING',
          '  triPosition = instanceMatrix * triPosition;',
          '#endif',
          'vTriPos = (modelMatrix * triPosition).xyz;'
        ].join('\n'));
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', ['#include <common>', 'varying vec3 vTriPos;', 'uniform sampler2D triMap;', 'uniform vec2 triScale;',
        variation ? 'uniform float triRoughness;' : '',
        zones ? 'uniform sampler2D zoneMask; uniform sampler2D zoneTile; uniform vec4 zoneLv; uniform vec4 zoneB; uniform float zoneEnabled; uniform vec3 zoneSrc; float zoneW = 0.0; float zoneOut = 0.0;' : '', verticalPaint ? 'uniform vec3 zonePaint;' : ''].join('\n'))
        .replace('#include <map_fragment>', [
          'vec3 triN = abs(normalize(cross(dFdx(vTriPos), dFdy(vTriPos))));',
          'vec3 triW = pow(triN, vec3(4.0)); triW /= (triW.x + triW.y + triW.z);',
          'vec4 triT = texture2D(triMap, vTriPos.zy * triScale) * triW.x + texture2D(triMap, vTriPos.xz * triScale) * triW.y + texture2D(triMap, vTriPos.xy * triScale) * triW.z;',
          verticalPaint ? 'if (triN.y < 0.5) diffuseColor.rgb = zonePaint;' : '',
          'diffuseColor *= sRGBToLinear(triT);',
          zones ? [
            '{ vec3 zn = normalize(cross(dFdx(vTriPos), dFdy(vTriPos))); if (dot(zn, cameraPosition - vTriPos) < 0.0) zn = -zn;',
            '  vec2 zp = vTriPos.xz + zn.xz * 0.15;',
            '  float li = vTriPos.y < zoneLv.y - 0.3 ? 0.0 : vTriPos.y < zoneLv.z - 0.3 ? 1.0 : vTriPos.y < zoneLv.w - 0.3 ? 2.0 : 3.0;',
            '  float fy = li < 0.5 ? zoneLv.x : li < 1.5 ? zoneLv.y : li < 2.5 ? zoneLv.z : zoneLv.w;',
            '  vec4 zm = texture2D(zoneMask, vec2(((zp.x - zoneB.x) / zoneB.z + li) * 0.25, (zp.y - zoneB.y) / zoneB.z));',
            '  float hy = vTriPos.y - fy;',
            '  zoneW = (zoneEnabled > 0.5 && abs(zn.y) < 0.5) ? max(step(0.5, zm.r), step(0.5, zm.g)) : 0.0;',
            '  vec4 zt = texture2D(zoneTile, vTriPos.zy / 2.4) * triW.x + texture2D(zoneTile, vTriPos.xz / 2.4) * triW.y + texture2D(zoneTile, vTriPos.xy / 2.4) * triW.z;',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, sRGBToLinear(zt).rgb, zoneW);',
            // the outside face of a wall whose Revit type is not "Exterior" (villa 107, the owner 2026-12-22:
            // the facade colours he gave in Revit came out as the interior paint): no room or slab in front
            // of it, so it keeps its Revit colour; the paint is for the rooms
            '  vec2 zo = vTriPos.xz + zn.xz * 0.3;',
            '  vec4 zmo = texture2D(zoneMask, vec2(((zo.x - zoneB.x) / zoneB.z + li) * 0.25, (zo.y - zoneB.y) / zoneB.z));',
            '  if (li > 0.5 && zmo.b < 0.5) zmo.b = texture2D(zoneMask, vec2(((zo.x - zoneB.x) / zoneB.z + li - 1.0) * 0.25, (zo.y - zoneB.y) / zoneB.z)).b; // a double-height void: the room below',
            '  zoneOut = (zoneEnabled > 0.5 && abs(zn.y) < 0.5) ? 1.0 - step(0.5, zmo.b) : 0.0;',
            '  diffuseColor.rgb = mix(diffuseColor.rgb, zoneSrc * sRGBToLinear(triT).rgb, zoneOut * (1.0 - zoneW)); }'].join('\n') : ''].join('\n'));
      if (zones) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.20, zoneW);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - zoneOut; // no room bounce outside')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= mix(1.0, 1.35, zoneW);');
      if (variation) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + triRoughness * (1.0 - triT.g), 0.0, 1.0);');
      /* Relief and sheen (user, 2026-12-05: "more realism in the furniture and the materials", against
         the board renders): the texture's own light and dark are read as height, so the weave of a
         linen, the loops of a boucle, the grain of oak and the pores of travertine catch the light
         instead of reading as print on plastic. triBump is that height in metres for the texture's
         full range, so it fades by itself with distance. Fabrics also get a soft sheen at grazing
         angles, the bright edge a real cloth shows along a cushion's roll. */
      var bump = mat.userData.triBump || 0, sheen = mat.userData.triSheen || 0;
      if (bump || sheen) {
        sh.uniforms.triBump = { value: bump }; sh.uniforms.triSheen = { value: sheen };
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float triBump; uniform float triSheen;')
          .replace('#include <normal_fragment_maps>', ['#include <normal_fragment_maps>',
            'if (triBump > 0.0) {',
            '  float triH = dot(triT.rgb, vec3(0.3333));',
            '  vec2 dHd = vec2(dFdx(triH), dFdy(triH)) * triBump;',
            '  vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);',
            '  vec3 R1 = cross(sY, normal), R2 = cross(normal, sX);',
            '  float fDet = dot(sX, R1) * (gl_FrontFacing ? 1.0 : -1.0);',
            '  vec3 vGrad = sign(fDet) * (dHd.x * R1 + dHd.y * R2);',
            '  normal = normalize(abs(fDet) * normal - vGrad);',
            '}',
            'if (triSheen > 0.0) { float triRim = 1.0 - abs(dot(normal, normalize(vViewPosition))); diffuseColor.rgb *= 1.0 + triSheen * triRim * triRim * triRim; }'].join('\n'));
      }
    };
    mat.customProgramCacheKey = function () { return 'triplanar' + (variation ? 'r' : '') + (zones ? 'z' : '') + (verticalPaint ? 'vpaint' : '') + (mat.userData.triBump ? 'b' : '') + (mat.userData.triSheen ? 's' : ''); };
    mat.extensions = { derivatives: true };
    return mat;
  }
  var ROUGHNESS_VARIATION = { fabric: 0.24, boucle: 0.24, wood: 0.08, woodV: 0.08 }; // oiled oak: an even satin (was 0.20)
  // relief (metres over the texture's range) and grazing sheen per texture: see triplanar
  var RELIEF = { fabric: [0.0007, 0.18], boucle: [0.0035, 0.3], leather: [0.0008, 0.12], wood: [0.0003, 0], woodV: [0.0003, 0], travertine: [0.0012, 0], rug: [0.004, 0.25], grass: [0.004, 0], interlock: [0.0025, 0], ripple: [0.012, 0] }; // water: a faint texture (no spots on the surface), the swells carried by the relief
  function makeMaterial(p, smooth) {
    var mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: p.rough, metalness: p.metal, flatShading: !smooth,
      envMapIntensity: p.metal ? 1 : 0.7, side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true });
    furnMats.push({ mat: mat, p: p });
    var rl = p.tex && RELIEF[p.tex]; if (rl) { mat.userData.triBump = rl[0]; mat.userData.triSheen = rl[1]; }
    return p.tex ? triplanar(mat, procFor(p.tex), p.scale, p.scale, ROUGHNESS_VARIATION[p.tex]) : mat;
  }
  /* Interior palettes: with a finish scheme chosen, the furniture is dressed to match it rather
     than keeping a mix of Revit colours. Each proposed kind maps to a slot of the palette, the
     original lightness choosing between light/dark variants, so bedding stays lighter than a
     headboard and cushions stay darker than a sofa. 'revit' keeps the per-piece proposal. */
  var furnMats = [];
  var HONEY_OAK = { color: debugParams.get('oak') === 'dark' ? '#60452C' : '#8C5C30', rough: 0.42, scale: 0.5 };
  var PALETTES = {
    classic: { fabL: '#EFE8DC', fabM: '#CDBFA8', fabD: '#6B5A4A', accent: '#7A5C3A', metal: '#B8955A', rug: '#5F5245' },
    warm: { fabL: '#EDE6D9', fabM: '#C4B9A8', boucle: '#F3EEE6', fabD: '#6E5747', accent: '#A99B89', metal: '#B89C70', metalRough: 0.4, rug: '#8A7560', wood: true },
    calm: { fabL: '#E9E7E3', fabM: '#B9B6B0', fabD: '#55565A', accent: '#22324A', metal: '#B8BABC', rug: '#55524E' }
  };
  function paletteFor(p, pal) {
    var l = p.hsl && p.hsl.l != null ? p.hsl.l : 0.5;
    switch (p.kind) {
      case 'wood': return pal.wood ? null : { color: '#F3F2EF', rough: 0.2, plain: true }; // warm modern: the wood itself; otherwise white lacquer
      case 'chairFabric': return { color: pal.fabL };
      case 'fabric': return { color: l > 0.82 ? pal.fabL : pal.fabM };
      case 'boucle': return { color: l > 0.7 ? (pal.boucle || pal.fabL) : pal.fabM }; // ivory loops, not the linen's colour
      case 'sofa': return { color: pal.fabM };
      case 'charcoal': return { color: pal.fabD };
      case 'accent': return { color: pal.accent };
      case 'metal': return { color: pal.metal, rough: pal.metalRough || 0.3 };
      case 'rug': return { color: pal.rug };
    }
    return null;
  }
  var plainT = null;
  function plainTex() { if (!plainT) { var c = document.createElement('canvas'); c.width = c.height = 4; var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); plainT = new THREE.CanvasTexture(c); } return plainT; }
  function dressFurniture(scheme) {
    var pal = PALETTES[scheme];
    furnMats.forEach(function (f) {
      var v = pal ? paletteFor(f.p, pal) : null;
      f.mat.color.set(v ? v.color : f.p.color);
      f.mat.roughness = v && v.rough != null ? v.rough : f.p.rough;
      var ud = f.mat.userData, u = ud.triMapU || (ud.triTex ? (ud.triMapU = { value: ud.triTex }) : null); // may run before the shader compiles
      if (u) u.value = v && v.plain ? plainTex() : ud.triTex;
    });
  }
  /* A lift landing door (diba, 2026-12-19: "DH Lift Landing Door") comes in grey with no material name,
     and every unnamed door used to turn into oak: the lift read as a wooden door. A door part that is not
     wood and stands in the opening of a room named lift / elevator / مصعد / أسانسير is brushed steel,
     in its own Revit shade. */
  var liftBoxes = null, liftSteel = {};
  function liftRoomBoxes() {
    if (liftBoxes) return liftBoxes;
    liftBoxes = [];
    (D.levels || []).forEach(function (L) { (L.rooms || []).forEach(function (r) {
      if (!/\b(lift|elevator)\b|مصعد|اسانسير|أسانسير/i.test((r.name || '') + ' ' + (r.nameAr || '')) || !r.poly) return;
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      r.poly.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
      liftBoxes.push([x0 - 0.8, y0 - 0.8, x1 + 0.8, y1 + 0.8]);
    }); });
    return liftBoxes;
  }
  function liftDoorBucket(b, g) {
    if (b.grp !== 'door' || b.opacity < 1 || nameKind(lookOf(b)) === 'wood' || !liftRoomBoxes().length) return false;
    var c = new THREE.Color(b.color), hsl = {}; c.getHSL(hsl);
    if (hsl.s > 0.2) return false; // a coloured or brown leaf stays the door finish
    var p = g.attributes.position.array, k = MESH.step / 1000, ox = MESH.origin[0] / 1000, oz = MESH.origin[2] / 1000;
    for (var i = 0; i < p.length; i += 3) {
      var x = p[i] * k + ox, y = -(p[i + 2] * k + oz);
      if (!liftBoxes.some(function (q) { return x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]; })) return false;
    }
    return p.length > 0;
  }
  function liftSteelMat(b) {
    if (liftSteel[b.color]) return liftSteel[b.color];
    var c = new THREE.Color(b.color), hsl = {}; c.getHSL(hsl);
    // half metal: as a full metal it took the dim hall and read charcoal
    var m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.58, 0.03, Math.min(0.84, Math.max(0.7, hsl.l + 0.08))),
      metalness: 0.45, roughness: 0.38, envMapIntensity: 1.2, side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true });
    triplanar(m, procFor('brushedSteel'), 1.25, 0.32, 0.17); // the brushed grain of the kitchen steel
    m.userData.kind = 'liftSteel';
    return (liftSteel[b.color] = m);
  }
  /* Materials added from Revit (user, 2026-12-20): a material whose Appearance has an image (a marble,
     a wood, a tile) brings that image inside the model file (showcase_build.mjs, look.img). It is laid
     on every face at its real size from Revit (look.sx x look.sy metres, triplanar, so no UVs are
     needed), its gloss and metal from Revit too, and no finish scheme replaces it. */
  var modelBuf = null, revitImgTex = {}, revitImgMat = {};
  function revitImageLook(b) { var l = lookOf(b); return l && l.img && modelBuf && l.img.off + l.img.len <= modelBuf.byteLength ? l : null; }
  function revitImageTexture(look) {
    var k = look.img.off;
    if (revitImgTex[k]) return revitImgTex[k];
    var tex = new THREE.Texture(); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    var url = URL.createObjectURL(new Blob([new Uint8Array(modelBuf, look.img.off, look.img.len)], { type: look.img.type }));
    var img = new Image();
    img.onload = function () { tex.image = img; tex.needsUpdate = true; URL.revokeObjectURL(url); dirtyShadow(); };
    img.onerror = function () { URL.revokeObjectURL(url); };
    img.src = url;
    return (revitImgTex[k] = tex);
  }
  function revitImageMaterial(look, b, flat) {
    var k = look.img.off + '|' + (flat ? 'flat' : 'smooth');
    if (revitImgMat[k]) return revitImgMat[k];
    var gloss = look.gloss != null ? look.gloss : 0.2;
    var m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: Math.min(0.9, Math.max(0.12, 1 - gloss * 0.85)), metalness: look.metal ? 0.8 : 0,
      envMapIntensity: 0.8, flatShading: !!flat, side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true });
    triplanar(m, revitImageTexture(look), look.sx || 1, look.sy || look.sx || 1, 0);
    m.userData.kind = 'revitImage';
    return (revitImgMat[k] = m);
  }
  var archScreenMat = null;
  function lookMaterial(b, smooth) {
    var look = lookOf(b), wood = isVisibleWood(look);
    if (b.grp === 'door' || b.grp === 'leaf') {
      if (nameKind(look) !== 'metal') return doorWoodMat();
      if (wood) return woodMaterial(true); // Wood-grain cladding on a metal gate.
      if (b.grp === 'leaf' && b.opacity >= 1) return M().metal; // strips and trims on a leaf: the brass of the handles
    }
    if (wood && ((b.grp === 'furn' && !b.fixture && !b.sourceCategory) || b.grp === 'arch')) return woodMaterial(b.grp === 'arch');
    var od = outdoorMaterial(b, look); if (od) return od;
    // a TV modelled in the architecture (116's living room: "Display" in grey) is black glass too: under
    // the room light (2026-12-12) its grey read as a grey panel, where the dim sky had hidden it
    // (all its parts: the screen and the frame lie in one plane, and a lighter frame won the depth test)
    if (b.grp === 'arch' && look && /\btv\b|televis|display/i.test((look.cls || '') + ' ' + (look.name || ''))) return archScreenMat || (archScreenMat = new THREE.MeshStandardMaterial({ color: '#08090B', roughness: 0.25, metalness: 0, envMapIntensity: 0.35, flatShading: true, side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true }));
    if (!PROPOSE[b.grp]) return new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.85, flatShading: true, envMapIntensity: 0.75,
      side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true });
    return makeMaterial(proposal(b), smooth);
  }
  /* Outdoor surfaces by their Revit material name: water anywhere (a pool or a courtyard basin is
     often modelled as a floor or a ceiling), lawns and interlock on the site and on the outdoor
     pieces, and the rest of the site paving (marble paths, outdoor porcelain, decking) only in the
     paving group, so the indoor floors keep their finish scheme. Names seen: "Water", "GRASS Tall",
     "int 1" (interlock), "mb" / "MARBLE-01", "757 White Matt", "1 wood". */
  function outdoorKind(b, look) {
    var name = (look && look.name) || '';
    if (/water|pool|مياه|ماء|مسبح/i.test(name)) return 'water';
    if (b.grp !== 'pave' && b.grp !== 'arch') return null;
    if (/grass|lawn|turf|نجيل|عشب/i.test(name)) return 'grass';
    if (/^int\b|interlock|paver|انترلوك/i.test(name)) return 'interlock';
    if (b.grp !== 'pave') return null;
    if (/wood|deck|teak|خشب/i.test(name)) return 'deck';
    if (/marble|^mb|stone|porcel|ceramic|matt|tile|رخام|بورسلين/i.test(name + ' ' + ((look && look.cls) || ''))) return 'paving';
    return null;
  }
  function outdoorMaterial(b, look) {
    var k = outdoorKind(b, look);
    if (!k) return null;
    if (k === 'deck') { // the paving has no normals: a smooth-shaded oak drew the terrace black (the owner, 2026-12-18, villa 4067)
      var dm = makeMaterial({ kind: 'honeyOak', color: new THREE.Color(HONEY_OAK.color).multiply(new THREE.Color(0.72, 0.7, 0.78)), rough: 0.6, metal: 0, tex: 'wood', scale: HONEY_OAK.scale, hsl: { l: 0.6 } }, false);
      // in full sun the indoor honey oak read yellow and flat: weathered a little (its own colour, as the palettes put p.color back)
      dm.userData.outdoor = 'deck'; return dm;
    }
    var p = {
      water: { kind: 'water', color: new THREE.Color('#4FA3AE'), rough: 0.03, metal: 0, tex: 'ripple', scale: 0.7 },
      grass: { kind: 'grass', color: new THREE.Color('#58763A'), rough: 0.95, metal: 0, tex: 'grass', scale: 0.55 },
      interlock: { kind: 'interlock', color: new THREE.Color('#BDB09C'), rough: 0.88, metal: 0, tex: 'interlock', scale: 1.2 }, // the span in metres (1 / 1.2 drew 14 x 7 cm pavers)
      paving: { kind: 'paving', color: new THREE.Color('#E6DED1'), rough: 0.55, metal: 0, tex: 'stone', scale: 0.5 }
    }[k];
    var m = makeMaterial(p, false);
    if (k === 'water') { m.transparent = true; m.opacity = 0.9; m.envMapIntensity = 1.3; } // flat shading stays: the paving has no normals
    if (k === 'grass') m.envMapIntensity = 0.35; // a lawn does not mirror the sky
    m.userData.outdoor = k;
    return m;
  }
  function deskMaterial(b) {
    var p = proposal(b);
    return p.kind === 'wood' ? woodMaterial(false) : makeMaterial(p, true);
  }

  /* Furniture geometry: rugs (thin horizontal pieces lying on a floor) are split off and dressed
     as wool; the rest gets smooth shading with a 35-degree crease, so cushions, chairs and plants
     read as soft forms while box edges stay crisp. */
  var COS_CREASE = Math.cos(35 * Math.PI / 180), WET = { wet: 1 };
  var COS_CHINA = Math.cos(50 * Math.PI / 180); // sanitary ware is modelled with few sides: smooth across 45-degree facets
  var KITCHEN = { kitchen: 1 }, SERVICE = { service: 1 };
  var kitchenParts = [], kitchenSources = [], kitchenElements = {}, kitchenPlanAudit = [];
  function kitchenSourceRole(bucket, look) {
    var name = look ? (look.name || '') + ' ' + (look.cls || '') : '';
    if (bucket.fixture || bucket.sourceCategory === 'equipment' ||
        (MESH.furnitureCategories && bucket.sourceCategory !== 'casework') ||
        /fridge|refrigerator|freezer|microwave|oven|cooktop|dishwasher|appliance|sink|basin|hob|extractor|refrigeratore|ثلاجة|بوتاجاز|حوض/i.test(name)) return 'device';
    if (nameKind(look) === 'wood') return 'cabinet';
    return /porcelain|quartz|countertop|marble/i.test(name) ? 'counter' : 'device';
  }
  function furnParts(g, cabinets, classifyWet) {
    var p = g.attributes.position.array, idx = g.index.array, k = MESH.step / 1000, oy = MESH.origin[1] / 1000;
    var floors = D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); });
    function onFloor(y) { for (var i = 0; i < floors.length; i++) if (y >= floors[i] - 0.01 && y <= floors[i] + 0.055) return true; return false; } // rugs up to 5 cm thick
    var keep = [], rug = [], wet = [], kit = [], ven = [], ox = MESH.origin[0] / 1000, oz = MESH.origin[2] / 1000;
    for (var t = 0; t < idx.length; t += 3) {
      var a = idx[t], b = idx[t + 1], c = idx[t + 2];
      var cx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3 * k + ox, cy = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3 * k + oy, cz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3 * k + oz;
      if (roomAt(cx - CX, cy, cz + CY, KITCHEN)) { kit.push(a, b, c); continue; }
      if (onFloor(p[a * 3 + 1] * k + oy) && onFloor(p[b * 3 + 1] * k + oy) && onFloor(p[c * 3 + 1] * k + oy)) { rug.push(a, b, c); continue; }
      if (cabinets) {
        var ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var fl = levelAt(cy), hy = cy - (fl.elevation + (fl._slabTop || 0));
        // outside kitchens and wet rooms: the boards (shelves, desk and console tops, their front
        // edges) in honey oak, the carcass and doors staying white lacquer
        var svc = roomAt(cx - CX, cy, cz + CY, SERVICE);
        if (hy > 0.15 && !roomAt(cx - CX, cy, cz + CY, WET) && !(svc && !/dress|closet/i.test(svc.name || ''))) {
          var y0 = Math.min(p[a * 3 + 1], p[b * 3 + 1], p[c * 3 + 1]) * k, y1 = Math.max(p[a * 3 + 1], p[b * 3 + 1], p[c * 3 + 1]) * k, an = Math.abs(ny / nl);
          if (an > 0.95 || (an < 0.2 && y1 - y0 < 0.045)) { ven.push(a, b, c); continue; }
        }
      }
      (classifyWet && roomAt(cx - CX, cy, cz + CY, WET) ? wet : keep).push(a, b, c);
    }
    var rugGeo = null;
    if (rug.length >= 6) { rugGeo = new THREE.BufferGeometry(); rugGeo.setAttribute('position', g.attributes.position); rugGeo.setIndex(rug); }
    return { main: keep.length ? creased(p, keep) : null, rug: rugGeo, wet: wet.length ? creased(p, wet, COS_CHINA) : null, kitIndices: kit, kit: kit.length ? creased(p, kit) : null, ven: ven.length ? creased(p, ven) : null };
  }
  /* Curved walls (user, 2026-12-05: "the curved walls have a problem"): Revit's facets were drawn
     flat-shaded, so a round wall showed as a row of flat strips. Walls keep their index (the cut and
     finish passes rely on it); each vertex is split only where the faces meeting at it turn by more
     than 30 degrees, so a curve shades round and a real corner stays crisp. */
  /* Arches and round openings (the owner, 2026-12-18: "the arches show big facets"): Revit hands an arch's
     outline over as a coarse polygon (its planar wall faces are triangulated coarser than the curved soffit).
     Every chain of equal edges turning by the same small angle in a vertical plane is an arc: its edges are
     split onto the true circle, about 4 degrees a step, in every bucket that shares them (walls, facade,
     arches, door frames and their glass), at the same exact points in each so the pieces still meet. Round walls in
     plan (arcs in a level plane) and small tubes are left alone. ?arcs=0 shows Revit's polygons. */
  var ARC_REFINE = !/[?&]arcs=0(&|$)/.test(location.search), ARC_GRP = { wall: 1, ext: 1, arch: 1, door: 1 };
  function refineArcs(geos) {
    var keyId = new Map(), P = [];
    function idOf(x, y, z) { var k = x + ',' + y + ',' + z, id = keyId.get(k); if (id === undefined) { id = P.length / 3; keyId.set(k, id); P.push(x, y, z); } return id; }
    var gids = geos.map(function (g) {
      var p = g.attributes.position.array, n = p.length / 3, ids = new Int32Array(n);
      for (var i = 0; i < n; i++) ids[i] = idOf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      return ids;
    });
    var NV = P.length / 3, adj = new Array(NV);
    function link(a, b) { if (a === b) return; var l = adj[a] || (adj[a] = []); if (l.indexOf(b) < 0) l.push(b); }
    geos.forEach(function (g, gi) {
      var ix = g.index.array, ids = gids[gi];
      for (var t = 0; t < ix.length; t += 3) {
        var a = ids[ix[t]], b = ids[ix[t + 1]], c = ids[ix[t + 2]];
        link(a, b); link(b, a); link(b, c); link(c, b); link(c, a); link(a, c);
      }
    });
    var LMIN = 6, LMAX = 260, TMIN = 2.5 * Math.PI / 180, TMAX = 40 * Math.PI / 180;
    function turnAt(a, v, b) { // a -> v -> b: the turn, its plane normal and the two lengths
      var x1 = P[v * 3] - P[a * 3], y1 = P[v * 3 + 1] - P[a * 3 + 1], z1 = P[v * 3 + 2] - P[a * 3 + 2];
      var x2 = P[b * 3] - P[v * 3], y2 = P[b * 3 + 1] - P[v * 3 + 1], z2 = P[b * 3 + 2] - P[v * 3 + 2];
      var l1 = Math.hypot(x1, y1, z1), l2 = Math.hypot(x2, y2, z2);
      if (l1 < LMIN || l2 < LMIN || l1 > LMAX || l2 > LMAX || Math.abs(l1 - l2) > 0.12 * Math.max(l1, l2)) return null;
      var c = (x1 * x2 + y1 * y2 + z1 * z2) / (l1 * l2), t = Math.acos(Math.max(-1, Math.min(1, c)));
      if (t < TMIN || t > TMAX) return null;
      var nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2, nl = Math.hypot(nx, ny, nz);
      if (!nl || Math.abs(ny / nl) > 0.35) return null; // an arc in a level plane: a round wall in plan, left as it is
      return { t: t, n: [nx / nl, ny / nl, nz / nl], l: (l1 + l2) / 2 };
    }
    var used = new Set(), ek = function (a, b) { return a < b ? a * NV + b : b * NV + a; };
    var circles = [], arcOf = new Map();
    function step(prev, cur, ref, back) { // the best next point after prev -> cur that keeps the seed's turn and plane
      var best = null, bs = Infinity, l = adj[cur] || [];
      for (var i = 0; i < l.length; i++) {
        var nx = l[i]; if (nx === prev || used.has(ek(cur, nx))) continue;
        var q = turnAt(prev, cur, nx); if (!q) continue;
        var d = q.n[0] * ref.n[0] + q.n[1] * ref.n[1] + q.n[2] * ref.n[2]; if (back) d = -d;
        if (d < 0.97 || Math.abs(q.t - ref.t) > Math.max(2 * Math.PI / 180, 0.3 * ref.t) || Math.abs(q.l - ref.l) > 0.15 * ref.l) continue;
        var off = Math.abs((P[nx * 3] - ref.o[0]) * ref.n[0] + (P[nx * 3 + 1] - ref.o[1]) * ref.n[1] + (P[nx * 3 + 2] - ref.o[2]) * ref.n[2]);
        if (off > 2.5) continue;
        var s = Math.abs(q.t - ref.t) * 10 + Math.abs(q.l - ref.l) / ref.l; if (s < bs) { bs = s; best = nx; }
      }
      return best;
    }
    for (var v = 0; v < NV; v++) {
      var l = adj[v]; if (!l || l.length < 2) continue;
      for (var i = 0; i < l.length; i++) for (var j = i + 1; j < l.length; j++) {
        var a = l[i], b = l[j];
        if (used.has(ek(a, v)) || used.has(ek(v, b))) continue;
        var q = turnAt(a, v, b); if (!q) continue;
        var ref = { t: q.t, n: q.n, l: q.l, o: [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]] };
        var chain = [a, v, b], k, p2, c2, guard = 0;
        p2 = v; c2 = b; while (guard++ < 300 && (k = step(p2, c2, ref, false)) != null && k !== chain[0]) { chain.push(k); p2 = c2; c2 = k; }
        p2 = v; c2 = a; while (guard++ < 600 && (k = step(p2, c2, ref, true)) != null && k !== chain[chain.length - 1]) { chain.unshift(k); p2 = c2; c2 = k; }
        if (chain.length < 4 || (chain.length - 2) * ref.t < 25 * Math.PI / 180) continue;
        // the circle through the first, middle and last points
        var A = chain[0], B = chain[chain.length >> 1], C = chain[chain.length - 1];
        var ax = P[A * 3], ay = P[A * 3 + 1], az = P[A * 3 + 2];
        var ux = P[B * 3] - ax, uy = P[B * 3 + 1] - ay, uz = P[B * 3 + 2] - az, wx = P[C * 3] - ax, wy = P[C * 3 + 1] - ay, wz = P[C * 3 + 2] - az;
        var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, n2 = nx * nx + ny * ny + nz * nz;
        if (n2 < 1e-6) continue;
        var u2 = ux * ux + uy * uy + uz * uz, w2 = wx * wx + wy * wy + wz * wz;
        // centre = a + (|u|^2 (w x n) + |w|^2 (n x u)) / (2 |n|^2), n = u x w
        var cx = ax + (u2 * (wy * nz - wz * ny) + w2 * (ny * uz - nz * uy)) / (2 * n2);
        var cy = ay + (u2 * (wz * nx - wx * nz) + w2 * (nz * ux - nx * uz)) / (2 * n2);
        var cz = az + (u2 * (wx * ny - wy * nx) + w2 * (nx * uy - ny * ux)) / (2 * n2);
        var r = Math.hypot(ax - cx, ay - cy, az - cz), ok = r > 20 && r < 3000;
        for (k = 0; ok && k < chain.length; k++) { var e = chain[k]; if (Math.abs(Math.hypot(P[e * 3] - cx, P[e * 3 + 1] - cy, P[e * 3 + 2] - cz) - r) > Math.max(2, 0.02 * r)) ok = false; }
        if (!ok) continue;
        var nn = Math.sqrt(n2), ci = circles.length; circles.push({ c: [cx, cy, cz], r: r, pts: chain.length, n: [nx / nn, ny / nn, nz / nn] });
        for (k = 0; k + 1 < chain.length; k++) { used.add(ek(chain[k], chain[k + 1])); arcOf.set(ek(chain[k], chain[k + 1]), ci); }
      }
    }
    var splitCache = new Map(), MAXSTEP = 4 * Math.PI / 180;
    function split(a, b) { // the points strictly between a and b on their circle, from a to b ([] when the edge is no arc or short)
      var key = ek(a, b), ci = arcOf.get(key); if (ci === undefined) return null;
      var lo = Math.min(a, b), hi = Math.max(a, b), pts = splitCache.get(key);
      if (!pts) {
        var C = circles[ci].c, x0 = P[lo * 3] - C[0], y0 = P[lo * 3 + 1] - C[1], z0 = P[lo * 3 + 2] - C[2], x1 = P[hi * 3] - C[0], y1 = P[hi * 3 + 1] - C[1], z1 = P[hi * 3 + 2] - C[2];
        var r0 = Math.hypot(x0, y0, z0), r1 = Math.hypot(x1, y1, z1), th = Math.acos(Math.max(-1, Math.min(1, (x0 * x1 + y0 * y1 + z0 * z1) / (r0 * r1))));
        var n = Math.min(10, Math.ceil(th / MAXSTEP)); pts = [];
        for (var s = 1; s < n; s++) {
          var f = s / n, sa = Math.sin((1 - f) * th) / Math.sin(th), sb = Math.sin(f * th) / Math.sin(th), rr = r0 + (r1 - r0) * f;
          var dx = sa * x0 / r0 + sb * x1 / r1, dy = sa * y0 / r0 + sb * y1 / r1, dz = sa * z0 / r0 + sb * z1 / r1;
          pts.push(idOf(C[0] + dx * rr, C[1] + dy * rr, C[2] + dz * rr)); // exact, off the 5 mm grid: rounded, a point on an angled wall left its plane and the wall's fan of thin triangles shaded in streaks
        }
        pts = pts.filter(function (id, i2) { return id !== lo && id !== hi && pts.indexOf(id) === i2; });
        splitCache.set(key, pts);
      }
      return a === lo ? pts : pts.slice().reverse();
    }
    /* A flat face in the arch's own plane (the wall around it, a frame's front) takes the new points exactly in
       its plane: its long thin fan triangles magnified the grid's half-unit tilt into streaks of light on the wall
       (116, 2026-12-18). The curved soffit keeps the points on the circle; the two differ by under 5 mm. */
    function flatOnFace(run, a, b, c, cn) {
      var ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      var ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, wx = P[c * 3] - ax, wy = P[c * 3 + 1] - ay, wz = P[c * 3 + 2] - az;
      var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz);
      if (!nl) return run; nx /= nl; ny /= nl; nz /= nl;
      if (Math.abs(nx * cn[0] + ny * cn[1] + nz * cn[2]) < 0.98) return run; // a soffit strip: the points stay on the curve
      return run.map(function (id) {
        if (id === a || id === b) return id;
        var d = (P[id * 3] - ax) * nx + (P[id * 3 + 1] - ay) * ny + (P[id * 3 + 2] - az) * nz;
        return idOf(P[id * 3] - d * nx, P[id * 3 + 1] - d * ny, P[id * 3 + 2] - d * nz);
      });
    }
    var nSplit = 0;
    var out = geos.map(function (g, gi) {
      var ix = g.index.array, ids = gids[gi], tris = [], hit = false;
      for (var t = 0; t < ix.length; t += 3) {
        var v3 = [ids[ix[t]], ids[ix[t + 1]], ids[ix[t + 2]]];
        if (v3[0] === v3[1] || v3[1] === v3[2] || v3[2] === v3[0]) continue;
        var sp = [0, 1, 2].map(function (e) { var s = split(v3[e], v3[(e + 1) % 3]); return s && s.length ? s : null; });
        var nArc = (sp[0] ? 1 : 0) + (sp[1] ? 1 : 0) + (sp[2] ? 1 : 0);
        if (!nArc) { tris.push(v3[0], v3[1], v3[2]); continue; }
        hit = true; nSplit++;
        if (nArc === 1) { // fan from the corner across the arc edge
          var e0 = sp[0] ? 0 : sp[1] ? 1 : 2, pa = v3[e0], pb = v3[(e0 + 1) % 3], pc = v3[(e0 + 2) % 3], run = [pa].concat(sp[e0], [pb]);
          run = flatOnFace(run, pa, pb, pc, circles[arcOf.get(ek(pa, pb))].n);
          for (var q2 = 0; q2 + 1 < run.length; q2++) tris.push(run[q2], run[q2 + 1], pc);
          continue;
        }
        var ring = []; [0, 1, 2].forEach(function (e) { ring.push(v3[e]); if (sp[e]) ring.push.apply(ring, sp[e]); });
        var mx = 0, my = 0, mz = 0; ring.forEach(function (id) { mx += P[id * 3]; my += P[id * 3 + 1]; mz += P[id * 3 + 2]; });
        var cid = idOf(mx / ring.length, my / ring.length, mz / ring.length);
        for (var q3 = 0; q3 < ring.length; q3++) tris.push(ring[q3], ring[(q3 + 1) % ring.length], cid);
      }
      if (!hit) return g;
      var loc = new Map(), pos = [], idx = new Uint32Array(tris.length);
      for (var t2 = 0; t2 < tris.length; t2++) { var id = tris[t2], li = loc.get(id); if (li === undefined) { li = pos.length / 3; loc.set(id, li); pos.push(P[id * 3], P[id * 3 + 1], P[id * 3 + 2]); } idx[t2] = li; }
      var ng = new THREE.BufferGeometry(); ng.userData.arcs = true;
      ng.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3)); // the model's grid units, the new points exact
      ng.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? idx : new Uint16Array(idx), 1));
      return ng;
    });
    if (window.__walk) window.__walk.arcs = { circles: circles.length, points: circles.reduce(function (s, c) { return s + c.pts; }, 0), split: nSplit, list: circles.map(function (c) { return { c: c.c.map(Math.round), r: Math.round(c.r), n: c.pts }; }) };
    return out;
  }
  var SMOOTH_WALLS = { wall: 1, ext: 1, arch: 1 }, COS_WALL = Math.cos(30 * Math.PI / 180), COS_ARC = Math.cos(15 * Math.PI / 180);
  function smoothIndexed(g, cosLim) {
    var p = g.attributes.position.array, idx = g.index.array, F = idx.length / 3, nv = p.length / 3;
    var fn = new Float32Array(F * 3), fa = new Float32Array(F);
    for (var f = 0; f < F; f++) {
      var a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3;
      var ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      fa[f] = l; if (l) { fn[f * 3] = nx / l; fn[f * 3 + 1] = ny / l; fn[f * 3 + 2] = nz / l; }
    }
    /* Corners are grouped by position, not by vertex index: Revit hands each strip of a curved face
       (an arch's soffit, a round wall) over with its own vertices, so by index the strips never
       shared a normal and a curve shaded as flat facets (user, 2026-12-05: "the facade still has
       problems with the curves"). Positions are quantised, so equal is exact. */
    var canon = new Uint32Array(nv), rep = [], seen = new Map(), i;
    for (i = 0; i < nv; i++) { var key = p[i * 3] + ',' + p[i * 3 + 1] + ',' + p[i * 3 + 2], cid = seen.get(key); if (cid === undefined) { cid = rep.length; seen.set(key, cid); rep.push(i); } canon[i] = cid; }
    var nc = rep.length, start = new Uint32Array(nc + 1), list = new Uint32Array(idx.length);
    for (i = 0; i < idx.length; i++) start[canon[idx[i]] + 1]++;
    for (i = 0; i < nc; i++) start[i + 1] += start[i];
    var fill = start.slice(0, nc);
    for (i = 0; i < idx.length; i++) list[fill[canon[idx[i]]]++] = i; // corner slots
    var newIdx = new Uint32Array(idx.length), P = [], N = [], gx = [], gy = [], gz = [], gid = [];
    for (var cv = 0; cv < nc; cv++) {
      var v = rep[cv];
      gx.length = gy.length = gz.length = gid.length = 0;
      for (var j = start[cv]; j < start[cv + 1]; j++) {
        var cs = list[j], ff = (cs / 3) | 0, fx = fn[ff * 3], fy = fn[ff * 3 + 1], fz = fn[ff * 3 + 2], w = fa[ff], k = 0;
        for (; k < gx.length; k++) {
          var gl = Math.hypot(gx[k], gy[k], gz[k]) || 1;
          if ((fx * gx[k] + fy * gy[k] + fz * gz[k]) / gl >= cosLim) break;
        }
        if (k === gx.length) { gx.push(0); gy.push(0); gz.push(0); gid.push(P.length / 3); P.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); N.push(fx, fy, fz); }
        gx[k] += fx * w; gy[k] += fy * w; gz[k] += fz * w; newIdx[cs] = gid[k];
      }
      for (k = 0; k < gx.length; k++) { var L = Math.hypot(gx[k], gy[k], gz[k]); if (L) { var o = gid[k] * 3; N[o] = gx[k] / L; N[o + 1] = gy[k] / L; N[o + 2] = gz[k] / L; } }
    }
    var out = new THREE.BufferGeometry(), Pa = new p.constructor(P.length);
    Pa.set(P);
    out.setAttribute('position', new THREE.BufferAttribute(Pa, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
    out.setIndex(new THREE.BufferAttribute(P.length / 3 > 65535 ? newIdx : new Uint16Array(newIdx), 1));
    g.dispose();
    return out;
  }
  function creased(p, idx, cosLim) {
    cosLim = cosLim || COS_CREASE;
    var F = idx.length / 3, nv = p.length / 3, fn = new Float32Array(F * 3);
    for (var f = 0; f < F; f++) {
      var a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3;
      var ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      fn[f * 3] = uy * vz - uz * vy; fn[f * 3 + 1] = uz * vx - ux * vz; fn[f * 3 + 2] = ux * vy - uy * vx; // area-weighted
    }
    var Wd = idx;
    if (cosLim !== COS_CREASE) { // weld corners within ~3 mm (families exported with split facets)
      var rep2 = {}, wv = new Uint32Array(nv); Wd = new Uint32Array(idx.length);
      for (var q = 0; q < nv; q++) { var key = Math.round(p[q * 3] / 3) + ',' + Math.round(p[q * 3 + 1] / 3) + ',' + Math.round(p[q * 3 + 2] / 3); wv[q] = rep2[key] != null ? rep2[key] : (rep2[key] = q); }
      for (q = 0; q < idx.length; q++) Wd[q] = wv[idx[q]];
    }
    var start = new Uint32Array(nv + 1), list = new Uint32Array(idx.length);
    for (var i = 0; i < idx.length; i++) start[Wd[i] + 1]++;
    for (i = 0; i < nv; i++) start[i + 1] += start[i];
    var fill = start.slice(0, nv);
    for (i = 0; i < idx.length; i++) list[fill[Wd[i]]++] = (i / 3) | 0;
    var pos = new Int16Array(idx.length * 3), nrm = new Float32Array(idx.length * 3);
    for (f = 0; f < F; f++) {
      var fx = fn[f * 3], fy = fn[f * 3 + 1], fz = fn[f * 3 + 2], fl = Math.hypot(fx, fy, fz) || 1;
      for (var corner = 0; corner < 3; corner++) {
        var v = idx[f * 3 + corner], vw = Wd[f * 3 + corner], sx = 0, sy = 0, sz = 0;
        for (var j = start[vw]; j < start[vw + 1]; j++) {
          var g2 = list[j], gx = fn[g2 * 3], gy = fn[g2 * 3 + 1], gz = fn[g2 * 3 + 2];
          if ((fx * gx + fy * gy + fz * gz) / (fl * (Math.hypot(gx, gy, gz) || 1)) >= cosLim) { sx += gx; sy += gy; sz += gz; }
        }
        var sl = Math.hypot(sx, sy, sz) || 1, o = (f * 3 + corner) * 3;
        pos[o] = p[v * 3]; pos[o + 1] = p[v * 3 + 1]; pos[o + 2] = p[v * 3 + 2];
        nrm[o] = sx / sl; nrm[o + 1] = sy / sl; nrm[o + 2] = sz / sl;
      }
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    return out;
  }

  /* ---------- realistic furniture in the Revit layout ----------
     Revit's sofas, beds, tables and chairs are simple blocks. Each listed piece (D.furniture:
     insertion point and X axis) is read from its own exported geometry as a height map in its
     local frame; from that the viewer finds the seat, back and arms of a sofa module, the
     headboard, mattress and nightstands of a bed, the top of a table and the chairs around a
     dining table, then builds a detailed piece of the same size, position and orientation
     (cushions, base, legs, bedding, tufted headboard, marble tops). The Revit block is hidden;
     "Realistic furniture" in the finishes panel switches back to it. */
  var elemGroups = {}, elemTris = {}, realGroup = new THREE.Group(), realBuilt = false, replacedChairIds = new Set();
  var revitChairSources = [], revitDeskSources = [];
  scene.add(realGroup);
  function elemGroup(id, grp) {
    if (!elemGroups[id]) { elemGroups[id] = new THREE.Group(); elemGroups[id].userData.elemId = id; grp.add(elemGroups[id]); }
    return elemGroups[id];
  }
  function collectTris(id, g, root) {
    var p = g.attributes.position.array, idx = g.index.array, k = MESH.step / 1000, rp = root.position;
    var out = elemTris[id] || (elemTris[id] = []);
    for (var t = 0; t < idx.length; t++) {
      var v = idx[t] * 3; out.push(p[v] * k + rp.x, p[v + 1] * k + rp.y, p[v + 2] * k + rp.z);
    }
  }
  var CELL = 0.04;
  // Height map of a piece in its frame: u along its X axis, v = X x up, h above its lowest point.
  function heightMap(tris, O, A, C) {
    var n = tris.length / 9, us = [], vs = [], hs = [], minY = Infinity, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (var i = 0; i < tris.length; i += 3) {
      var dx = tris[i] - O.x, dz = tris[i + 2] - O.z, u = dx * A.x + dz * A.z, v = dx * C.x + dz * C.z;
      us.push(u); vs.push(v); hs.push(tris[i + 1]); minY = Math.min(minY, tris[i + 1]);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    var nu = Math.max(1, Math.ceil((u1 - u0) / CELL)), nv = Math.max(1, Math.ceil((v1 - v0) / CELL)), H = new Float32Array(nu * nv).fill(-1);
    for (var t = 0; t < n; t++) {
      var a = t * 3, b = a + 1, c = a + 2;
      var minU = Math.min(us[a], us[b], us[c]), maxU = Math.max(us[a], us[b], us[c]), minV = Math.min(vs[a], vs[b], vs[c]), maxV = Math.max(vs[a], vs[b], vs[c]);
      var i0 = Math.max(0, Math.floor((minU - u0) / CELL)), i1 = Math.min(nu - 1, Math.floor((maxU - u0) / CELL));
      var j0 = Math.max(0, Math.floor((minV - v0) / CELL)), j1 = Math.min(nv - 1, Math.floor((maxV - v0) / CELL));
      var den = (vs[b] - vs[c]) * (us[a] - us[c]) + (us[c] - us[b]) * (vs[a] - vs[c]);
      for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) {
        var pu = u0 + (i + 0.5) * CELL, pv = v0 + (j + 0.5) * CELL, w0, w1, w2;
        if (Math.abs(den) < 1e-12) { // a vertical face: it only lifts the cells along its edge
          if (pu < minU - CELL || pu > maxU + CELL || pv < minV - CELL || pv > maxV + CELL) continue;
          w0 = w1 = w2 = 1 / 3;
          var hv = Math.max(hs[a], hs[b], hs[c]) - minY;
          if (Math.min(Math.abs(pu - minU), Math.abs(pu - maxU)) > CELL && Math.min(Math.abs(pv - minV), Math.abs(pv - maxV)) > CELL) continue;
          if (hv > H[i * nv + j]) H[i * nv + j] = hv;
          continue;
        }
        w0 = ((vs[b] - vs[c]) * (pu - us[c]) + (us[c] - us[b]) * (pv - vs[c])) / den;
        w1 = ((vs[c] - vs[a]) * (pu - us[c]) + (us[a] - us[c]) * (pv - vs[c])) / den;
        w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
        var h = w0 * hs[a] + w1 * hs[b] + w2 * hs[c] - minY;
        if (h > H[i * nv + j]) H[i * nv + j] = h;
      }
    }
    return { H: H, nu: nu, nv: nv, u0: u0, v0: v0, u1: u1, v1: v1, base: minY, O: O, A: A, C: C };
  }
  function hAt(m, i, j) { return i < 0 || j < 0 || i >= m.nu || j >= m.nv ? -1 : m.H[i * m.nv + j]; }
  function cellsWhere(m, fn) { var out = []; for (var i = 0; i < m.nu; i++) for (var j = 0; j < m.nv; j++) { var h = m.H[i * m.nv + j]; if (h > 0.02 && fn(h, i, j)) out.push([i, j, h]); } return out; }
  function median(a) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; }
  // Sides of the piece's rectangle: 0 = u-min, 1 = u-max, 2 = v-min, 3 = v-max.
  function stripStats(m, side, depth, thr) {
    var cnt = 0, high = 0, maxh = 0, k = Math.max(1, Math.round(depth / CELL));
    for (var i = 0; i < m.nu; i++) for (var j = 0; j < m.nv; j++) {
      var inS = side === 0 ? i < k : side === 1 ? i >= m.nu - k : side === 2 ? j < k : j >= m.nv - k;
      var h = m.H[i * m.nv + j]; if (!inS || h <= 0.02) continue;
      cnt++; if (h > thr) high++; if (h > maxh) maxh = h;
    }
    return { frac: cnt ? high / cnt : 0, maxh: maxh, cnt: cnt };
  }
  // Rounded box: a segmented box whose corners are pushed onto spheres of radius r.
  var rbCache = {};
  // Static pieces that never move or change one by one (door frames, hinges) drawn as one mesh per
  // material, shadow flags and cell of the plan (so a far cell is still culled): same look, far fewer
  // draw calls. Material swaps by identity (applyDoorWood) keep working on the merged mesh.
  var plainHook = THREE.Object3D.prototype.onBeforeRender;
  function mergeable(m) {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.visible || m.children.length || Array.isArray(m.material) || m.material.transparent) return false;
    if (m.onBeforeRender !== plainHook || !m.frustumCulled || m.renderOrder || Object.keys(m.userData).some(function (k) { return k !== 'merged'; })) return false; // face groups only matter with a material array
    var a = m.geometry.attributes, names = Object.keys(a);
    return !!(a.position && a.normal) && !m.geometry.morphAttributes.position && names.every(function (n) { return (n === 'position' || n === 'normal' || n === 'uv') && !a[n].normalized; }); // r128 reads packed values raw
  }
  function mergeStatic(group, cell) {
    var buckets = {}, c = new THREE.Vector3();
    group.children.slice().forEach(function (m) {
      if (!mergeable(m)) return;
      var a = m.geometry.attributes;
      if (m.matrixAutoUpdate) m.updateMatrix(); c.setFromMatrixPosition(m.matrix);
      var key = m.material.uuid + '|' + (cell ? Math.floor(c.x / cell) + ',' + Math.floor(c.y / 3) + ',' + Math.floor(c.z / cell) : '') + '|' + (m.castShadow ? 1 : 0) + (m.receiveShadow ? 1 : 0);
      (buckets[key] = buckets[key] || []).push(m);
    });
    var v = new THREE.Vector3(), nm = new THREE.Matrix3();
    Object.keys(buckets).forEach(function (k) {
      var list = buckets[k]; if (list.length < 2) return;
      var nv = 0, ni = 0, uv = list.some(function (m) { return !!m.geometry.attributes.uv; }); // a part without uv reads (0,0) in WebGL anyway
      list.forEach(function (m) { var g = m.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
      var P3 = new Float32Array(nv * 3), N3 = new Float32Array(nv * 3), U2 = uv ? new Float32Array(nv * 2) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), ov = 0, oi = 0;
      list.forEach(function (m) {
        var g = m.geometry, p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv; nm.getNormalMatrix(m.matrix);
        for (var i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m.matrix); P3[(ov + i) * 3] = v.x; P3[(ov + i) * 3 + 1] = v.y; P3[(ov + i) * 3 + 2] = v.z;
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N3[(ov + i) * 3] = v.x; N3[(ov + i) * 3 + 1] = v.y; N3[(ov + i) * 3 + 2] = v.z;
          if (uv && t) { U2[(ov + i) * 2] = t.getX(i); U2[(ov + i) * 2 + 1] = t.getY(i); }
        }
        if (g.index) for (var j = 0; j < g.index.count; j++) I[oi++] = g.index.getX(j) + ov; else for (var j2 = 0; j2 < p.count; j2++) I[oi++] = j2 + ov;
        ov += p.count; group.remove(m);
      });
      var G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.BufferAttribute(P3, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
      if (uv) G.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
      G.setIndex(new THREE.BufferAttribute(I, 1)); G.computeBoundingSphere(); G.computeBoundingBox();
      var M = new THREE.Mesh(G, list[0].material); M.castShadow = list[0].castShadow; M.receiveShadow = list[0].receiveShadow; M.userData.merged = list.reduce(function (n, m) { return n + (m.userData.merged || 1); }, 0);
      group.add(M);
    });
  }
  function rboxGeo(w, h, d, r, segs) {
    r = Math.max(0.002, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)); segs = segs || 5;
    var key = [w, h, d, r].map(function (x) { return x.toFixed(3); }).join(',') + (segs !== 5 ? '/' + segs : '');
    if (rbCache[key]) return rbCache[key];
    // a rounding of 2.5 mm or less (strips, reveals, thin plates) does not show: a plain box, 12 triangles instead of 300
    if (r <= 0.0025) return (rbCache[key] = new THREE.BoxGeometry(w, h, d));
    var g = new THREE.BoxGeometry(w, h, d, segs, segs, segs), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
    var lo = new THREE.Vector3(-w / 2 + r, -h / 2 + r, -d / 2 + r), hi = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); c.copy(v).clamp(lo, hi); v.sub(c);
      if (v.lengthSq() > 1e-12) v.setLength(r); v.add(c); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return (rbCache[key] = g);
  }
  var realMats = {};
  function rmat(kind, l, hex, rough, tex, scale, metal) {
    var key = [kind, l, hex, rough, tex, scale || 1, metal || 0].join('|');
    if (!realMats[key]) realMats[key] = makeMaterial({ kind: kind, color: new THREE.Color(hex), rough: rough, metal: metal || 0, tex: tex || null, scale: scale || 1, hsl: { l: l } }, true);
    return realMats[key];
  }
  function woodMaterial(vertical) {
    return rmat('honeyOak', 0.6, HONEY_OAK.color, HONEY_OAK.rough, vertical ? 'woodV' : 'wood', HONEY_OAK.scale);
  }
  function M() { // the scheme-aware materials of the real pieces
    return {
      body: rmat('fabric', 0.7, '#CDBFA8', 0.95, 'fabric', 0.16), cushion: rmat('fabric', 0.9, '#EFE8DC', 0.95, 'fabric', 0.16),
      accent: rmat('accent', 0.4, '#7A5C3A', 0.85, 'fabric', 0.16), plinth: rmat('charcoal', 0.15, '#2B2B2D', 0.6),
      wood: woodMaterial(true),
      metal: rmat('metal', 0.5, '#B89C70', 0.4, null, 1, 1), linen: rmat('linen', 0.95, '#F3F0EA', 0.95, 'fabric', 0.12),
      top: rmat('top', 0.9, '#F1EEE8', 0.15, 'marble', 0.9), shade: rmat('linen', 0.95, '#EFE7D8', 0.9, 'fabric', 0.1)
    };
  }
  function put(group, geo, mat, x, y, z, ry, rx) {
    var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    if (ry) m.rotation.y = ry; if (rx) m.rotation.x = rx;
    m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
  }
  // A box against side s: `depth` inward from the edge, spanning [a0, a1] along the side.
  function sideRect(r, s, off, depth, a0, a1) {
    if (s === 0) return { u: r.u0 + off + depth / 2, v: (a0 + a1) / 2, du: depth, dv: a1 - a0 };
    if (s === 1) return { u: r.u1 - off - depth / 2, v: (a0 + a1) / 2, du: depth, dv: a1 - a0 };
    if (s === 2) return { u: (a0 + a1) / 2, v: r.v0 + off + depth / 2, du: a1 - a0, dv: depth };
    return { u: (a0 + a1) / 2, v: r.v1 - off - depth / 2, du: a1 - a0, dv: depth };
  }
  function along(r, s) { return s < 2 ? [r.v0, r.v1] : [r.u0, r.u1]; }
  function occRect(m, fn) { // bounds of the cells matching fn, in frame units
    var c = cellsWhere(m, fn); if (!c.length) return null;
    var i0 = Infinity, i1 = -1, j0 = Infinity, j1 = -1;
    c.forEach(function (x) { i0 = Math.min(i0, x[0]); i1 = Math.max(i1, x[0]); j0 = Math.min(j0, x[1]); j1 = Math.max(j1, x[1]); });
    return { u0: m.u0 + i0 * CELL, u1: m.u0 + (i1 + 1) * CELL, v0: m.v0 + j0 * CELL, v1: m.v0 + (j1 + 1) * CELL, n: c.length, cells: c };
  }

  /* ---------- seating ----------
     One reading of the Revit piece (footprint, seat height, which sides are backs or arms),
     then a style chosen by the room it stands in:
     - living / family rooms: a tailored contemporary sofa (track arms, crowned seat cushions,
       loose plump back cushions, layered scatter pillows, a throw) on a recessed plinth, with a
       tone-on-tone hand-tufted rug in front;
     - majlis: low Arabic seating on a walnut base with a gold inlay, piped ivory seat mattresses,
       upright back cushions, bolsters at the open ends and a bordered medallion rug;
     - bedrooms: a soft boucle loveseat on walnut legs, or a barrel lounge chair. */
  var puffCache = {};
  function puffyGeo(w, h, d, r, px, py, pz) { // rounded box whose faces bulge like a filled cushion
    var key = [w, h, d, r, px, py, pz].map(function (x) { return (+x).toFixed(3); }).join(',');
    if (puffCache[key]) return puffCache[key];
    r = Math.max(0.003, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
    var g = new THREE.BoxGeometry(w, h, d, 8, 6, 8), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
    var lo = new THREE.Vector3(-w / 2 + r, -h / 2 + r, -d / 2 + r), hi = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Spend the existing subdivisions on the rolled edges, not just the flat face.
      function edge(x, size, segments) {
        var t = Math.round((x / size + 0.5) * segments), half = size / 2;
        if (t === 0) return -half;
        if (t === segments) return half;
        if (t === 1) return -half + r * 0.3;
        if (t === segments - 1) return half - r * 0.3;
        return -half + r + (size - 2 * r) * (t - 2) / (segments - 4);
      }
      v.set(edge(v.x, w, 8), edge(v.y, h, 6), edge(v.z, d, 8));
      var nx = v.x / (w / 2), ny = v.y / (h / 2), nz = v.z / (d / 2);
      var bx = px * (1 - ny * ny) * (1 - nz * nz) * nx, by = py * (1 - nx * nx) * (1 - nz * nz) * ny, bz = pz * (1 - nx * nx) * (1 - ny * ny) * nz;
      c.copy(v).clamp(lo, hi); v.sub(c); if (v.lengthSq() > 1e-12) v.setLength(r); v.add(c);
      p.setXYZ(i, v.x + bx, v.y + by, v.z + bz);
    }
    g.computeVertexNormals();
    // Box faces have separate vertices: share their normals at identical positions.
    var normals = g.attributes.normal, seams = {}, keys = [];
    for (var j = 0; j < p.count; j++) {
      var k = [p.getX(j), p.getY(j), p.getZ(j)].map(function (x) { return x.toFixed(6); }).join(',');
      keys.push(k);
      var n = seams[k] || (seams[k] = new THREE.Vector3());
      n.x += normals.getX(j); n.y += normals.getY(j); n.z += normals.getZ(j);
    }
    Object.keys(seams).forEach(function (k) { seams[k].normalize(); });
    for (j = 0; j < p.count; j++) { var sn = seams[keys[j]]; normals.setXYZ(j, sn.x, sn.y, sn.z); }
    return (puffCache[key] = g);
  }
  function tilt(o, sd, t) { if (sd === 0) o.rotation.z = t; if (sd === 1) o.rotation.z = -t; if (sd === 2) o.rotation.x = -t; if (sd === 3) o.rotation.x = t; }
  function occFrac(m, q, minH) {
    var i0 = Math.max(0, Math.floor((q.u0 - m.u0) / CELL)), i1 = Math.min(m.nu - 1, Math.ceil((q.u1 - m.u0) / CELL) - 1);
    var j0 = Math.max(0, Math.floor((q.v0 - m.v0) / CELL)), j1 = Math.min(m.nv - 1, Math.ceil((q.v1 - m.v0) / CELL) - 1), tot = 0, ok = 0;
    for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { tot++; if (m.H[i * m.nv + j] > minH) ok++; }
    return tot ? ok / tot : 0;
  }
  var seatCushionCache = new Map(), seatShapes = [];
  function sewnSeatGeo(w, d) {
    var key = w.toFixed(3) + ':' + d.toFixed(3);
    if (seatCushionCache.has(key)) return seatCushionCache.get(key);
    // The welt and slightly crowned top are part of the cushion surface.
    var profile = [[-0.075, 0.032], [-0.063, 0.013], [-0.042, 0.004], [0.028, 0.003],
      [0.038, 0.004], [0.044, 0], [0.051, 0.005], [0.063, 0.015], [0.074, 0.033], [0.088, 0.065]];
    var pos = [], faces = [], perRing = 28, radius = Math.min(0.062, w * 0.22, d * 0.22);
    profile.forEach(function (p) {
      var hw = w / 2 - p[1], hd = d / 2 - p[1], r = Math.min(radius, hw, hd);
      for (var corner = 0; corner < 4; corner++) {
        var cx = [1, -1, -1, 1][corner] * (hw - r), cz = [1, 1, -1, -1][corner] * (hd - r);
        for (var j = 0; j <= 6; j++) {
          var a = (corner + j / 6) * Math.PI / 2;
          pos.push(cx + Math.cos(a) * r, p[0], cz + Math.sin(a) * r);
        }
      }
    });
    var top = (profile.length - 1) * perRing, bottomCenter = pos.length / 3;
    pos.push(0, profile[0][0], 0, 0, 0.098, 0); // a filled crown (was 5 mm over the last ring)
    for (var i = 0; i < perRing; i++) {
      var next = (i + 1) % perRing;
      faces.push(bottomCenter, i, next, bottomCenter + 1, top + next, top + i);
      for (var ring = 0; ring < profile.length - 1; ring++) {
        var at = ring * perRing, a = at + i, b = at + next;
        faces.push(a, a + perRing, b, b, a + perRing, b + perRing);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(faces); geo.computeVertexNormals();
    seatCushionCache.set(key, geo);
    return geo;
  }
  // Turned vessels (vases, bowls, candle holders) from a profile: [radius, height] pairs.
  var latheCache = {};
  function lathe(key, prof) {
    if (!latheCache[key]) { var g = new THREE.LatheGeometry(prof.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 40); g.computeVertexNormals(); latheCache[key] = g; }
    return latheCache[key];
  }
  var WC_PAN = [[0, 0], [0.1, 0], [0.135, 0.05], [0.163, 0.13], [0.178, 0.21], [0.184, 0.28], [0.176, 0.3], [0, 0.3]]; // radius, height (m)
  var VASES = {
    tall: [[0, 0], [0.06, 0], [0.075, 0.04], [0.085, 0.12], [0.07, 0.22], [0.035, 0.29], [0.03, 0.32], [0.036, 0.335], [0, 0.335]],
    round: [[0, 0], [0.05, 0], [0.095, 0.05], [0.105, 0.1], [0.085, 0.16], [0.045, 0.19], [0.04, 0.2], [0, 0.2]],
    bowl: [[0, 0], [0.05, 0], [0.11, 0.04], [0.14, 0.075], [0.135, 0.08], [0.1, 0.05], [0, 0.04]],
    candle: [[0, 0], [0.035, 0], [0.035, 0.01], [0.012, 0.02], [0.01, 0.16], [0.025, 0.17], [0.025, 0.18], [0, 0.18]]
  };
  function vessel(G, kind, mat, x, y, z, sc) { var m = new THREE.Mesh(lathe(kind, VASES[kind]), mat); m.position.set(x, y, z); if (sc) m.scale.setScalar(sc); m.castShadow = m.receiveShadow = true; G.add(m); return m; }
  function seatFrame(m) {
    var r = occRect(m, function () { return true; }); if (!r) return null;
    var top = 0; cellsWhere(m, function (h) { if (h > top) top = h; return false; });
    var seatH = median(cellsWhere(m, function (h) { return h > 0.25 && h < 0.6; }).map(function (c) { return c[2]; })) || 0.42;
    var thr = seatH + 0.12, sides = [0, 1, 2, 3].map(function (s) { return stripStats(m, s, Math.min(0.3, ((s < 2 ? r.u1 - r.u0 : r.v1 - r.v0)) * 0.3), thr); });
    var backs = [], arms = [];
    sides.forEach(function (st, s) { if (st.frac > 0.5) (st.maxh >= top - 0.1 ? backs : arms).push(s); });
    if (!backs.length && arms.length) backs.push(arms.shift());
    return { m: m, r: r, top: top, seatH: seatH, sides: sides, backs: backs, arms: arms };
  }
  function innerRect(F, BK, AW) {
    var r = F.r, s = { u0: r.u0, u1: r.u1, v0: r.v0, v1: r.v1 };
    F.backs.concat(F.arms).forEach(function (sd) { var t = F.backs.indexOf(sd) >= 0 ? BK : AW; if (sd === 0) s.u0 += t; if (sd === 1) s.u1 -= t; if (sd === 2) s.v0 += t; if (sd === 3) s.v1 -= t; });
    return s;
  }
  function seatCells(F, s, la, lb) { // the seat area cut into cushions, keeping only occupied ones (L and U shapes)
    var lenU = s.u1 - s.u0, lenV = s.v1 - s.v0, nu, nv, out = [];
    if (lenU <= 0.1 || lenV <= 0.1) return out;
    if (lenU >= lenV) { nu = Math.max(1, Math.round(lenU / la)); nv = lenV > 1.25 ? Math.max(1, Math.round(lenV / lb)) : 1; }
    else { nv = Math.max(1, Math.round(lenV / la)); nu = lenU > 1.25 ? Math.max(1, Math.round(lenU / lb)) : 1; }
    for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
      var q = { u0: s.u0 + lenU * i / nu, u1: s.u0 + lenU * (i + 1) / nu, v0: s.v0 + lenV * j / nv, v1: s.v0 + lenV * (j + 1) / nv };
      if (occFrac(F.m, q, 0.15) > 0.6) out.push(q);
    }
    return out;
  }
  function seatBaseRects(F) {
    var r = F.r, du = r.u1 - r.u0, dv = r.v1 - r.v0;
    if (occFrac(F.m, r, 0.15) >= 0.96) return [r];
    var nu = Math.max(1, Math.ceil(du / 0.17)), nv = Math.max(1, Math.ceil(dv / 0.17));
    var uStep = du / nu, vStep = dv / nv, mask = new Uint8Array(nu * nv);
    function rect(i0, i1, j0, j1) {
      return {u0: r.u0 + i0 * uStep, u1: r.u0 + i1 * uStep, v0: r.v0 + j0 * vStep, v1: r.v0 + j1 * vStep};
    }
    for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
      mask[i * nv + j] = occFrac(F.m, rect(i, i + 1, j, j + 1), 0.15) >= 0.75 ? 1 : 0;
    }
    return greedyRects(mask, nu, nv).map(function (p) { return rect(p.i0, p.i1, p.j0, p.j1); });
  }
  function auditSeatShapes() {
    var out = { modules: seatShapes.length, cushions: 0, bad: [] };
    seatShapes.forEach(function (s, i) {
      if (s.base.some(function (r) { return occFrac(s.frame.m, r, 0.15) < 0.70; })) out.bad.push('unsupported base ' + i);
      s.cushions.forEach(function (c) {
        var geo = c.mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        var b = geo.boundingBox;
        out.cushions++;
        if (!geo.index || !geo.attributes.normal || b.max.x - b.min.x > c.w + 0.002 || b.max.z - b.min.z > c.d + 0.002) {
          out.bad.push('cushion outside module ' + i);
        }
      });
    });
    return out;
  }
  function backSpan(F, sd, BK) { // a back's run, stopping at the backs at right angles to it
    var ax = along(F.r, sd), a0 = ax[0], a1 = ax[1];
    F.backs.forEach(function (o) { if (o === sd || (o < 2) === (sd < 2)) return; if (o === 0 || o === 2) a0 += BK; else a1 -= BK; });
    return [a0, a1];
  }
  function runCells(F, sd, a0, a1, step, minH) { // pieces of a back run where the piece really has a back
    var n = Math.max(1, Math.round((a1 - a0) / step)), L = (a1 - a0) / n, out = [];
    for (var k = 0; k < n; k++) {
      var q = sideRect(F.r, sd, 0, 0.12, a0 + k * L, a0 + (k + 1) * L);
      if (occFrac(F.m, { u0: q.u - q.du / 2, u1: q.u + q.du / 2, v0: q.v - q.dv / 2, v1: q.v + q.dv / 2 }, minH) > 0.4) out.push([a0 + k * L, a0 + (k + 1) * L]);
    }
    return out;
  }

  function mergeRuns(a) { var out = []; a.forEach(function (x) { var l = out[out.length - 1]; if (l && Math.abs(l[1] - x[0]) < 1e-6) l[1] = x[1]; else out.push([x[0], x[1]]); }); return out; }

  var pillowSeq = 0; // varies the pillow pattern from one sofa module to the next
  function seatLiving(F, G, mt, opt) {
    opt = opt || {};
    var r = F.r;
    var seatH = Math.min(Math.max(F.seatH, 0.4), 0.46), BK = opt.soft ? 0.24 : 0.2, AW = opt.soft ? 0.2 : 0.13;
    var fab = opt.fab || mt.cushion, legH = opt.legs ? 0.12 : 0.05, baseTop = seatH - 0.15, rad = opt.soft ? 0.06 : 0.045;
    var base = seatBaseRects(F);
    if (!base.length) return false;
    var audit = /[?&]debug(&|$)/.test(location.search) ? { frame: F, base: base, cushions: [] } : null;
    if (audit) seatShapes.push(audit);
    var leg = opt.legs ? new THREE.CylinderGeometry(0.018, 0.012, legH, 10) : null;
    base.forEach(function (q) {
      var w = q.u1 - q.u0, d = q.v1 - q.v0, x = (q.u0 + q.u1) / 2, z = (q.v0 + q.v1) / 2;
      if (leg && w >= 0.25 && d >= 0.25) {
        [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (s) { put(G, leg, mt.wood, x + s[0] * (w / 2 - 0.08), legH / 2, z + s[1] * (d / 2 - 0.08)); });
      } else put(G, rboxGeo(w * 0.86, legH, d * 0.86, 0.01), opt.plinth || mt.plinth, x, legH / 2, z);
      put(G, puffyGeo(w, baseTop - legH, d, rad, 0, 0, 0), fab, x, legH + (baseTop - legH) / 2, z);
    });
    var s = innerRect(F, BK, AW);
    seatCells(F, s, 0.95, 0.9).forEach(function (q) { // crowned seat cushions with a piped top edge
      var cw = q.u1 - q.u0 - 0.008, cd = q.v1 - q.v0 - 0.008, cx = (q.u0 + q.u1) / 2, cz = (q.v0 + q.v1) / 2;
      if (cw < 0.18 || cd < 0.18) return;
      var mesh = put(G, sewnSeatGeo(cw, cd), fab, cx, baseTop + 0.075, cz);
      if (audit) audit.cushions.push({ mesh: mesh, w: cw, d: cd });
    });
    var backTop = Math.min(Math.max(F.top, seatH + 0.3), seatH + 0.4), armTop = seatH + 0.2;
    F.backs.forEach(function (sd) {
      var sp = backSpan(F, sd, BK);
      mergeRuns(runCells(F, sd, sp[0], sp[1], 0.6, seatH + 0.12)).forEach(function (rc) { // back frame
        var fr = sideRect(r, sd, 0, 0.13, rc[0], rc[1]);
        put(G, puffyGeo(fr.du + (sd < 2 ? 0 : 0.002), backTop - legH, fr.dv + (sd < 2 ? 0.002 : 0), rad, 0, 0, 0), fab, fr.u, legH + (backTop - legH) / 2, fr.v);
      });
      var c0 = sp[0], c1 = sp[1];
      F.arms.forEach(function (o) { if ((o < 2) === (sd < 2)) return; if (o === 0) c0 = Math.max(c0, r.u0 + AW); if (o === 2) c0 = Math.max(c0, r.v0 + AW); if (o === 1) c1 = Math.min(c1, r.u1 - AW); if (o === 3) c1 = Math.min(c1, r.v1 - AW); });
      var hgt = backTop - baseTop - 0.15 + 0.06;
      runCells(F, sd, c0, c1, 0.95, seatH + 0.12).forEach(function (rc, k) { // loose back cushions
        var L2 = rc[1] - rc[0], cr = sideRect(r, sd, 0.11, 0.2, rc[0], rc[1]);
        var bc = put(G, puffyGeo(sd < 2 ? 0.2 : L2 - 0.01, hgt, sd < 2 ? L2 - 0.01 : 0.2, 0.05, sd < 2 ? 0.05 : 0.012, 0.02, sd < 2 ? 0.012 : 0.05), fab, cr.u, baseTop + 0.15 + hgt / 2, cr.v);
        tilt(bc, sd, 0.13);
        if (!opt.small) return;
        // living: pillows along the whole sectional in a repeating pattern (cream + terracotta, olive, none)
        var at = (rc[0] + rc[1]) / 2, h = (pillowSeq++) * 5 + 1, pat = h % 3, ds = ((h >> 2) % 2) ? 1 : -1;
        if (pat === 2) return;
        var big = pat === 0 ? opt.pillow : opt.small[1], pa = at + ds * 0.08, pq = sideRect(r, sd, 0.3, 0.14, pa - 0.25, pa + 0.25);
        var q1 = put(G, puffyGeo(sd < 2 ? 0.12 : 0.5, 0.48, sd < 2 ? 0.5 : 0.12, 0.02, sd < 2 ? 0.06 : 0.03, 0.03, sd < 2 ? 0.03 : 0.06), big, pq.u, baseTop + 0.15 + 0.24, pq.v);
        tilt(q1, sd, 0.3); q1.rotation.y += ds * 0.08;
        if (pat !== 0) return;
        var pb = at - ds * 0.12, pq2 = sideRect(r, sd, 0.44, 0.12, pb - 0.2, pb + 0.2);
        var q2 = put(G, puffyGeo(sd < 2 ? 0.11 : 0.4, 0.4, sd < 2 ? 0.4 : 0.11, 0.02, sd < 2 ? 0.055 : 0.025, 0.025, sd < 2 ? 0.025 : 0.055), opt.small[0], pq2.u, baseTop + 0.15 + 0.2, pq2.v);
        tilt(q2, sd, 0.22); q2.rotation.y -= ds * 0.12;
      });
      // layered scatter pillows: a large one and a smaller darker one in front, at each end
      var ends = [];
      if (opt.small) return; // living: pillows come with the back cushions above
      if (F.arms.indexOf(sd < 2 ? 2 : 0) >= 0) ends.push([c0 + 0.34, 1]);
      if (F.arms.indexOf(sd < 2 ? 3 : 1) >= 0) ends.push([c1 - 0.34, -1]);
      if (sd === F.backs[0]) { // a corner piece gets one in the corner
        if (F.backs.indexOf(sd < 2 ? 2 : 0) >= 0) ends.push([c0 + 0.3, 1]);
        else if (F.backs.indexOf(sd < 2 ? 3 : 1) >= 0) ends.push([c1 - 0.3, -1]);
      }
      ends.forEach(function (e, k) {
        var pr = sideRect(r, sd, 0.3, 0.14, e[0] - 0.25, e[0] + 0.25);
        var p1 = put(G, puffyGeo(sd < 2 ? 0.12 : 0.5, 0.48, sd < 2 ? 0.5 : 0.12, 0.02, sd < 2 ? 0.06 : 0.03, 0.03, sd < 2 ? 0.03 : 0.06), opt.pillow || mt.pillowA, pr.u, baseTop + 0.15 + 0.24, pr.v);
        if (opt.small) k = (k + (sd % 2)) % opt.small.length;
        tilt(p1, sd, 0.3); p1.rotation.y += e[1] * 0.1;
        if (opt.soft) return;
        var smallMat = opt.small ? opt.small[k] : mt.pillowB;
        var at = e[0] + e[1] * 0.12, pr2 = sideRect(r, sd, 0.44, 0.12, at - 0.2, at + 0.2);
        var p2 = put(G, puffyGeo(sd < 2 ? 0.11 : 0.4, 0.4, sd < 2 ? 0.4 : 0.11, 0.02, sd < 2 ? 0.055 : 0.025, 0.025, sd < 2 ? 0.025 : 0.055), smallMat, pr2.u, baseTop + 0.15 + 0.2, pr2.v);
        tilt(p2, sd, 0.22); p2.rotation.y -= e[1] * 0.14;
      });
    });
    F.arms.forEach(function (sd, k) {
      var ax = along(r, sd), a0 = ax[0], a1 = ax[1];
      armTop = Math.min(Math.max(F.sides[sd].maxh, seatH + 0.16), seatH + 0.24);
      F.backs.forEach(function (o) { if ((o < 2) === (sd < 2)) return; if (o === 0 || o === 2) a0 += BK - 0.02; else a1 -= BK - 0.02; });
      var fr = sideRect(r, sd, 0, AW, a0, a1);
      put(G, puffyGeo(fr.du, armTop - legH, fr.dv, opt.soft ? 0.09 : 0.055, opt.soft ? 0.02 : 0.006, 0.012, opt.soft ? 0.02 : 0.006), fab, fr.u, legH + (armTop - legH) / 2, fr.v);
      if (k || opt.noThrow) return; // a knitted throw folded over the first arm
      var mid = (a0 + a1) / 2 + 0.05, t1 = sideRect(r, sd, -0.015, AW + 0.03, mid - 0.2, mid + 0.2), t2 = sideRect(r, sd, -0.016, 0.014, mid - 0.2, mid + 0.2);
      put(G, rboxGeo(t1.du, 0.025, t1.dv, 0.01), opt.throwMat || mt.throwKnit, t1.u, armTop + 0.012, t1.v);
      put(G, rboxGeo(t2.du, 0.36, t2.dv, 0.006), opt.throwMat || mt.throwKnit, t2.u, armTop - 0.17, t2.v);
    });
    if (opt.rug !== false && F.backs.length) mt.seatInfo = { r: F.r, backs: F.backs, style: 'modern', BK: BK };
    return true;
  }

  var majSeq = 0; // cushions alternate camel / ivory along the whole majlis
  /* A TV on the wall above a majlis run (user, 2026-12-05: "seating under the TV?"): Revit merges
     a wall TV into one black mesh with everything of its material, so it is found by looking: from
     a cushion, at 1.3 and 1.7 m, towards its back wall, a near-black surface within reach. */
  var tvTargets = null, tvRc = new THREE.Raycaster();
  function tvAboveCell(m, q, sd, reach) {
    if (!m.O) return false;
    if (!tvTargets) { tvTargets = []; ['furn', 'arch', 'wall', 'ext'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && !o.isInstancedMesh && o.material && o.material.color && o.material.side !== THREE.BackSide) tvTargets.push(o); }); }); }
    var u = (q.u0 + q.u1) / 2, v = (q.v0 + q.v1) / 2, d = [[-1, 0], [1, 0], [0, -1], [0, 1]][sd], hsl = {};
    var dir = m.A.clone().multiplyScalar(d[0]).addScaledVector(m.C, d[1]); dir.y = 0; dir.normalize();
    return [1.3, 1.7].some(function (hy) {
      var o = m.O.clone().addScaledVector(m.A, u).addScaledVector(m.C, v); o.y = m.base + hy;
      tvRc.set(o, dir); tvRc.near = 0; tvRc.far = reach;
      var h = tvRc.intersectObjects(tvTargets, false)[0];
      if (!h) return false;
      h.object.material.color.getHSL(hsl);
      return hsl.l < 0.1 && !h.object.material.transparent;
    });
  }
  function seatMajlis(F, G, mt) {
    var r = F.r, du = r.u1 - r.u0, dv = r.v1 - r.v0, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
    if (!F.backs.length) { var bm = -1; F.sides.forEach(function (st, s) { if (st.maxh > bm) { bm = st.maxh; F.backs = [s]; } }); }
    var BK = 0.18, plH = 0.1, seatTop = 0.38;
    // an L or U run (seating Revit exported without an element comes as one piece) takes shorter mattresses, so every arm is covered
    var whole = occFrac(F.m, r, 0.15) > 0.8, inner = innerRect(F, BK, 0), mats = seatCells(F, inner, whole ? 1.9 : 0.95, 0.75);
    // no seat under a wall TV: the cushions against that wall go, with their backs
    var tvSpans = [];
    if (mats.length > 1) {
      var keepMats = mats.filter(function (q) {
        return ![0, 1, 2, 3].some(function (sd) { // any side against a wall, a back or not
          var gap = [q.u0 - r.u0, r.u1 - q.u1, q.v0 - r.v0, r.v1 - q.v1][sd];
          if (gap > BK + 0.15) return false; // not against that back
          if (!tvAboveCell(F.m, q, sd, gap + 0.6)) return false;
          tvSpans.push({ sd: sd, a: sd < 2 ? q.v0 : q.u0, b: sd < 2 ? q.v1 : q.u1 });
          return true;
        });
      });
      if (keepMats.length && keepMats.length < mats.length) { mats = keepMats; whole = false; }
      else tvSpans = [];
    }
    function underTV(sd, a, b) { return tvSpans.some(function (s) { return s.sd === sd && a < s.b - 0.05 && b > s.a + 0.05; }); }
    // Walnut base with a gold inlay band. Under an L or U run it follows the mattresses (each one
    // carried back to the wall, under the back cushions), never cut on a grid of its own: a base
    // cell no mattress covered stood out in front of the seat as a bare wooden step (4067, 2026-12-04).
    (whole ? [r] : mats.map(function (q) {
      var b = { u0: q.u0, u1: q.u1, v0: q.v0, v1: q.v1 }, e = 1e-6;
      F.backs.forEach(function (sd) {
        if (sd === 0 && q.u0 - inner.u0 < e) b.u0 = r.u0; if (sd === 1 && inner.u1 - q.u1 < e) b.u1 = r.u1;
        if (sd === 2 && q.v0 - inner.v0 < e) b.v0 = r.v0; if (sd === 3 && inner.v1 - q.v1 < e) b.v1 = r.v1;
      });
      return b;
    })).forEach(function (q) {
      var w = q.u1 - q.u0, d = q.v1 - q.v0, x = (q.u0 + q.u1) / 2, z = (q.v0 + q.v1) / 2;
      put(G, rboxGeo(w - 0.02 + 0.002, plH, d - 0.02 + 0.002, 0.008), mt.walnut || mt.wood, x, plH / 2, z);
      put(G, rboxGeo(w - 0.004, 0.012, d - 0.004, 0.002), mt.brass || mt.metal, x, plH - 0.03, z);
    });
    mats.forEach(function (q) { // piped seat mattresses
      var w = q.u1 - q.u0 - 0.012, d = q.v1 - q.v0 - 0.012, h = seatTop - plH, x = (q.u0 + q.u1) / 2, z = (q.v0 + q.v1) / 2;
      put(G, puffyGeo(w, h, d, 0.035, 0.008, 0.022, 0.008), mt.majSeat || mt.cushion, x, plH + h / 2, z);
      var y = seatTop - 0.018, pg = function (len) { return new THREE.CylinderGeometry(0.0035, 0.0035, len, 8); }; // a sewn welt, not a rail
      [-1, 1].forEach(function (sg) {
        var a = put(G, pg(w - 0.05), mt.majBack || mt.pipe, x, y, z + sg * (d / 2 - 0.012)); a.rotation.z = Math.PI / 2;
        var b = put(G, pg(d - 0.05), mt.majBack || mt.pipe, x + sg * (w / 2 - 0.012), y, z); b.rotation.x = Math.PI / 2;
      });
    });
    F.backs.forEach(function (sd) {
      var sp = backSpan(F, sd, BK), runs = runCells(F, sd, sp[0], sp[1], 0.9, 0.5);
      runs.forEach(function (rc, k) { // upright back cushions, slightly reclined
        if (underTV(sd, rc[0], rc[1])) return;
        var L2 = rc[1] - rc[0], cr = sideRect(r, sd, 0.01, 0.17, rc[0], rc[1]);
        var bc = put(G, puffyGeo(sd < 2 ? 0.17 : L2 - 0.015, 0.52, sd < 2 ? L2 - 0.015 : 0.17, 0.035, sd < 2 ? 0.045 : 0.01, 0.015, sd < 2 ? 0.01 : 0.045), mt.majBack || mt.body, cr.u, seatTop + 0.26, cr.v);
        tilt(bc, sd, 0.05);
        if (k % 2) return; // a small square cushion in front of every other one
        var at = (rc[0] + rc[1]) / 2, pr = sideRect(r, sd, 0.22, 0.12, at - 0.21, at + 0.21);
        var pl = put(G, puffyGeo(sd < 2 ? 0.12 : 0.42, 0.42, sd < 2 ? 0.42 : 0.12, 0.02, sd < 2 ? 0.05 : 0.025, 0.025, sd < 2 ? 0.025 : 0.05), (mt.majCamel ? ((majSeq++) % 2 ? mt.pilCream : mt.majCamel) : mt.pipe), pr.u, seatTop + 0.2, pr.v);
        tilt(pl, sd, 0.18);
      });
      // bolsters at the open ends of the run, gold end caps
      var depth = Math.min(0.72, (sd < 2 ? du : dv) - BK - 0.04), ends = [];
      if (F.arms.indexOf(sd < 2 ? 2 : 0) >= 0) ends.push(sp[0] + 0.12);
      if (F.arms.indexOf(sd < 2 ? 3 : 1) >= 0) ends.push(sp[1] - 0.12);
      ends.forEach(function (at) {
        var br = sideRect(r, sd, BK, depth, at - 0.1, at + 0.1), bol = new THREE.Group(); bol.position.set(br.u, seatTop + 0.11, br.v);
        if (sd < 2) bol.rotation.z = Math.PI / 2; else bol.rotation.x = Math.PI / 2;
        put(bol, new THREE.CylinderGeometry(0.11, 0.11, depth - 0.03, 32), mt.majBack || mt.body, 0, 0, 0);
        [-1, 1].forEach(function (sg) { put(bol, new THREE.CylinderGeometry(0.112, 0.112, 0.014, 32), mt.brass || mt.metal, 0, sg * (depth / 2 - 0.01), 0); });
        G.add(bol);
      });
    });
    mt.seatInfo = { r: F.r, backs: F.backs, style: 'majlis', BK: BK };
    return true;
  }

  function seatBedroom(F, G, mt) {
    var r = F.r, du = r.u1 - r.u0, dv = r.v1 - r.v0;
    // a module of a sofa (fewer than two arms) or a long piece: soft boucle sofa; a lone armchair: barrel chair
    if (F.backs.length && (Math.max(du, dv) >= 1.25 || F.arms.length < 2)) return seatLiving(F, G, mt, { soft: true, legs: true, fab: mt.boucle, rug: false, noThrow: true });
    // barrel lounge chair: boucle shell wrapped round a deep round seat, on a walnut ring
    var bs = F.backs.length ? F.backs[0] : 2, f = [[1, 0], [-1, 0], [0, 1], [0, -1]][bs];
    var C = new THREE.Group(); C.position.set((r.u0 + r.u1) / 2, 0, (r.v0 + r.v1) / 2); C.rotation.y = Math.atan2(f[0], f[1]); G.add(C);
    var R = Math.min(Math.max(Math.min(du, dv) / 2, 0.34), 0.45), seat = 0.42;
    put(C, new THREE.CylinderGeometry(R * 0.62, R * 0.66, 0.07, 40), mt.wood, 0, 0.035, 0);
    put(C, new THREE.CylinderGeometry(R * 0.96, R * 0.9, seat - 0.2, 48), mt.boucle, 0, 0.07 + (seat - 0.2) / 2 - 0.0, 0);
    put(C, new THREE.CylinderGeometry(R * 0.86, R * 0.88, 0.13, 48), mt.boucle, 0, seat - 0.07, 0.02);
    put(C, shellGeo(R, 1.9, 0.74 - (seat - 0.13)), mt.boucle, 0, seat - 0.13, 0);
    var lum = put(C, puffyGeo(0.42, 0.26, 0.12, 0.02, 0.02, 0.02, 0.05), mt.pillowA, 0, seat + 0.13, -R * 0.55); lum.rotation.x = -0.25;
    return true;
  }

  // Seating dispatch by room.
  function buildSeat(m, G, mt) {
    var F = seatFrame(m); if (!F) return false;
    if (mt.room === 'majlis') return seatMajlis(F, G, mt); // the majlis keeps its own seating (the user, 2026-11-30)
    var body = new THREE.Group(), lo = Math.max(F.r.u1 - F.r.u0, F.r.v1 - F.r.v0);
    var ok = mt.room === 'bedroom' ? seatBedroom(F, body, mt)
      : seatLiving(F, body, mt, mt.sofaFab ? { fab: mt.sofaFab, plinth: mt.woodDetail, pillow: mt.pilCream, small: [mt.pilRust, mt.pilOlive], throwMat: mt.knitDark } : {});
    if (ok) {
      G.add(body);
      // a single armchair (one straight back, up to 1.15 m) takes the library's chair for its room
      if (lo <= 1.15 && F.backs.length === 1) { F.armchair = mt.room === 'bedroom' ? ARMCHAIR_BED : ARMCHAIR_LIVING; furniturePilot.jobs.push({ target: G, body: body, seat: F }); }
      else if (mt.room !== 'bedroom' && lo >= 1.9 && F.backs.length) furniturePilot.jobs.push({ target: G, body: body, seat: F });
    }
    return ok;
  }

  /* Rugs in front of seating: sized from the seating (under the front of the seats, out over the
     open side), skipped where a rug already lies. Texture drawn per rug with real UVs. */

  /* Wall art: on the longest back of a seating group, where solid wall stands behind it across
     the whole width: one landscape canvas, or a pair for long runs. Abstract, quiet, in the
     scheme's neutrals with a touch of gold; thin brass frame. */
  var artWalls = null, artTex = {};
  function artTexture(seed, w, h) {
    var key = seed + '|' + w.toFixed(2) + '|' + h.toFixed(2); if (artTex[key]) return artTex[key];
    var W = 512, H = Math.round(512 * h / w), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), r = rng(101 + seed);
    c.fillStyle = '#EFE9DF'; c.fillRect(0, 0, W, H);
    var cols = ['rgba(176,160,138,', 'rgba(120,108,96,', 'rgba(214,204,188,', 'rgba(60,58,56,'];
    for (var k = 0; k < 7; k++) { // broad washes
      var x = r() * W, y = r() * H, rx = W * (0.15 + r() * 0.35), ry = H * (0.1 + r() * 0.3);
      c.filter = 'blur(' + (6 + r() * 14) + 'px)'; c.fillStyle = cols[k % 4] + (0.25 + r() * 0.35) + ')';
      c.beginPath(); c.ellipse(x, y, rx, ry, r() * Math.PI, 0, Math.PI * 2); c.fill();
    }
    c.filter = 'blur(0.6px)';
    for (k = 0; k < 3; k++) { // a few confident brush strokes
      c.strokeStyle = cols[3] + (0.5 + r() * 0.3) + ')'; c.lineWidth = 6 + r() * 14; c.lineCap = 'round';
      c.beginPath(); var sx = r() * W, sy = H * (0.3 + r() * 0.5); c.moveTo(sx, sy); c.bezierCurveTo(sx + W * 0.2, sy - H * 0.3 * r(), sx + W * 0.4, sy + H * 0.2 * r(), sx + W * (0.3 + r() * 0.3), sy - H * 0.1); c.stroke();
    }
    c.strokeStyle = 'rgba(201,162,93,.85)'; c.lineWidth = 3; c.beginPath(); c.moveTo(W * 0.15, H * (0.2 + r() * 0.6)); c.quadraticCurveTo(W * 0.5, H * r(), W * 0.85, H * (0.2 + r() * 0.6)); c.stroke(); // gold leaf line
    c.filter = 'none';
    for (k = 0; k < 9000; k++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.03)' : 'rgba(255,255,255,.05)'; c.fillRect(r() * W, r() * H, 1, 1); } // canvas weave
    var t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return (artTex[key] = t);
  }
  function placeArt(O, A, Cv, R, backs, base, seed) {
    if (!artWalls) { scene.updateMatrixWorld(true); artWalls = []; ['wall', 'ext'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material !== glassMat && o.material.side !== THREE.BackSide) artWalls.push(o); }); }); }
    var sides = Object.keys(backs).map(Number).map(function (sd) { return [sd, sd < 2 ? R.v1 - R.v0 : R.u1 - R.u0]; }).sort(function (a, b) { return b[1] - a[1]; });
    var rc = new THREE.Raycaster(), y = base + 1.62, found = null;
    sides.some(function (sb) { // the longest back that has solid wall behind it, within 1.3 m
      var sd = sb[0], bl = sb[1]; if (bl < 1.5) return false;
      var out = [A.clone().negate(), A, Cv.clone().negate(), Cv][sd], tan = sd < 2 ? Cv : A;
      var eu = sd === 0 ? R.u0 : sd === 1 ? R.u1 : (R.u0 + R.u1) / 2, ev = sd === 2 ? R.v0 : sd === 3 ? R.v1 : (R.v0 + R.v1) / 2;
      var mid = O.clone().addScaledVector(A, eu).addScaledVector(Cv, ev), d0 = null;
      var pair = bl >= 2.8, w = pair ? 0.75 : Math.min(1.4, bl * 0.55), h = pair ? 1.0 : w * 0.66, span = pair ? 2 * w + 0.15 : w;
      var ok = [-span / 2, 0, span / 2].every(function (k) {
        var o = mid.clone().addScaledVector(tan, k).addScaledVector(out, -0.05); o.y = y;
        rc.set(o, out); rc.near = 0; rc.far = 1.35; var hit = rc.intersectObjects(artWalls, false)[0];
        if (!hit) return false; if (d0 == null) d0 = hit.distance; return Math.abs(hit.distance - d0) < 0.06;
      });
      if (ok) found = { sd: sd, out: out, tan: tan, mid: mid, d0: d0, pair: pair, w: w, h: h };
      return ok;
    });
    if (!found) return;
    var artBox = new THREE.Box3().setFromCenterAndSize(found.mid.clone().addScaledVector(found.out, found.d0).setY(y), new THREE.Vector3(1, 1, 1).multiplyScalar((found.pair ? 2 * found.w + 0.15 : found.w) + 0.6));
    if (realGroup.children.some(function (g2) { return g2.userData.kind === 'tv' && new THREE.Box3().setFromObject(g2).intersectsBox(artBox); })) return;
    var out = found.out, tan = found.tan, mid = found.mid, d0 = found.d0, pair = found.pair, w = found.w, h = found.h;
    var on = mid.clone().addScaledVector(out, d0 - 0.05 - 0.025); on.y = y;
    var frameM = MX().brass, rot = Math.atan2(-out.x, -out.z);
    (pair ? [-(w + 0.15) / 2, (w + 0.15) / 2] : [0]).forEach(function (k, ix) {
      var G = new THREE.Group(); G.position.copy(on).addScaledVector(tan, k); G.rotation.y = rot; realGroup.add(G);
      var cvs = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), [0, 0, 0, 0, 0, 0].map(function (_, f) {
        return f === 4 ? new THREE.MeshStandardMaterial({ map: artTexture(seed * 3 + ix, w, h), roughness: 0.9, clippingPlanes: [cutPlane] }) : new THREE.MeshStandardMaterial({ color: 0xE8E2D8, roughness: 0.9, clippingPlanes: [cutPlane] });
      }));
      cvs.castShadow = true; G.add(cvs);
      [[0, h / 2 + 0.008, w + 0.032, 0.016], [0, -h / 2 - 0.008, w + 0.032, 0.016], [w / 2 + 0.008, 0, 0.016, h], [-w / 2 - 0.008, 0, 0.016, h]].forEach(function (b) {
        var fm = new THREE.Mesh(new THREE.BoxGeometry(b[2], b[3], 0.04), frameM); fm.position.set(b[0], b[1], 0.005); fm.castShadow = true; G.add(fm);
      });
    });
  }
  /* One rug per seating group (modules that touch): sized from the group, under the front of
     the seats and out over the side the seats face; skipped where a rug already lies. */
  var rugLog = [];
  /* Irregular rooms (user, 2026-12-05: "no big rug in the irregular spaces; no rug is fine"): a
     rectangle laid in a room with curved or slanted walls never sits right. No rug when the room
     round the seats has a real share of its outline off the rug's square, or when the rug would run
     past the room's outline. */
  function irregularForRug(O, A, Cv, cu, cv, du, dv, base) {
    var L = levelAt(base + 0.05);
    if (!L) return false;
    function plan(u, v) { return [O.x + A.x * u + Cv.x * v + CX, CY - (O.z + A.z * u + Cv.z * v)]; }
    var c = plan(cu, cv), rm = allRooms(L).filter(function (r) { return r.poly && r.poly.length >= 3 && inPoly(c[0], c[1], r.poly); })[0];
    if (!rm) return false;
    var P = rm.poly, off = 0, per = 0, ang = Math.atan2(-A.z, A.x); // the rug's axis in plan (y down)
    for (var i = 0; i < P.length; i++) {
      var q = P[(i + 1) % P.length], dx = q[0] - P[i][0], dy = q[1] - P[i][1], l = Math.hypot(dx, dy);
      if (l < 0.02) continue;
      var d = Math.abs(((Math.atan2(dy, dx) - ang) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2));
      d = Math.min(d, Math.PI / 2 - d);
      per += l; if (d > 6 * Math.PI / 180) off += l;
    }
    if (per && off / per > 0.12) return 'room:' + (off / per).toFixed(2);
    for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
      var w = plan(cu + a * du / 2, cv + b * dv / 2);
      if (!inPoly(w[0], w[1], P)) return 'edge';
    }
    return false;
  }
  function groupRugs(recs, rugTaken) {
    var used = [];
    function gap(a, b) { return Math.max(a.wb[0] - b.wb[2], b.wb[0] - a.wb[2], a.wb[1] - b.wb[3], b.wb[1] - a.wb[3]); }
    recs.forEach(function (r0, i) {
      if (used[i]) return; used[i] = 1;
      var cl = [r0];
      for (var q = 0; q < cl.length; q++) recs.forEach(function (r1, j) { if (!used[j] && r1.plan === cl[q].plan && Math.abs(r1.base - cl[q].base) < 0.5 && gap(cl[q], r1) < 0.35) /* never across a wall into another plan room */ { used[j] = 1; cl.push(r1); } });
      var O = r0.O, A = r0.A, Cv = r0.Cv, R = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity }, style = 'modern', BK = r0.BK, backs = {};
      function fu(w) { return (w.x - O.x) * A.x + (w.z - O.z) * A.z; }
      function fv(w) { return (w.x - O.x) * Cv.x + (w.z - O.z) * Cv.z; }
      cl.forEach(function (rc) {
        if (rc.style === 'majlis') style = 'majlis';
        rc.corners.forEach(function (w) { var u = fu(w), v = fv(w); R.u0 = Math.min(R.u0, u); R.u1 = Math.max(R.u1, u); R.v0 = Math.min(R.v0, v); R.v1 = Math.max(R.v1, v); });
      });
      cl.forEach(function (rc) { // which sides of the group are backs
        rc.backs.forEach(function (sd) {
          var n = [rc.A.clone().negate(), rc.A, rc.Cv.clone().negate(), rc.Cv][sd], a = n.x * A.x + n.z * A.z, b = n.x * Cv.x + n.z * Cv.z;
          var side = Math.abs(a) > 0.7 ? (a < 0 ? 0 : 1) : (b < 0 ? 2 : 3), edge = rc.corners.map(side < 2 ? fu : fv), lim = [R.u0, R.u1, R.v0, R.v1][side];
          if (Math.abs((side % 2 ? Math.max : Math.min).apply(null, edge) - lim) < 0.3) backs[side] = 1;
        });
      });
      var X = { u0: R.u0, u1: R.u1, v0: R.v0, v1: R.v1 };
      [0, 1, 2, 3].forEach(function (sd) {
        var perp = sd < 2 ? [2, 3] : [0, 1], opp = sd ^ 1;
        var d = backs[sd] ? -(BK + 0.45) : backs[opp] && !(backs[perp[0]] && backs[perp[1]]) ? 1.7 : 0.25;
        if (sd === 0) X.u0 -= d; if (sd === 1) X.u1 += d; if (sd === 2) X.v0 -= d; if (sd === 3) X.v1 += d;
      });
      placeArt(O, A, Cv, R, backs, r0.base, i);
      var du = Math.min(5, X.u1 - X.u0), dv = Math.min(5, X.v1 - X.v0), cu = (X.u0 + X.u1) / 2, cv = (X.v0 + X.v1) / 2;
      var taken = du >= 1.3 && dv >= 1.3 && rugTaken(O, A, Cv, cu, cv, du, dv, cl.some(function (rc) { return rc.plan; }) ? null : r0.base);
      var odd = du >= 1.3 && dv >= 1.3 && !taken && irregularForRug(O, A, Cv, cu, cv, du, dv, r0.base);
      rugLog.push({ plan: r0.plan || null, du: +du.toFixed(2), dv: +dv.toFixed(2), taken: taken, odd: odd || null });
      if (du < 1.3 || dv < 1.3 || taken || odd) return; // a room furnished from the plan has had its Revit rugs taken out
      var G = new THREE.Group(); G.matrixAutoUpdate = false; G.matrix.makeBasis(A, new THREE.Vector3(0, 1, 0), Cv).setPosition(O.x, r0.base, O.z);
      var rug = put(G, rboxGeo(du, 0.014, dv, 0.005), rugMat(style, du / dv), cu, 0.007, cv); rug.castShadow = false;
      realGroup.add(G);
    });
  }
  var rugMats = {};
  function rugMat(style, aspect) {
    var key = style + (Math.round(aspect * 4) / 4); if (rugMats[key]) return rugMats[key];
    var W = 1024, H = Math.round(Math.min(2048, Math.max(320, W / aspect)));
    var cvs = document.createElement('canvas'); cvs.width = W; cvs.height = H;
    var c = cvs.getContext('2d'), rr = rng(style === 'majlis' ? 71 : 73);
    (style === 'majlis' ? rugPersian : rugModern)(c, W, H, rr);
    for (var i = 0; i < W * H / 22; i++) { c.fillStyle = rr() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.05)'; c.fillRect(rr() * W, rr() * H, 1.6, 1.6); } // wool pile
    var t = new THREE.CanvasTexture(cvs); t.encoding = THREE.sRGBEncoding; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return (rugMats[key] = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.0015, roughness: 1, envMapIntensity: 0.3, clippingPlanes: [cutPlane] }));
  }
  function rugModern(c, W, H, r) { // plain hand-tufted wool with a quiet tonal border
    c.fillStyle = '#E4DDD1'; c.fillRect(0, 0, W, H);
    var m = Math.min(W, H), b = m * 0.06;
    c.strokeStyle = 'rgba(150,135,115,.35)'; c.lineWidth = m * 0.012; c.strokeRect(b, b, W - 2 * b, H - 2 * b);
    c.strokeStyle = 'rgba(147,133,115,.28)'; c.lineWidth = m * 0.004; c.strokeRect(m * 0.006, m * 0.006, W - m * 0.012, H - m * 0.012);
  }
  function rugPersian(c, W, H, r) { // bordered medallion rug in mocha, camel, gold and ivory (the majlis palette)
    var navy = '#5E4C3D', gold = '#B8955A', ivory = '#E8DFCC', rust = '#A07A57', m = Math.min(W, H);
    var b1 = m * 0.03, b2 = m * 0.12, bw = b2 - b1;
    c.fillStyle = ivory; c.fillRect(0, 0, W, H);
    c.fillStyle = navy; c.fillRect(b1, b1, W - 2 * b1, H - 2 * b1);
    c.fillStyle = rust; c.fillRect(b2, b2, W - 2 * b2, H - 2 * b2);
    function dia(x, y, s) { c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fill(); }
    c.fillStyle = gold;
    for (var x = b1 + bw * 0.45; x < W - b1; x += bw * 0.9) { dia(x, (b1 + b2) / 2, bw * 0.26); dia(x, H - (b1 + b2) / 2, bw * 0.26); }
    for (var y = b1 + bw * 0.45; y < H - b1; y += bw * 0.9) { dia((b1 + b2) / 2, y, bw * 0.26); dia(W - (b1 + b2) / 2, y, bw * 0.26); }
    c.strokeStyle = ivory; c.lineWidth = m * 0.006; c.strokeRect(b2 - m * 0.01, b2 - m * 0.01, W - 2 * b2 + m * 0.02, H - 2 * b2 + m * 0.02);
    c.strokeStyle = gold; c.lineWidth = m * 0.004; c.strokeRect(b1 + m * 0.008, b1 + m * 0.008, W - 2 * b1 - m * 0.016, H - 2 * b1 - m * 0.016);
    c.save(); c.beginPath(); c.rect(b2, b2, W - 2 * b2, H - 2 * b2); c.clip();
    var cs = m * 0.09; c.strokeStyle = 'rgba(184,149,90,.4)'; c.lineWidth = 2;
    for (var d = -H; d < W + H; d += cs) {
      c.beginPath(); c.moveTo(d, 0); c.lineTo(d + H, H); c.stroke();
      c.beginPath(); c.moveTo(d, 0); c.lineTo(d - H, H); c.stroke();
    }
    c.fillStyle = 'rgba(232,223,204,.5)';
    for (var yy = 0, row = 0; yy < H; yy += cs / 2, row++) for (var xx = (row % 2) * cs / 2; xx < W; xx += cs) { c.beginPath(); c.arc(xx, yy, m * 0.007, 0, Math.PI * 2); c.fill(); }
    var cx = W / 2, cy = H / 2, R = Math.min(W - 2 * b2, H - 2 * b2) * 0.32, ex = W > H ? 1.4 : 1, ey = H > W ? 1.4 : 1;
    [[1, navy], [0.88, gold], [0.8, ivory], [0.64, rust], [0.5, gold], [0.38, navy], [0.18, ivory]].forEach(function (s) {
      c.fillStyle = s[1]; c.beginPath();
      for (var i = 0; i <= 96; i++) { var a = i / 96 * Math.PI * 2, rr = R * s[0] * (1 + 0.1 * Math.cos(a * 8)); c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr * ex, cy + Math.sin(a) * rr * ey); }
      c.closePath(); c.fill();
    });
    [[b2, b2], [W - b2, b2], [b2, H - b2], [W - b2, H - b2]].forEach(function (p) {
      [[0.5, navy], [0.4, gold], [0.3, ivory], [0.18, rust]].forEach(function (s) { c.fillStyle = s[1]; c.beginPath(); c.arc(p[0], p[1], R * s[0], 0, Math.PI * 2); c.fill(); });
    });
    c.restore();
    for (var k = 0; k < 30; k++) { c.fillStyle = 'rgba(' + (r() < 0.5 ? '0,0,0' : '255,255,255') + ',' + (0.02 + r() * 0.03) + ')'; c.fillRect(0, r() * H, W, 4 + r() * 20); } // abrash
  }

  // Pieces in a calm, contemporary style (boucle, travertine, walnut and oak, cream, bronze),
  // all generated: no model downloads, a few hundred triangles each.
  function MX() {
    var b = M();
    b.boucle = rmat('boucle', 0.86, '#E6DFD3', 0.97, 'boucle', 0.25);
    b.travertine = rmat('stone', 0.8, '#D9CDB8', 0.6, 'travertine', 0.7);
    b.cream = rmat('top', 0.9, '#EDE7DC', 0.35);
    b.tv = rmat('tv', 0.05, '#0C0D0F', 0.08, null, 1, 0);
    b.ceramic = rmat('ceramic', 0.85, '#E4DED3', 0.45);
    b.throwKnit = rmat('fabric', 0.55, '#9C8E7D', 0.97, 'boucle', 0.12);
    b.leaf = rmat('foliage', 0.3, '#FFFFFF', 0.7); // leaf colours come per instance
    b.trunk = rmat('bark', 0.25, '#8D775F', 0.85, 'wood', 0.3);
    b.soil = rmat('soil', 0.1, '#3B3127', 1);
    b.planter = rmat('stone', 0.75, '#CFC7B9', 0.85, 'stone', 0.35);
    b.pillowA = rmat('fabric', 0.62, '#B7A592', 0.95, 'fabric', 0.14); // taupe
    b.pillowB = rmat('charcoal', 0.35, '#5E5852', 0.95, 'fabric', 0.14); // charcoal
    b.chairFab = rmat('fabric', 0.78, '#D3CFC8', 0.95, 'fabric', 0.14); // light grey weave
    b.pipe = rmat('accent', 0.4, '#7A5C3A', 0.9, 'fabric', 0.14); // majlis piping and cushions
    b.stone2 = rmat('ceramic2', 0.4, '#8C8274', 0.6); // darker stoneware
    b.candle = rmat('wax', 0.95, '#F6F2EA', 0.7);
    b.brass = rmat('brassD', 0.5, '#B89C70', 0.4, null, 1, 1);
    // dining: walnut, Calacatta, cognac leather, sage stoneware, lemons
    b.walnut = woodMaterial(true);
    b.walnutH = woodMaterial(false);
    b.woodDetail = woodMaterial(true);
    b.calacatta = rmat('stoneTop', 0.93, '#FFFFFF', 0.2, 'calacatta', 1.8);
    b.leather = rmat('leather', 0.4, '#FFFFFF', 0.42, 'leather', 0.45);
    b.sage = rmat('ceramic3', 0.55, '#8F9C84', 0.55);
    b.ink = rmat('ceramic4', 0.2, '#2F3236', 0.4);
    b.lemon = rmat('fruit', 0.6, '#D9A51F', 0.5);
    b.chairUph = rmat('upholstery', 0.82, '#DCD2C3', 0.97, 'fabric', 0.1); // oatmeal woven fabric
    b.oakLeg = woodMaterial(true);
    // living sofa: greige linen, ivory boucle, taupe and camel-grey cushions, a taupe knit: tone on
    // tone like the reference (was terracotta and olive, a charcoal knit: stray colours, Codex
    // furniture review + Gemini reference, user 2026-12-06)
    b.sofaFab = rmat('sofa', 0.7, '#C4B9A8', 0.94, 'fabric', 0.09);
    b.pilCream = rmat('pillowC', 0.9, '#F3EEE6', 0.97, 'boucle', 0.18);
    b.pilRust = rmat('pillowR', 0.45, '#A99B89', 0.95, 'fabric', 0.1);
    b.pilOlive = rmat('pillowO', 0.4, '#918778', 0.95, 'fabric', 0.1);
    b.knitDark = rmat('throwD', 0.25, '#918778', 0.97, 'boucle', 0.12);
    // bedrooms: taupe upholstery, ivory bedding, a taupe runner and cushion (was terracotta / olive / navy per room)
    b.bedUph = rmat('bedUph', 0.5, '#A99B89', 0.94, 'fabric', 0.1);
    b.runR = rmat('runR', 0.3, '#918778', 0.97, 'fabric', 0.12); b.runO = b.runR; b.runN = b.runR;
    b.accNavy = rmat('pillowN', 0.25, '#A99B89', 0.95, 'fabric', 0.1);
    // majlis, tone on tone with the room (walnut tables, oak panelling, warm walls): ivory linen
    // seats, mocha velvet backs and bolsters, brass piping, ivory boucle and soft camel cushions.
    // No navy: in this palette it read as a stray, eye-catching colour.
    b.creamLacq = rmat('creamL', 0.9, '#EDE6D9', 0.3); // cream satin lacquer (was 0.16: plastic)
    b.majSeat = rmat('majSeat', 0.78, '#EDE6D9', 0.94, 'fabric', 0.09);
    b.majBack = rmat('majBack', 0.42, '#A99B89', 0.94, 'fabric', 0.1);
    b.majCamel = rmat('majCamel', 0.55, '#C4B9A8', 0.94, 'fabric', 0.1);
    return b;
  }
  function glowMatBed() {
    if (!bedGlow) {
      var g = document.createElement('canvas'); g.width = 4; g.height = 128;
      var x = g.getContext('2d'), gr = x.createLinearGradient(0, 128, 0, 0);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
      bedGlow = new THREE.MeshBasicMaterial({ color: 0xFFC98A, map: new THREE.CanvasTexture(g), transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: [cutPlane] });
    }
    return bedGlow;
  }
  var bedGlow = null;

  // Beds (reference: low boucle bed, soft headboard with a warm LED wash behind it, floating
  // nightstands with mushroom lamps, knitted throw, carved-arc rug).
  var bedSeq = 0, bedStands = []; // each bedroom takes the next accent colour; nightstands built
  function buildBed(m, G, mt) {
    var r = occRect(m, function () { return true; }); if (!r) return false;
    var best = -1, head = 2; [0, 1, 2, 3].forEach(function (s) { var st = stripStats(m, s, 0.15, 0); if (st.maxh > best) { best = st.maxh; head = s; } });
    var wAxisU = head >= 2, nW = wAxisU ? m.nu : m.nv, nL = wAxisU ? m.nv : m.nu, cell = function (w, l) {
      var i = wAxisU ? w : (head === 0 ? l : m.nu - 1 - l), j = wAxisU ? (head === 2 ? l : m.nv - 1 - l) : w;
      return hAt(m, i, j);
    };
    var colOK = [];
    for (var w = 0; w < nW; w++) { var ok = 0, tot = 0; for (var l = Math.floor(nL * 0.45); l < Math.floor(nL * 0.95); l++) { tot++; var h = cell(w, l); if (h > 0.25 && h < 0.85) ok++; } colOK.push(tot && ok / tot > 0.5); }
    var runA = 0, runB = -1, a = -1; colOK.concat([false]).forEach(function (v, i) { if (v && a < 0) a = i; if (!v && a >= 0) { if (i - a > runB - runA + 1) { runA = a; runB = i - 1; } a = -1; } });
    if (runB < runA) return false;
    var footL = 0; for (w = runA; w <= runB; w++) for (l = 0; l < nL; l++) if (cell(w, l) > 0.1) footL = Math.max(footL, l + 1);
    var W = (runB - runA + 1) * CELL, L = footL * CELL, w0 = (wAxisU ? m.u0 : m.v0) + runA * CELL;
    var body = new THREE.Group(), target = body;
    G.add(body);
    function at(x, z) {
      var wc = w0 + x; if (head === 2) return [wc, m.v0 + z]; if (head === 3) return [wc, m.v1 - z];
      if (head === 0) return [m.u0 + z, wc]; return [m.u1 - z, wc];
    }
    function bx(gx, gy, gz, x, y, z, mat, rx, rad) {
      var p = at(x, z), m2 = put(target, rboxGeo(wAxisU ? gx : gz, gy, wAxisU ? gz : gx, rad != null ? rad : Math.min(0.06, gy / 2, gx / 2, gz / 2)), mat, p[0], y, p[1]);
      if (rx) { if (wAxisU) m2.rotation.x = head === 2 ? -rx : rx; else m2.rotation.z = head === 0 ? rx : -rx; }
      return m2;
    }
    G.userData.headSide = head;
    var baseH = 0.32, mTop = baseH + 0.24, uph = mt.bedUph || mt.boucle, accI = (bedSeq++) % 3, acc = mt.pilRust ? [mt.pilRust, mt.pilOlive, mt.accNavy][accI] : mt.throwKnit;
    put(body, rboxGeo(wAxisU ? W - 0.1 : L - 0.2, 0.04, wAxisU ? L - 0.2 : W - 0.1, 0.01), mt.walnut || mt.plinth, at(W / 2, L / 2)[0], 0.02, at(W / 2, L / 2)[1]);
    bx(W + 0.16, baseH, L + 0.04, W / 2, 0.04 + baseH / 2, L / 2 + 0.06, uph, 0, 0.13); // rounded upholstered base
    bx(W - 0.02, 0.2, L - 0.16, W / 2, baseH + 0.04 + 0.1, 0.14 + (L - 0.16) / 2, mt.linen, 0, 0.06); // on the base's top at 0.36 (was sunk 4 cm)
    // A single sheet wraps over the sides and foot. Extra samples at the
    // bends keep the mattress edge rounded without increasing texture size.
    var coverStart = L - 0.02 - (L - 0.16) * 0.74;
    var coverWidth = W + 0.05, coverLength = L - coverStart;
    var across = [-0.085, -0.065, -0.035, 0];
    for (var c = 1; c <= 12; c++) across.push(coverWidth * c / 12);
    across.push(coverWidth + 0.035, coverWidth + 0.065, coverWidth + 0.085);
    var alongCover = [];
    for (var row = 0; row <= 12; row++) alongCover.push(coverLength * row / 12);
    alongCover.push(coverLength + 0.035, coverLength + 0.065, coverLength + 0.085);
    var coverPositions = [], coverIndices = [], columns = across.length;
    alongCover.forEach(function (z, j) {
      across.forEach(function (x, i) {
        var u = x / coverWidth, v = z / coverLength;
        var overhang = Math.max(0, -x, x - coverWidth, z - coverLength) / 0.085;
        var fold = 0.019 * Math.exp(-Math.pow((z - 0.13) / 0.064, 2));
        var ripple = 0.009 * Math.sin(u * 19 + v * 3) * (0.25 + 0.75 * overhang);
        var point = at(x - 0.025, coverStart + z);
        coverPositions.push(point[0], mTop + 0.027 + fold + ripple - 0.17 * overhang * overhang, point[1]);
        if (!i || !j) return;
        var d = j * columns + i, a = d - columns - 1, b = a + 1, c = d - 1;
        if (head === 0 || head === 3) coverIndices.push(a, b, c, b, d, c);
        else coverIndices.push(a, c, b, b, c, d);
      });
    });
    var coverGeometry = new THREE.BufferGeometry();
    coverGeometry.setAttribute('position', new THREE.Float32BufferAttribute(coverPositions, 3));
    coverGeometry.setIndex(coverIndices);
    coverGeometry.computeVertexNormals();
    var cover = new THREE.Mesh(coverGeometry, mt.cushion);
    cover.castShadow = cover.receiveShadow = true;
    body.add(cover);
    var np = W > 1.3 ? 2 : 1, pw = (W - 0.1) / np;
    for (var k = 0; k < np; k++) bx(pw - 0.03, 0.5, 0.16, 0.05 + pw * (k + 0.5), mTop + 0.24, 0.13, uph, 0.18, 0.07); // euro shams against the headboard
    for (k = 0; k < np; k++) bx(pw - 0.06, 0.13, 0.4, 0.05 + pw * (k + 0.5), mTop + 0.1, 0.42, mt.linen, 0.08, 0.06); // sleeping pillows lying on the mattress (were standing up)
    if (W > 1.3) bx(0.55, 0.26, 0.13, W / 2, mTop + 0.14, 0.45, acc, 0.2, 0.06); // lumbar
    var hbTop = Math.max(best, 1.05), hbH = hbTop - 0.12;
    bx(W + 0.12, hbH, 0.07, W / 2, 0.12 + hbH / 2, -0.015, uph, 0, 0.03); // backing panel
    var padTop = hbTop - 0.03, pad0 = mTop + 0.02, cols = Math.max(6, Math.round((W + 0.1) / 0.16)), pw2 = (W + 0.1) / cols;
    for (var cc = 0; cc < cols; cc++) // vertical channel tufting
      bx(pw2 - 0.01, padTop - pad0, 0.09, W / 2 - (W + 0.1) / 2 + pw2 * (cc + 0.5), (padTop + pad0) / 2, 0.06, uph, 0, Math.min(0.045, pw2 / 2 - 0.006));
    var gl = at(W / 2, -0.06), glow = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.5, 0.45), glowMatBed());
    glow.position.set(gl[0], hbTop + 0.18, gl[1]); glow.rotation.y = head === 2 ? 0 : head === 3 ? Math.PI : head === 0 ? Math.PI / 2 : -Math.PI / 2;
    G.add(glow); // LED wash on the wall above the headboard
    target = G; // Existing nightstands, lamps and rug remain separate from either bed body.
    G.userData.bedFit = { W: W, L: L, head: at(W / 2, 0) }; // the mattress (the sofa at its foot takes its width)
    if (W >= 0.8 && best > 0.6) { // bedroom board 04: king, queen or single by the Revit mattress width
      furniturePilot.jobs.push({ target: G, body: body, bed: {
        size: [W, L, best], origin: at(W / 2, 0), yaw: [Math.PI / 2, -Math.PI / 2, 0, Math.PI][head], hand: 1
      } });
    }
    // nightstands where Revit has them beside the head (reference): cream gloss lacquer with soft
    // waterfall sides, two rounded drawers with brass teardrop pulls and an open base
    [[0, runA - 1], [runB + 1, nW - 1]].forEach(function (rg, side) {
      if (rg[1] - rg[0] < 6) return;
      var wa = Infinity, wb = -1, lb = 0;
      for (w = rg[0]; w <= rg[1]; w++) for (l = 0; l < Math.min(nL, Math.round(0.8 / CELL)); l++) { h = cell(w, l); if (h > 0.25 && h < 0.85) { wa = Math.min(wa, w); wb = Math.max(wb, w); lb = Math.max(lb, l + 1); } }
      if (wb < wa) return;
      var nx = (wa - runA) * CELL, nw = Math.min((wb - wa + 1) * CELL, 0.6), nd = Math.min(lb * CELL, 0.42);
      var cx = nx + (wb - wa + 1) * CELL / 2, lac = mt.creamLacq || mt.ceramic, brass = mt.brass || mt.metal, Hn = 0.56, z0 = 0.03, zc = z0 + nd / 2;
      nw = Math.max(nw, 0.45);
      // keep clear of the bed: its upholstered base and the runner hang ~13 cm past the mattress
      if (side === 0) cx = Math.min(cx, -0.15 - nw / 2); else cx = Math.max(cx, W + 0.15 + nw / 2);
      var stand = new THREE.Group();
      G.add(stand); target = stand;
      [-1, 1].forEach(function (sg) { bx(0.032, Hn, nd, cx + sg * (nw / 2 - 0.016), Hn / 2, zc, lac, 0, 0.015); }); // waterfall sides
      bx(nw, 0.032, nd, cx, Hn - 0.016, zc, lac, 0, 0.015); // top
      bx(nw - 0.064, 0.008, nd - 0.04, cx, Hn - 0.04 - 2 * 0.2 - 0.016, zc, lac, 0, 0.003); // shelf under the drawers
      [0, 1].forEach(function (k) {
        var yC = Hn - 0.034 - 0.1 - k * 0.205;
        bx(nw - 0.068, 0.194, nd - 0.03, cx, yC, zc - 0.01, lac, 0, 0.035); // rounded drawer front, set back between the sides
        var pp = at(cx, z0 + nd - 0.021);
        put(stand, new THREE.CylinderGeometry(0.008, 0.003, 0.075, 14), brass, pp[0], yC, pp[1]); // teardrop pull
      });
      bedStands.push(stand);
    });
    if (W > 1.3) { // carved-arc rug under the lower two thirds
      var rp = at(W / 2, L * 0.62);
      put(G, rboxGeo(wAxisU ? W + 1.4 : L * 0.9, 0.012, wAxisU ? L * 0.9 : W + 1.4, 0.004), mt.rugC, rp[0], 0.006, rp[1]).castShadow = false;
    }
    return true;
  }

  // Tables after the references: square → thin marble top on slim bronze legs with a nesting
  // wooden tray table; elongated → travertine pill on two drums; small → travertine drum.
  function pillGeo(len, wid, t) {
    var r = wid / 2, s = new THREE.Shape(), hl = len / 2 - r;
    s.moveTo(-hl, -r); s.lineTo(hl, -r); s.absarc(hl, 0, r, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(-hl, r); s.absarc(-hl, 0, r, Math.PI / 2, Math.PI * 1.5, false);
    var g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 24 });
    g.rotateX(-Math.PI / 2); g.translate(0, -t / 2, 0); return g;
  }
  function tableAt(G, mt, rect, topH, round, dining) {
    G.userData.table = { rect: rect, topH: topH, dining: !!dining };
    var cu = (rect.u0 + rect.u1) / 2, cv = (rect.v0 + rect.v1) / 2, du = rect.u1 - rect.u0, dv = rect.v1 - rect.v0;
    var longU = du >= dv, lo = Math.max(du, dv), sh = Math.min(du, dv);
    /* Table board 03 (approved 2026-12-04): the built table is a body the library table can replace
       at the same footprint and height; decor stays on top of whichever shows. */
    var T = new THREE.Group(); G.add(T);
    var tcode = dining ? (lo / sh < 1.25 ? 'NQ-TBL-006' : 'NQ-TBL-005') : lo <= 0.62 ? 'NQ-TBL-004'
      : lo / sh < 1.15 ? 'NQ-TBL-002' : round ? 'NQ-TBL-001' : 'NQ-TBL-003';
    furniturePilot.jobs.push({ target: G, body: T, box: { code: tcode, cu: cu, cv: cv, du: du, dv: dv, h: topH, yaw: longU ? 0 : Math.PI / 2 } });
    if (dining) { diningTable(T, mt, cu, cv, du, dv, topH); return; }
    var oak = mt.walnutH || mt.wood;
    if (lo <= 0.62) { // side table, catalogue NQ-FUR-005: a stone disc on a slim central pedestal
      var R = sh / 2, tt = 0.045;
      put(T, new THREE.CylinderGeometry(R, R, tt, 48), mt.calacatta || mt.travertine, cu, topH - tt / 2, cv);
      put(T, new THREE.CylinderGeometry(R * 0.32, R * 0.36, topH - tt, 32), oak, cu, (topH - tt) / 2, cv);
      return;
    }
    /* coffee table, catalogue NQ-FUR-004: a thin travertine slab (round or oval, as the piece is) on
       one broad pedestal set well in, so it reads light; the old version, a wood top on a drum 60% of
       its width, looked massive (the user, 2026-11-30) */
    var t = 0.04, tb = topH - t;
    if (round || lo / sh < 1.15) {
      put(T, new THREE.CylinderGeometry(0.5, 0.5, t, 72), mt.calacatta || mt.travertine, cu, topH - t / 2, cv).scale.set(du, 1, dv);
      put(T, new THREE.CylinderGeometry(0.5, 0.5, tb, 48), oak, cu, tb / 2, cv).scale.set(du * 0.4, 1, dv * 0.4);
    } else { // a rectangle stays a rectangle (the plan's shape), with soft corners
      put(T, rboxGeo(du, t, dv, Math.min(0.06, sh * 0.1)), mt.calacatta || mt.travertine, cu, topH - t / 2, cv);
      put(T, rboxGeo(du * 0.45, tb, dv * 0.45, 0.02), oak, cu, tb / 2, cv);
    }
    if (mt.noDecor) return; // a nesting table under another one
    // styling: two stacked books and a low ceramic bowl
    var ox = longU ? lo * 0.2 : 0, oz = longU ? 0 : lo * 0.2;
    put(G, rboxGeo(0.3, 0.03, 0.22, 0.004), mt.cream, cu - ox, topH + 0.015, cv - oz, 0.15);
    put(G, rboxGeo(0.26, 0.025, 0.19, 0.004), mt.pillowA, cu - ox, topH + 0.042, cv - oz, -0.1);
    vessel(G, 'round', mt.stone2, cu + ox, topH, cv + oz, 0.9);
    vessel(G, 'bowl', mt.ceramic, cu + ox * 0.2, topH, cv + oz * 0.2, 0.8);
  }
  /* Dining tables: a 3 cm Calacatta top with soft corners and an eased edge. Long tables stand on
     two sculpted walnut pedestals (oval, wider at the top) on thin brass plinths; square ones are
     round, on a fluted walnut drum with a brass foot. */
  function softTopGeo(len, wid, rad, t) {
    var s = new THREE.Shape(), a = len / 2 - rad, b = wid / 2 - rad;
    s.moveTo(-a, -wid / 2); s.lineTo(a, -wid / 2); s.absarc(a, -b, rad, -Math.PI / 2, 0, false);
    s.lineTo(len / 2, b); s.absarc(a, b, rad, 0, Math.PI / 2, false);
    s.lineTo(-a, wid / 2); s.absarc(-a, b, rad, Math.PI / 2, Math.PI, false);
    s.lineTo(-len / 2, -b); s.absarc(-a, -b, rad, Math.PI, Math.PI * 1.5, false);
    var g = new THREE.ExtrudeGeometry(s, { depth: t - 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3, curveSegments: 16 });
    g.rotateX(-Math.PI / 2); g.translate(0, -t / 2 + 0.006, 0); return g;
  }
  function flutedGeo(rt, rb, h, flutes) {
    var g = new THREE.CylinderGeometry(rt, rb, h, flutes * 6, 1, false), p = g.attributes.position, v = new THREE.Vector3();
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); var rr = Math.sqrt(v.x * v.x + v.z * v.z); if (rr < 1e-4) continue;
      var a = Math.atan2(v.z, v.x), f = 1 - 0.05 * Math.pow(Math.abs(Math.sin(a * flutes / 2)), 0.6);
      p.setXYZ(i, v.x * f, v.y, v.z * f);
    }
    g.computeVertexNormals(); return g;
  }
  function diningTable(G, mt, cu, cv, du, dv, topH) {
    var longU = du >= dv, lo = Math.max(du, dv), sh = Math.min(du, dv), t = 0.03;
    if (lo / sh < 1.25) { // round table on a fluted drum
      var R = Math.min(du, dv) / 2;
      put(G, new THREE.CylinderGeometry(R, R - 0.004, t, 72), mt.calacatta, cu, topH - t / 2, cv);
      put(G, new THREE.CylinderGeometry(R - 0.03, R - 0.05, 0.02, 64), mt.walnutH, cu, topH - t - 0.01, cv); // shadow underside
      put(G, flutedGeo(R * 0.34, R * 0.3, topH - t - 0.04, 20), mt.walnut, cu, 0.02 + (topH - t - 0.04) / 2, cv);
      put(G, new THREE.CylinderGeometry(R * 0.4, R * 0.42, 0.02, 48), mt.brass, cu, 0.01, cv);
      return;
    }
    var top = put(G, softTopGeo(lo, sh, Math.min(0.22, sh * 0.25), t), mt.calacatta, cu, topH - t / 2, cv);
    if (!longU) top.rotation.y = Math.PI / 2;
    put(G, rboxGeo(longU ? lo - 0.24 : sh - 0.24, 0.025, longU ? sh - 0.24 : lo - 0.24, 0.008), mt.walnutH, cu, topH - t - 0.0125, cv); // recessed walnut underframe
    var legH = topH - t - 0.025 - 0.015, pw = Math.min(0.62, sh * 0.62), pd = 0.2;
    [-1, 1].forEach(function (sd) {
      var off = sd * (lo / 2 - Math.min(0.5, lo * 0.22)), x = cu + (longU ? off : 0), z = cv + (longU ? 0 : off);
      var ped = put(G, new THREE.CylinderGeometry(0.5, 0.36, legH, 48), mt.walnut, x, 0.015 + legH / 2, z); // oval, wider at the top
      ped.scale.set(longU ? pd : pw, 1, longU ? pw : pd);
      var foot = put(G, new THREE.CylinderGeometry(0.5, 0.5, 0.015, 48), mt.brass, x, 0.0075, z);
      foot.scale.set((longU ? pd : pw) * 0.82, 1, (longU ? pw : pd) * 0.82);
    });
  }
  function buildTable(m, G, mt) {
    var topH = 0; cellsWhere(m, function (h) { if (h > topH) topH = h; return false; });
    var rect = occRect(m, function (h) { return h > topH - 0.04; }); if (!rect) return false;
    var area = ((rect.u1 - rect.u0) / CELL) * ((rect.v1 - rect.v0) / CELL);
    tableAt(G, mt, rect, mt.tableH || topH, rect.n / area < 0.86, false); // tableH: the height tablePlan gives it in a seating area
    return true;
  }
  // Curved-back upholstered dining chair (reference), oak legs, facing (fu, fv).
  var shellCache = {};
  function shellGeo(R, span, h) {
    var key = R.toFixed(3) + h.toFixed(3) + span.toFixed(2); if (shellCache[key]) return shellCache[key];
    var s = new THREE.Shape(), t = 0.05, a0 = -span, a1 = span, n = 24;
    for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; s[i ? 'lineTo' : 'moveTo'](R * Math.sin(a), R * Math.cos(a)); }
    for (i = n; i >= 0; i--) { a = a0 + (a1 - a0) * i / n; s.lineTo((R - t) * Math.sin(a), (R - t) * Math.cos(a)); }
    var g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 });
    g.rotateX(-Math.PI / 2); // arc behind the seat (−z), extruded upward
    return (shellCache[key] = g);
  }
  /* Upholstered tub chair (reference): one continuous shell wraps the back and the sides, high at
     the back and sweeping down to arm height at the front, with a rounded top edge; a thick seat
     cushion inside it, four slim splayed light-oak legs. The shell is a closed profile swept
     around the seat, so it reads as one soft padded piece. */
  var tubCache = {};
  function tubShellGeo(R, T, span, y0, hBack, hArm) {
    var key = [R, T, span, y0, hBack, hArm].map(function (x) { return x.toFixed(3); }).join(); if (tubCache[key]) return tubCache[key];
    var prof = [], k, N = 40, pos = [], idx = [];
    prof.push([R - T, 0]); // inner bottom (y relative to the bottom; the top follows the sweep)
    prof.push([R - T, -1]); // inner, up to the start of the rounded top (marker -1)
    for (k = 1; k < 8; k++) { var a = Math.PI - Math.PI * k / 8; prof.push([R - T / 2 + Math.cos(a) * T / 2, -2, Math.sin(a) * T / 2]); }
    prof.push([R, -1]); prof.push([R, 0]);
    var P = prof.length;
    for (var i = 0; i <= N; i++) {
      var t = i / N, ang = -span + 2 * span * t, f = Math.abs(ang) / span;
      var top = hArm + (hBack - hArm) * Math.pow(Math.cos(Math.min(1, f) * Math.PI / 2), 1.3);
      var sn = Math.sin(ang), cs = -Math.cos(ang);
      prof.forEach(function (q) {
        var y = q[1] === 0 ? y0 : q[1] === -1 ? top - T / 2 : top - T / 2 + q[2];
        pos.push(q[0] * sn, y, q[0] * cs);
      });
    }
    for (i = 0; i < N; i++) for (k = 0; k < P; k++) {
      var a0 = i * P + k, a1 = i * P + (k + 1) % P, b0 = a0 + P, b1 = a1 + P;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
    [0, N].forEach(function (e, ei) { // end caps
      var c = pos.length / 3, sx = 0, sy = 0, sz = 0;
      for (k = 0; k < P; k++) { sx += pos[(e * P + k) * 3]; sy += pos[(e * P + k) * 3 + 1]; sz += pos[(e * P + k) * 3 + 2]; }
      pos.push(sx / P, sy / P, sz / P);
      for (k = 0; k < P; k++) { var u = e * P + k, w2 = e * P + (k + 1) % P; if (ei) idx.push(c, u, w2); else idx.push(c, w2, u); }
    });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    return (tubCache[key] = g);
  }
  var chairLog = [], diningDbg = [], chairLegGeo; // the self-check reads each chair's local spot and facing
  function chairAt(G, mt, cu, cv, w, d, hTop, fu, fv) {
    chairLog.push({ G: G, u: cu, v: cv, fu: fu, fv: fv });
    var C0 = new THREE.Group(); C0.position.set(cu, 0, cv); C0.rotation.y = Math.atan2(fu, fv); G.add(C0);
    w = Math.min(Math.max(w, 0.39), 0.68); d = Math.min(Math.max(d, 0.36), 0.66);
    hTop = Math.min(Math.max(hTop, 0.73), 1.12);
    // the built chair is a body inside the chair's frame, so the library's dining chair can take its place (front +Z)
    var C = new THREE.Group(); C0.add(C);
    furniturePilot.jobs.push({ target: C0, body: C, chair: { w: w, d: d, h: hTop } });
    var uph = mt.chairUph || mt.chairFab || mt.cushion, leg = mt.oakLeg || mt.wood;
    var R = w / 2, T = 0.044, seat = 0.475, y0 = 0.425;
    C.scale.z = d / w;
    put(C, tubShellGeo(R, T, 1.83, y0, hTop, Math.min(0.625, hTop - 0.09)), uph, 0, 0, 0);
    // One continuous upholstered cushion with a rounded front edge and room inside the back.
    var cushionWidth = 2 * (R - T) - 0.012;
    put(C, rboxGeo(cushionWidth, seat - y0, R * 1.29, 0.022), uph, 0, (y0 + seat) / 2, R * 0.12);
    if (!chairLegGeo) chairLegGeo = new THREE.CylinderGeometry(0.013, 0.008, 1, 12);
    var legs = new THREE.InstancedMesh(chairLegGeo, leg, 4), pose = new THREE.Object3D();
    legs.castShadow = legs.receiveShadow = true;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (s2, i) {
      pose.position.set(s2[0] * cushionWidth * 0.34, (y0 + 0.01) / 2, R * (0.12 + s2[1] * 0.47));
      pose.scale.y = y0 + 0.01;
      pose.rotation.set(-s2[1] * 0.14, 0, s2[0] * 0.14);
      pose.updateMatrix();
      legs.setMatrixAt(i, pose.matrix);
    });
    C.add(legs);
    return C0;
  }
  // A single chair faces the way Revit says (its facing orientation is this frame's +u axis):
  // guessing the back from the tallest side turned some bar chairs round.
  function buildChair(m, G, mt) {
    var r = occRect(m, function () { return true; }); if (!r) return false;
    var best = -1; [0, 1, 2, 3].forEach(function (s) { var st = stripStats(m, s, 0.1, 0); if (st.maxh > best) best = st.maxh; });
    chairAt(G, mt, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2, r.v1 - r.v0, r.u1 - r.u0, best, 1, 0);
    return true;
  }
  /* chairs of two sides that meet at a corner of the table must not run into each other (116:
     the chair at each end crossed the first chair along the side, user 2026-12-05). The chairs
     at the table's short ends step back from the table, 5 cm at a time and up to 30 cm, until
     they are clear. Each chair: { u, v, w, fu, fv } in the table's frame. */
  function clearCorners(list, rect) {
    var endU = rect.u1 - rect.u0 > rect.v1 - rect.v0; // a table long along u: its short ends' chairs face along u
    function half(c) { var tw = Math.min(Math.max(c.w, 0.39), 0.68) / 2 + 0.02, td = 0.3; return c.fu ? [td, tw] : [tw, td]; }
    function hits(a, b) { var ha = half(a), hb = half(b); return Math.abs(a.u - b.u) < ha[0] + hb[0] && Math.abs(a.v - b.v) < ha[1] + hb[1]; }
    list.forEach(function (c) {
      if (endU ? !c.fu : !c.fv) return;
      for (var s = 0; s < 6 && list.some(function (o) { return o !== c && (o.fu !== c.fu || o.fv !== c.fv) && hits(c, o); }); s++) { c.u -= c.fu * 0.05; c.v -= c.fv * 0.05; c.moved = (c.moved || 0) + 0.05; }
    });
    return list;
  }
  function buildDiningSet(m, G, mt, count, dims, hasSourceChairs) {
    if (!Number.isInteger(count) || count < 2 || count > 24) return false;
    var hs = cellsWhere(m, function (h) { return h > 0.65 && h < 0.82; }).map(function (c) { return Math.round(c[2] * 50) / 50; });
    if (!hs.length) return false;
    var cnt = {}, topH = 0.75, bc = 0; hs.forEach(function (h) { cnt[h] = (cnt[h] || 0) + 1; if (cnt[h] > bc) { bc = cnt[h]; topH = h; } });
    var rect = occRect(m, function (h) { return Math.abs(h - topH) < 0.03; }); if (!rect) return false;
    /* Chairs tucked under the edge hide under the top in a height map, so the top looked larger
       (villa 4067: 3.08 x 1.48 m for a 2800 x 1200 mm table) and those chairs vanished. When the
       family name gives the size, the top is cut to it: of the two ways to cut each axis, the one
       centred nearer the family origin (a dining table's insertion point is its centre). */
    if (dims) {
      var lu = rect.u1 - rect.u0 >= rect.v1 - rect.v0, Lu = lu ? dims[0] : dims[1], Lv = lu ? dims[1] : dims[0];
      var cut = function (a0, a1, L) { if (a1 - a0 <= L + 0.04) return [a0, a1]; return Math.abs(a0 + L / 2) <= Math.abs(a1 - L / 2) ? [a0, a0 + L] : [a1 - L, a1]; };
      var cu2 = cut(rect.u0, rect.u1, Lu), cv2 = cut(rect.v0, rect.v1, Lv);
      rect = { u0: cu2[0], u1: cu2[1], v0: cv2[0], v1: cv2[1] };
    }
    var cu = (rect.u0 + rect.u1) / 2, cv = (rect.v0 + rect.v1) / 2, inTable = function (u, v) { return u > rect.u0 - 0.05 && u < rect.u1 + 0.05 && v > rect.v0 - 0.05 && v < rect.v1 + 0.05; };
    tableAt(G, mt, rect, topH, false, true);
    if (hasSourceChairs) {
      /* Revit's own chairs (count and spots as designed) become the modern upholstered chair: each
         one stays on its Revit spot, square to the table edge it sits at, as wide as its
         neighbours allow. No centrepiece: the table stays calm. */
      var spots = hasSourceChairs.map(function (s) {
        var tu = Math.max(rect.u0, Math.min(rect.u1, s.u)) - s.u, tv = Math.max(rect.v0, Math.min(rect.v1, s.v)) - s.v, fu = 0, fv = 0;
        if (tu || tv) { if (Math.abs(tu) >= Math.abs(tv)) fu = Math.sign(tu); else fv = Math.sign(tv); }
        else { // tucked in under the top: the nearest edge
          var e = [s.u - rect.u0, rect.u1 - s.u, s.v - rect.v0, rect.v1 - s.v], k = e.indexOf(Math.min.apply(null, e));
          fu = [1, -1, 0, 0][k]; fv = [0, 0, 1, -1][k];
        }
        return { u: s.u, v: s.v, fu: fu, fv: fv };
      });
      spots.forEach(function (s) {
        var gap = 1.2; spots.forEach(function (o) { if (o !== s && o.fu === s.fu && o.fv === s.fv) gap = Math.min(gap, s.fu ? Math.abs(o.v - s.v) : Math.abs(o.u - s.u)); });
        s.w = Math.min(0.54, gap - 0.08);
      });
      clearCorners(spots, rect).forEach(function (s) { chairAt(G, mt, s.u, s.v, s.w, 0.55, 0.84, s.fu, s.fv); });
      diningDbg.push({ rect: rect, sourceChairs: spots.length });
      return true;
    }
    var seen = new Uint8Array(m.nu * m.nv), comps = [];
    for (var i = 0; i < m.nu; i++) for (var j = 0; j < m.nv; j++) {
      var idx = i * m.nv + j, u = m.u0 + (i + 0.5) * CELL, v = m.v0 + (j + 0.5) * CELL;
      if (seen[idx] || m.H[idx] <= 0.05 || inTable(u, v)) continue;
      var comp = [], top = 0, q = [[i, j]]; seen[idx] = 1;
      while (q.length) {
        var c = q.pop(); comp.push(c); top = Math.max(top, m.H[c[0] * m.nv + c[1]]);
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
          var a = c[0] + dd[0], b = c[1] + dd[1], k = a * m.nv + b;
          if (a < 0 || b < 0 || a >= m.nu || b >= m.nv || seen[k] || m.H[k] <= 0.05) return;
          if (inTable(m.u0 + (a + 0.5) * CELL, m.v0 + (b + 0.5) * CELL)) return;
          seen[k] = 1; q.push([a, b]);
        });
      }
      if (comp.length * CELL * CELL < 0.06) continue;
      comps.push({ cells: comp, top: top });
    }
    /* Chairs of a dining family. Neighbouring chairs merge into one patch of the height map, so
       each patch is split into its share of chairs: the family name gives the total ("8 Chairs"),
       else one chair per ~0.6 m along the table. A patch's side is the table edge it lies
       beyond; its chairs are spread along that edge and face it squarely, like at a real table
       (facing the table centre turned the chairs near the ends sideways). */
    var sides = comps.map(function (cp) {
      var su = 0, sv = 0; cp.cells.forEach(function (c) { su += m.u0 + (c[0] + 0.5) * CELL; sv += m.v0 + (c[1] + 0.5) * CELL; });
      su /= cp.cells.length; sv /= cp.cells.length;
      var out = [rect.u0 - su, su - rect.u1, rect.v0 - sv, sv - rect.v1], sd = out.indexOf(Math.max.apply(null, out)); // 0: -u, 1: +u, 2: -v, 3: +v
      var al = sd < 2 ? function (c) { return m.v0 + (c[1] + 0.5) * CELL; } : function (c) { return m.u0 + (c[0] + 0.5) * CELL; };
      var ac = sd < 2 ? function (c) { return m.u0 + (c[0] + 0.5) * CELL; } : function (c) { return m.v0 + (c[1] + 0.5) * CELL; };
      var lo = Infinity, hi = -Infinity, cross = 0; cp.cells.forEach(function (c) { lo = Math.min(lo, al(c)); hi = Math.max(hi, al(c)); cross += ac(c); });
      return { cp: cp, sd: sd, lo: lo - CELL / 2, hi: hi + CELL / 2, cross: cross / cp.cells.length, len: hi - lo + CELL, n: 0 };
    });
    diningDbg.push({ rect: rect, m: { u0: m.u0, v0: m.v0, nu: m.nu, nv: m.nv }, sides: sides.map(function (sp) { return { sd: sp.sd, lo: +sp.lo.toFixed(2), hi: +sp.hi.toFixed(2), cross: +sp.cross.toFixed(2), cells: sp.cp.cells.length }; }) });
    if (!sides.length || sides.length > count) return false;
    sides.forEach(function (sp) { sp.n = 1; }); // every patch holds at least one chair
    for (var extra = count - sides.length; extra > 0; extra--) { // the rest go where a chair has the most room
      var pick = null; sides.forEach(function (sp) { if (!pick || sp.len / (sp.n + 1) > pick.len / (pick.n + 1)) pick = sp; }); if (!pick) break; pick.n++;
    }
    var placed = [];
    sides.forEach(function (sp) {
      var fu = [1, -1, 0, 0][sp.sd], fv = [0, 0, 1, -1][sp.sd], step = sp.len / sp.n;
      for (var k = 0; k < sp.n; k++) {
        var a = sp.lo + step * (k + 0.5), u = sp.sd < 2 ? sp.cross : a, v = sp.sd < 2 ? a : sp.cross;
        placed.push({ u: u - fu * 0.05, v: v - fv * 0.05, w: Math.min(step, 0.58), top: sp.cp.top, fu: fu, fv: fv });
      }
    });
    clearCorners(placed, rect);
    placed.forEach(function (c) { chairAt(G, mt, c.u, c.v, c.w, 0.55, c.top, c.fu, c.fv); });
    // centrepiece: a travertine tray with three vases of different heights and two brass candlesticks
    var lu = rect.u1 - rect.u0 >= rect.v1 - rect.v0, trayL = Math.min(1.0, Math.max(rect.u1 - rect.u0, rect.v1 - rect.v0) * 0.4);
    put(G, rboxGeo(lu ? trayL : 0.32, 0.02, lu ? 0.32 : trayL, 0.006), mt.walnutH || mt.travertine, cu, topH + 0.01, cv);
    var at = function (k) { return lu ? [cu + k, cv] : [cu, cv + k]; };
    var p1 = at(-trayL * 0.25), p2 = at(0.02), p3 = at(trayL * 0.28), p4 = at(-trayL * 0.62), p5 = at(trayL * 0.62);
    vessel(G, 'tall', mt.sage || mt.ceramic, p1[0], topH + 0.02, p1[1]);
    vessel(G, 'round', mt.ink || mt.stone2, p2[0], topH + 0.02, p2[1], 0.85);
    vessel(G, 'bowl', mt.ceramic, p3[0], topH + 0.02, p3[1], 1.0);
    if (mt.lemon) { var lg2 = new THREE.SphereGeometry(0.036, 16, 12); [[0, 0], [0.05, 0.02], [-0.045, 0.03], [0.01, -0.05]].forEach(function (o, k) { var l = put(G, lg2, mt.lemon, p3[0] + o[0], topH + 0.088 + (k ? 0 : 0.028), p3[1] + o[1]); l.scale.set(1, 0.85, 1.15); }); }
    [p4, p5].forEach(function (q) { vessel(G, 'candle', mt.brass, q[0], topH, q[1]); put(G, new THREE.CylinderGeometry(0.011, 0.011, 0.12, 12), mt.candle, q[0], topH + 0.24, q[1]); });
    return true;
  }

  // TV wall: with a wall behind the unit the TV hangs on the wall itself (no feature panel: the
  // user wants the plain wall) over a floating walnut console with drawer seams; without a wall,
  // the TV stands on the console.
  function buildTV(m, G, mt, back) {
    var r = occRect(m, function () { return true; }); if (!r) return false;
    var s = back, along2 = along(r, s), a0 = along2[0], a1 = along2[1], len = a1 - a0, dep = s < 2 ? r.u1 - r.u0 : r.v1 - r.v0;
    dep = Math.min(Math.max(dep, 0.38), 0.46);
    function box(off, depth, h, y, w, mat) {
      var fr = sideRect(r, s, off, depth, (a0 + a1) / 2 - w / 2, (a0 + a1) / 2 + w / 2);
      return put(G, rboxGeo(fr.du, h, fr.dv, Math.min(0.01, h / 2)), mat, fr.u, y, fr.v);
    }
    var cons = len;
    if (back >= 0 && back <= 3 && G.userData.wall) {
      var tvW = Math.min(1.65, len * 0.72);
      box(0, 0.035, tvW * 9 / 16, 1.3, tvW, mt.tv); // flat on the wall, its centre at 1.3 m (eye level seated)
      cons = Math.min(len, tvW + 0.6); a0 = (a0 + a1) / 2 - cons / 2; a1 = a0 + cons; // console 30 cm past the TV each side
    } else {
      tvW = Math.min(1.45, len * 0.65);
      box(0.06, 0.04, tvW * 9 / 16, 0.53 + tvW * 9 / 32, tvW, mt.tv);
      box(0.04, 0.18, 0.018, 0.489, tvW * 0.32, mt.plinth);
      box(0.07, 0.035, 0.041, 0.51, 0.08, mt.plinth);
      box(0.04, dep - 0.08, 0.18, 0.09, cons - 0.05, mt.plinth);
    }
    box(0, dep - 0.021, 0.3, 0.33, cons, mt.wood);
    len = cons;
    var nd = Math.max(2, Math.round(len / 0.6)), dw = len / nd;
    for (var k = 0; k < nd; k++) {
      var x = a0 + dw * (k + 0.5), panel = sideRect(r, s, dep - 0.02, 0.02, x - dw / 2 + 0.003, x + dw / 2 - 0.003);
      put(G, rboxGeo(panel.du, 0.268, panel.dv, 0.002), mt.wood, panel.u, 0.326, panel.v);
    }
    // two ceramic vases on the console
    [0.22, 0.32].forEach(function (f, i) {
      var fr = sideRect(r, s, dep * 0.5, 0.01, a1 - len * f, a1 - len * f + 0.01), vh = i ? 0.26 : 0.36;
      put(G, new THREE.CylinderGeometry(0.05, 0.075, vh, 24), mt.ceramic, fr.u, 0.48 + vh / 2, fr.v);
    });
    return true;
  }

  /* NITAQ furniture catalogue V2 (Desktop/NITAQ_Furniture_Catalogue_V2.pdf), the pieces the viewer
     had no modern look for. Each keeps the footprint, height and orientation of the Revit piece; the
     catalogue gives the design and finishes:
       console    NQ-FUR-006  slim slab on two paired supports; walnut and travertine
       sideboard  NQ-FUR-018  closed walnut body, front in three bands, recessed base
       media      NQ-FUR-011  low closed walnut storage, recessed plinth
       bench      NQ-FUR-022  upholstered boucle seat on slim walnut legs
     On by default since the user approved the look (2026-11-30, in the house's honey oak); ?cat=off compares. */
  var CAT_ON = !/[?&]cat=off(&|$)/.test(location.search), CASE_KINDS = { console: 1, sideboard: 1, media: 1, bench: 1 }, caseFronts = null;
  /* The back of a case is the long side with a wall right behind it (nearest within 40 cm); with no
     wall it is -1: a sideboard or media unit stands against a wall; a console (slab on two supports, the
     same from both sides) may stand free, behind a sofa or on a rug (villa 4006 upstairs), and so may a
     bench. With all4, every side is tried (a square nightstand). */
  function caseBack(m, O, A, Cv, all4) {
    if (!caseFronts) { caseFronts = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) caseFronts.push(o); }); }); }
    var r = occRect(m, function () { return true; }), longU = (r.u1 - r.u0) >= (r.v1 - r.v0), sides = all4 ? [[0, -1, 0], [1, 1, 0], [2, 0, -1], [3, 0, 1]] : longU ? [[2, 0, -1], [3, 0, 1]] : [[0, -1, 0], [1, 1, 0]];
    var best = 0.4, back = -1, rc = new THREE.Raycaster();
    sides.forEach(function (sd) {
      var cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2, half = sd[1] ? (r.u1 - r.u0) / 2 : (r.v1 - r.v0) / 2;
      var o = O.clone().addScaledVector(A, cu).addScaledVector(Cv, cv); o.y = m.base + 1.2;
      rc.set(o, A.clone().multiplyScalar(sd[1]).addScaledVector(Cv, sd[2])); rc.near = 0; rc.far = half + 0.4;
      var hit = rc.intersectObjects(caseFronts, false)[0];
      if (hit && hit.distance - half < best) { best = hit.distance - half; back = sd[0]; }
    });
    return back;
  }
  function caseKind(m, room) {
    var r = occRect(m, function () { return true; }); if (!r) return '';
    var du = r.u1 - r.u0, dv = r.v1 - r.v0, lo = Math.max(du, dv), sh = Math.min(du, dv), top = 0, cnt = 0, flat = 0;
    cellsWhere(m, function (h) { if (h > top) top = h; return false; });
    cellsWhere(m, function (h) { cnt++; if (Math.abs(h - top) < 0.04) flat++; return false; });
    if (!cnt || flat / cnt < 0.6) return ''; // a case has one flat top
    var closed = m.closed || 0;
    // a desk (72-77 cm, open below) stays as Revit drew it; a console or sideboard stands a little higher
    if (top >= 0.77 && top <= 0.95 && sh >= 0.25 && sh < 0.48 && lo >= 0.8 && lo / sh >= 2.2) return 'console';
    if (top >= 0.77 && top <= 0.95 && sh >= 0.4 && sh <= 0.7 && lo >= 1.0 && closed >= 0.6) return 'sideboard';
    if (top >= 0.35 && top <= 0.6 && sh >= 0.3 && sh <= 0.6 && lo > 1.6 && lo / sh > 2.6 && closed >= 0.6) return 'media';
    if (room === 'bedroom' && top >= 0.38 && top <= 0.52 && sh >= 0.3 && sh <= 0.6 && lo >= 0.8 && lo <= 1.6 && lo / sh >= 2) return 'bench';
    return '';
  }
  // how much of a piece's outline is closed down to the floor: vertical face area over perimeter x height
  function closedness(tris, m) {
    var r = occRect(m, function () { return true; }); if (!r) return 0;
    var top = 0; cellsWhere(m, function (h) { if (h > top) top = h; return false; });
    var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), area = 0;
    for (var i = 0; i < tris.length; i += 9) {
      a.fromArray(tris, i); b.fromArray(tris, i + 3); c.fromArray(tris, i + 6);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); var l = n.length(); if (l < 1e-9) continue;
      if (Math.abs(n.y / l) < 0.2) area += l / 2;
    }
    // a closed box reads about 1 (more with inner panels), a desk or table on legs well under half
    return area / Math.max(0.01, 2 * ((r.u1 - r.u0) + (r.v1 - r.v0)) * top);
  }
  function buildCase(m, G, mt, kind, back) {
    var r = occRect(m, function () { return true; }); if (!r) return false;
    var top = 0; cellsWhere(m, function (h) { if (h > top) top = h; return false; });
    var s = back, al = along(r, s), a0 = al[0], a1 = al[1], len = a1 - a0, dep = s < 2 ? r.u1 - r.u0 : r.v1 - r.v0, mid = (a0 + a1) / 2;
    var walnut = mt.walnut || mt.wood, dark = mt.plinth, groove = mt.groove || (mt.groove = rmat("groove", 0.1, "#3B3026", 0.9));
    function box(off, depth, h, y, w, mat, rad, at) {
      var fr = sideRect(r, s, off, depth, (at == null ? mid : at) - w / 2, (at == null ? mid : at) + w / 2);
      return put(G, rboxGeo(fr.du, h, fr.dv, rad == null ? Math.min(0.012, h / 2) : rad), mat, fr.u, y, fr.v);
    }
    function decor(y, atA, atB) { // a tall vase and a round one, set back from the front
      var p = sideRect(r, s, dep * 0.45, 0.01, atA, atA + 0.01), q = sideRect(r, s, dep * 0.5, 0.01, atB, atB + 0.01);
      vessel(G, 'tall', mt.ceramic, p.u, y, p.v, 1.1); vessel(G, 'round', mt.stone2 || mt.ceramic, q.u, y, q.v, 0.8);
    }
    if (kind === 'console') {
      box(0, dep, 0.04, top - 0.02, len, mt.travertine, 0.012);
      var sw = Math.min(0.14, len * 0.1), inset = Math.max(0.12, len * 0.16);
      [a0 + inset, a1 - inset].forEach(function (at) { box(dep * 0.15, dep * 0.7, top - 0.04, (top - 0.04) / 2, sw, walnut, 0.03, at); });
      decor(top, a1 - len * 0.22, a1 - len * 0.34);
      return true;
    }
    if (kind === 'sideboard' || kind === 'media') {
      var ph = kind === 'media' ? 0.06 : 0.08, bh = top - ph;
      box(0.04, Math.max(0.1, dep - 0.08), ph, ph / 2, Math.max(0.2, len - 0.08), dark, 0.004); // recessed base
      box(0, dep, bh, ph + bh / 2, len, walnut, 0.02);
      [1, 2].forEach(function (k) { // the front in three bands
        var y = ph + bh * k / 3, fr = sideRect(r, s, dep - 0.002, 0.006, a0 + 0.03, a1 - 0.03);
        put(G, new THREE.BoxGeometry(fr.du, 0.006, fr.dv), groove, fr.u, y, fr.v);
      });
      if (kind === 'sideboard') decor(top, a1 - len * 0.2, a1 - len * 0.32);
      else decor(top, a0 + len * 0.12, a0 + len * 0.2);
      return true;
    }
    if (kind === 'bench') {
      var ch = 0.16;
      box(0, dep, ch, top - ch / 2, len, mt.boucle || mt.cushion, 0.05);
      var lg = new THREE.CylinderGeometry(0.018, 0.016, top - ch, 14);
      [[a0 + 0.08, 0.08], [a1 - 0.08, 0.08], [a0 + 0.08, dep - 0.08], [a1 - 0.08, dep - 0.08]].forEach(function (p) {
        var fr = sideRect(r, s, p[1] - 0.01, 0.02, p[0] - 0.01, p[0] + 0.01);
        put(G, lg, walnut, fr.u, (top - ch) / 2, fr.v);
      });
      return true;
    }
    return false;
  }

  /* A small table Revit draws beside a bed (villa 4067: "Furniture_Table_Coffee_2 .4" each side of
     the beds) becomes the bed's nightstand, the same piece buildBed makes when the nightstands are
     part of the bed family: cream gloss lacquer, waterfall sides, two rounded drawers with brass
     teardrop pulls, an open base. It keeps the Revit footprint; its back is the wall behind it. */
  function buildNightstand(m, G, mt, back, H) {
    var r = occRect(m, function () { return true; }); if (!r) return false;
    var s = back, al = along(r, s), mid = (al[0] + al[1]) / 2, nw = Math.min(al[1] - al[0], 0.6), nd = Math.min(s < 2 ? r.u1 - r.u0 : r.v1 - r.v0, 0.45);
    var lac = mt.creamLacq || mt.ceramic, brass = mt.brass || mt.metal, G0 = G;
    // the built nightstand is a body the library's NQ-TBL-007 can replace, its back to the wall
    G = new THREE.Group(); G0.add(G);
    furniturePilot.jobs.push({ target: G0, body: G, box: { code: 'NQ-TBL-007', cu: (r.u0 + r.u1) / 2, cv: (r.v0 + r.v1) / 2, du: r.u1 - r.u0, dv: r.v1 - r.v0, h: H, yaw: [Math.PI / 2, -Math.PI / 2, 0, Math.PI][s] } });
    function bx(off, depth, h, y, a, w, rad) { var fr = sideRect(r, s, off, depth, a - w / 2, a + w / 2); return put(G, rboxGeo(fr.du, h, fr.dv, rad), lac, fr.u, y, fr.v); }
    [-1, 1].forEach(function (sg) { bx(0, nd, H, H / 2, mid + sg * (nw / 2 - 0.016), 0.032, 0.015); }); // waterfall sides
    bx(0, nd, 0.032, H - 0.016, mid, nw, 0.015); // top
    bx(0.02, nd - 0.04, 0.008, H - 0.04 - 0.4 - 0.016, mid, nw - 0.064, 0.003); // shelf under the drawers
    [0, 1].forEach(function (k) {
      var y = H - 0.034 - 0.1 - k * 0.205;
      bx(0.01, nd - 0.03, 0.194, y, mid, nw - 0.068, 0.035); // rounded drawer front, set back between the sides
      var pp = sideRect(r, s, nd - 0.025, 0.01, mid - 0.005, mid + 0.005);
      put(G, new THREE.CylinderGeometry(0.008, 0.003, 0.075, 14), brass, pp.u, y, pp.v); // teardrop pull
    });
    return true;
  }
  /* Coffee and side tables in a seating area keep their footprint but take a seating height: Revit
     nesting sets come at 50-75 cm (villa 4006 living: 1.17 m round at 75 cm), which read as a dining
     table in the middle of the sofas. Tables whose footprints overlap are one nesting set: the largest,
     not the tallest (Revit heights vary), becomes the coffee table (42 cm, 55 for a side table), each next one 6 cm lower so it
     slides under. A single small table beside a bed is its nightstand. */
  function tablePlan() {
    var tabs = (D.furniture || []).filter(function (f) { return Array.isArray(f.bb) && redressKind(f) === 'table'; });
    var beds = (D.furniture || []).filter(function (f) { return Array.isArray(f.bb) && redressKind(f) === 'bed'; });
    function ov(a, b, g) { return a[0] < b[3] + g && b[0] < a[3] + g && a[1] < b[4] + g && b[1] < a[4] + g && Math.abs(a[2] - b[2]) < 0.3; }
    function hOf(f) { return f.bb[5] - f.bb[2]; }
    function lo(f) { return Math.max(f.bb[3] - f.bb[0], f.bb[4] - f.bb[1]); }
    var out = {}, seen = {};
    tabs.forEach(function (t0) {
      if (seen[t0.id]) return;
      var cl = [t0], k = 0; seen[t0.id] = 1;
      while (k < cl.length) { var a = cl[k++]; tabs.forEach(function (u) { if (!seen[u.id] && ov(a.bb, u.bb, -0.02)) { seen[u.id] = 1; cl.push(u); } }); }
      cl.sort(function (p, q) { return lo(q) - lo(p) || hOf(q) - hOf(p); }); // the largest is the top of the set (villa 4067: the 1.2 m one over two of 0.88)
      cl.forEach(function (f, i) {
        var h = hOf(f);
        if (cl.length === 1 && lo(f) <= 0.75 && h >= 0.3 && h <= 0.75 && beds.some(function (b) { return ov(f.bb, b.bb, 0.45); })) { out[f.id] = { night: true, h: Math.min(Math.max(h, 0.5), 0.6) }; return; }
        out[f.id] = { h: i ? out[cl[i - 1].id].h - 0.06 : Math.min(h, lo(f) > 0.62 ? 0.42 : 0.55), nested: i > 0, set: cl.length > 1 }; // a nesting set is a coffee table wherever it stands
      });
    });
    return out;
  }

  // Potted olive tree (reference) from the plant's bounding box: textured stone planter, a few
  // slender trunks and a canopy of instanced leaves (one draw call per tree).
  var leafGeo = null;
  var broadleafGeo = null, twigGeo = null;
  function pottedPlantStyle(f) {
    var name = (f.name || '').replace(/[_-]+/g, ' ');
    var b = f.bb;
    if (f.kind != null || !Array.isArray(b) || b.length !== 6 || !b.every(Number.isFinite)) return '';
    var w = b[3] - b[0], d = b[4] - b[1], h = b[5] - b[2];
    if (Math.min(w, d) < 0.25 || Math.max(w, d) > 1.6 || h < 0.5 || h > 1.65) return '';
    if (/\bvase with rubber plant\b/i.test(name) && Math.max(w, d) <= 0.9) return 'rubber';
    if (/\bfoliage ceramic vase\b/i.test(name)) return 'ceramic';
    if (/\bcyclant leaves glass vase\b/i.test(name)) return 'glass';
    return '';
  }
  function buildPottedPlant(f, mt, style) {
    var b = f.bb, w = b[3] - b[0], d = b[4] - b[1], h = b[5] - b[2];
    var center = P((b[0] + b[3]) / 2, (b[1] + b[4]) / 2), G = new THREE.Group();
    G.position.set(center.x, b[2], center.z);
    var rubber = style === 'rubber', glass = style === 'glass';
    var radius = Math.min(w, d) * (rubber ? 0.28 : 0.19), potHeight = h * (rubber ? 0.29 : 0.37);
    var pot = put(G, new THREE.CylinderGeometry(radius, radius * (glass ? 0.78 : 0.82), potHeight, 24, 1, glass),
      glass ? glassMat : mt.planter, 0, potHeight / 2, 0);
    if (glass) pot.castShadow = false;
    else put(G, new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 0.012, 24), mt.soil, 0, potHeight, 0);
    var stemHeight = h * 0.62;
    put(G, new THREE.CylinderGeometry(0.004, 0.009, stemHeight, 7), mt.trunk, 0, potHeight + stemHeight / 2, 0);
    broadleafGeo = broadleafGeo || new THREE.SphereGeometry(1, 10, 6);
    var leaves = new THREE.InstancedMesh(broadleafGeo, mt.leaf, rubber ? 22 : glass ? 14 : 40), pose = new THREE.Object3D(), color = new THREE.Color();
    twigGeo = twigGeo || new THREE.CylinderGeometry(0.002, 0.003, 1, 5);
    var stems = new THREE.InstancedMesh(twigGeo, mt.trunk, leaves.count);
    var stemPose = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), branch = new THREE.Vector3();
    for (var i = 0; i < leaves.count; i++) {
      var angle = i * 2.39996, t = i / (leaves.count - 1), spread = 1 - t * 0.55;
      var reach = (rubber ? 0.18 : 0.31) * spread;
      pose.position.set(Math.sin(angle) * w * reach, h * (0.42 + 0.5 * t) + (i % 2) * h * 0.03, Math.cos(angle) * d * reach);
      pose.rotation.set(-0.22 - 0.3 * t, angle, 0, 'YXZ');
      pose.scale.set(radius * (glass ? 0.67 : 0.49) * spread, 0.005, radius * 0.95 * spread);
      pose.updateMatrix();
      leaves.setMatrixAt(i, pose.matrix);
      // deep glossy green, a little lighter on the young leaves at the top (the lime of 0.33/0.26 read as plastic)
      leaves.setColorAt(i, color.setHSL(0.3 + i % 3 * 0.01, 0.34, (rubber ? 0.07 : 0.1) + t * 0.04 + i % 4 * 0.008));
      branch.copy(pose.position);
      branch.y = Math.min(h * 0.065, pose.position.y - potHeight);
      stemPose.position.copy(pose.position).addScaledVector(branch, -0.5);
      stemPose.scale.y = branch.length();
      stemPose.quaternion.setFromUnitVectors(up, branch.normalize());
      stemPose.updateMatrix();
      stems.setMatrixAt(i, stemPose.matrix);
      stems.setColorAt(i, color.setHSL(0.22, 0.3, 0.12)); // leaf stalks green-brown, not pale bark
    }
    leaves.castShadow = true;
    G.add(stems, leaves);
    return G;
  }
  var POT_OLIVE = typeof location === 'undefined' || !/[?&](?:potOlive|ceramicOlive)=0(&|$)/.test(location.search); // every named pot carries the olive (the broad flat leaves read cartoonish; the owner, 2026-12-18)
  function buildPlant(f, mt, deep) { // deep: a deeper olive green (an indoor pot in a bright room read white)
    var bb = f.bb; if (!bb) return null;
    var w = bb[3] - bb[0], d = bb[4] - bb[1], H = Math.max(0.6, bb[5] - bb[2]), G = new THREE.Group(), rnd = rng(f.id % 2147483646 || 7);
    var c = P((bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2); G.position.set(c.x, bb[2], c.z);
    var R = Math.min(Math.max(Math.min(w, d) * 0.38, 0.17), 0.3), ph = Math.min(0.55, Math.max(0.32, H * 0.3));
    var prof = []; for (var i = 0; i <= 12; i++) { var t = i / 12; prof.push(new THREE.Vector2(R * (0.72 + 0.32 * Math.sin(Math.PI * (0.15 + t * 0.75))), t * ph)); }
    put(G, new THREE.LatheGeometry(prof, 36), mt.planter, 0, 0, 0);
    put(G, new THREE.CylinderGeometry(R * 0.85, R * 0.85, 0.02, 30), mt.soil, 0, ph - 0.03, 0);
    var tall = H > 1.0, crown = tall ? ph + (H - ph) * 0.62 : ph + (H - ph) * 0.5;
    var nTr = tall ? 3 : 0, tips = [];
    for (i = 0; i < nTr; i++) {
      var ang = i * 2.1 + rnd(), lean = 0.08 + rnd() * 0.1, len = crown - ph + 0.05;
      var tr = put(G, new THREE.CylinderGeometry(0.008, 0.016, len, 8), mt.trunk, Math.sin(ang) * lean * len / 2, ph + len / 2, Math.cos(ang) * lean * len / 2);
      tr.rotation.set(Math.cos(ang) * lean, 0, -Math.sin(ang) * lean);
      tips.push(new THREE.Vector3(Math.sin(ang) * lean * len, ph + len, Math.cos(ang) * lean * len));
    }
    if (!tips.length) tips.push(new THREE.Vector3(0, crown, 0));
    // phones (the furniture library's LOD1 test): an 8-triangle leaf, 54k -> 9k triangles a tree; desktops keep the fuller leaf
    if (!leafGeo) { leafGeo = PILOT_LOD1 ? new THREE.SphereGeometry(1, 4, 2) : new THREE.SphereGeometry(1, 6, 4); leafGeo.scale(0.008, 0.0025, 0.032); leafGeo.translate(0, 0, 0.03); }
    // foliage in clumps at the ends of twigs, as an olive grows: silvery grey-green, denser outside
    var spread = Math.min(Math.max(Math.min(w, d) * 0.45, 0.25), 0.55), canopyH = tall ? (H - crown) + 0.25 : (H - ph) * 0.7;
    var nClump = tall ? 16 : 9, per = tall ? 70 : 60, n = nClump * per, leaves = new THREE.InstancedMesh(leafGeo, mt.leaf, n), M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(), k2 = 0;
    for (var cI = 0; cI < nClump; cI++) {
      var tip = tips[cI % tips.length], u = rnd() * Math.PI * 2, rr = (0.35 + 0.65 * Math.sqrt(rnd())) * spread, yy = (rnd() - 0.3) * canopyH;
      var cc = new THREE.Vector3(tip.x + Math.cos(u) * rr, tip.y + yy, tip.z + Math.sin(u) * rr);
      var tw = new THREE.Vector3().subVectors(cc, tip), tl = tw.length(); // a twig from the trunk top to the clump
      var twig = put(G, new THREE.CylinderGeometry(0.0025, 0.005, tl, 5), mt.trunk, (tip.x + cc.x) / 2, (tip.y + cc.y) / 2, (tip.z + cc.z) / 2);
      twig.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tw.normalize()); twig.castShadow = false;
      var cr = 0.08 + rnd() * 0.06;
      for (var l = 0; l < per; l++) {
        var a1 = rnd() * Math.PI * 2, a2 = Math.acos(2 * rnd() - 1), rad = cr * Math.cbrt(rnd());
        var lp = new THREE.Vector3(cc.x + Math.sin(a2) * Math.cos(a1) * rad, cc.y + Math.cos(a2) * rad * 0.7, cc.z + Math.sin(a2) * Math.sin(a1) * rad);
        e.set(-0.6 - rnd() * 0.8, a1 + (rnd() - 0.5), (rnd() - 0.5) * 0.8); q.setFromEuler(e);
        M4.compose(lp, q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + rnd() * 0.5));
        leaves.setMatrixAt(k2, M4); leaves.setColorAt(k2, deep ? col.setHSL(0.2 + rnd() * 0.05, 0.22 + rnd() * 0.12, 0.15 + rnd() * 0.09) : col.setHSL(0.19 + rnd() * 0.06, 0.14 + rnd() * 0.12, 0.3 + rnd() * 0.16)); k2++;
      }
    }
    leaves.castShadow = true; G.add(leaves);
    return G;
  }

  function diningChairCount(name) {
    var match = /\b(\d{1,2})\s+(?:chairs?|seats?)\b/i.exec((name || '').replace(/[_-]+/g, ' '));
    return match ? +match[1] : 0;
  }
  function keepsRevitChair(f) {
    var name = (f.name || '').replace(/[_-]+/g, ' ');
    if (f.kind != null) return f.kind === 'chair';
    return !(/\btable\b/i.test(name) && diningChairCount(name)) && !/\b(?:dining table|dining set|tavolo da pranzo|\d+ chairs?)\b/i.test(name) &&
      /\b(?:chair|sedia|katakana|bar stool|barstool)s?\b|كرسي|كراسي/i.test(name);
  }
  function keepsRevitDesk(f) {
    return f.kind === 'desk' || /\b(?:desk|scrivania|bureau|(?:dressing|vanity|study|office) table)s?\b|مكتب|تسريحة/i
      .test((f.name || '').replace(/[_-]+/g, ' '));
  }
  function revitChairFinish(b) {
    var look = lookOf(b), kind = nameKind(look);
    if (kind === 'wood') return 'wood';
    if (kind === 'fabric' || (look && /^fab\d+$/i.test(look.name || ''))) return 'fabric';
    return kind ? '' : (proposal(b).kind === 'wood' ? 'wood' : 'fabric');
  }
  function revitChairMaterial(b) {
    var finish = revitChairFinish(b);
    if (finish === 'wood') return woodMaterial(true);
    if (finish === 'fabric') return rmat('chairFabric', 0.85, '#DCD2C3', 0.95, 'fabric', 0.1);
    return lookMaterial(b, true);
  }
  function redressKind(f) {
    if (keepsRevitChair(f) || keepsRevitDesk(f)) return '';
    if (f.kind != null) return /^(plant|tv|bed|dining|chair|table|seat)$/.test(f.kind) ? f.kind : '';
    var n = (f.name || '').replace(/[_-]+/g, ' ').toLowerCase();
    if (/\b(?:chair rail|chair lift|bed frame component|flower bed|plant room|table lamp|tablecloth|vase|planter|(?:table|tv|bed|chair) (?:cover|mount|bracket)|bamboo (?:floor|panel|screen)|bunk bed|loft bed|sofa bed)\b/.test(n)) return '';
    if (/\b(?:plant|foliage|ficus|olive tree|bamboo plant)s?\b|نبات|شجرة/i.test(n)) return 'plant';
    if (/entertainment|tv unit/.test(n)) return 'tv';
    if (/\bbed\s*side\b/.test(n)) return 'table';
    if (/\b(?:bed|letto)s?\b/.test(n)) return 'bed';
    if (/dining table|chairs\)|tavolo da pranzo/.test(n) || (/\btable\b/.test(n) && diningChairCount(n))) return 'dining';
    if (/chair|sedia|katakana/.test(n)) return 'chair';
    if (/table|tavol|coffee/.test(n)) return 'table';
    if (/\b(?:sofa|couch|divano|poltrona|armchair|sectional|blocks corner)s?\b|كنب|أريكة|اريكة/.test(n)) return 'seat';
    return '';
  }
  /* ---------- Furniture from the floor plan ----------
     Revit furniture names and blocks are unreliable (villa 4006: a "6 Seats" family with 12
     chairs; dated tall chairs; sofas missing from the export). A room the plan describes well is
     furnished from the plan itself: its outline, doors, windows and the tall pieces that stay
     (wardrobes, shelving) decide where each piece goes, and the builders that redress Revit pieces
     draw it from a height map made here, so both routes look the same. A room the plan says too
     little about (an open area that is only a label, too small, no solid wall for the bed, no
     seating run) keeps its Revit furniture, redressed as before. ?plan=off compares. */
  // Off by default (2026-11-30): furnishing a room from its walls ignored the layout the architect drew in the plan; the
  // user wants every piece where the plan puts it. Kept for study only: ?plan=on.
  var planOff = new URLSearchParams(location.search).get('plan') !== 'on';
  var planRooms = [], planReplacedIds = new Set(), planSkipped = [], planSkippedF = [];
  var PLAN_TALL = 1.6; // pieces this tall stay where Revit put them and are worked around
  function rectHit(a, b, tol) { return Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > tol && Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0) > tol; }
  // A band along side s of R (0 u-min, 1 u-max, 2 v-min, 3 v-max): a0..a1 along it, d0..d1 in from it.
  function bandRect(R, s, a0, a1, d0, d1) {
    if (s === 0) return { u0: R.u0 + d0, u1: R.u0 + d1, v0: a0, v1: a1 };
    if (s === 1) return { u0: R.u1 - d1, u1: R.u1 - d0, v0: a0, v1: a1 };
    if (s === 2) return { u0: a0, u1: a1, v0: R.v0 + d0, v1: R.v0 + d1 };
    return { u0: a0, u1: a1, v0: R.v1 - d1, v1: R.v1 - d0 };
  }
  function alongDepth(R, s, u, v) { return [s < 2 ? v : u, s === 0 ? u - R.u0 : s === 1 ? R.u1 - u : s === 2 ? v - R.v0 : R.v1 - v]; }
  // Wall and door-leaf outlines of each level cut at two heights, once: [x1, z1, x2, z2, ...].
  var planCuts = null;
  function planSections(lvY) {
    if (planCuts) return planCuts;
    scene.updateMatrixWorld(true);
    var walls = [], glass = [], leaves = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) (o.material.transparent ? glass : walls).push(o); }); });
    if (meshGroups.leaf) meshGroups.leaf.traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) leaves.push(o); });
    var fixed = planFixedMeshes(); // casework exported without an element (open shelving, built-ins) and kitchen pieces stay where they are
    planCuts = lvY.map(function (y) { return { low: [], mid: [], leaf: [], glass: [], fix: [], fixKey: [], y: y }; });
    planCuts.fixed = fixed;
    function cut(list, key, hRel) {
      list.forEach(function (o, mi) {
        var g = o.geometry, p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
        for (var t = 0; t < n; t += 3) {
          a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
          var lo = Math.min(a.y, b.y, c.y), hi = Math.max(a.y, b.y, c.y);
          planCuts.forEach(function (L) {
            var h = L.y + hRel; if (lo > h || hi < h || hi - lo < 1e-4) return;
            var pts = [];
            [[a, b], [b, c], [c, a]].forEach(function (e) { var d0 = e[0].y - h, d1 = e[1].y - h; if ((d0 < 0) !== (d1 < 0)) { var k = d0 / (d0 - d1); pts.push(e[0].x + (e[1].x - e[0].x) * k, e[0].z + (e[1].z - e[0].z) * k); } });
            if (pts.length >= 4) { L[key].push(pts[0], pts[1], pts[2], pts[3]); if (key === 'fix') L.fixKey.push(mi * 1e7 + t); }
          });
        }
      });
    }
    cut(walls, 'low', 0.35); cut(walls, 'mid', 1.25); cut(leaves, 'leaf', 0.35); cut(leaves, 'leaf', 1.25); cut(fixed, 'fix', 0.35); cut(fixed, 'fix', 1.25); cut(glass, 'glass', 0.35); cut(glass, 'glass', 1.25);
    return planCuts;
  }
  // A wall flush with side cd.s of the room behind the bed centred at cd.c (width cd.W), on the model itself.
  var planRc = null;
  function planHeadFlush(F, cd) {
    var R = F.R, n = [[-1, 0], [1, 0], [0, -1], [0, 1]][cd.s], walls = planWallMeshes(), rc = planRc || (planRc = new THREE.Raycaster());
    return [-0.4, 0, 0.4].every(function (k) {
      var a = cd.c + k * cd.W, u = cd.s < 2 ? (cd.s === 0 ? R.u0 : R.u1) - n[0] * 0.3 : a, v = cd.s < 2 ? a : (cd.s === 2 ? R.v0 : R.v1) - n[1] * 0.3;
      var o = F.O.clone().addScaledVector(F.A, u).addScaledVector(F.Cv, v), dir = F.A.clone().multiplyScalar(n[0]).addScaledVector(F.Cv, n[1]).normalize();
      return [0.35, 1.25].every(function (h) { o.y = F.y + h; rc.set(o, dir); rc.near = 0; rc.far = 0.3 + 0.14; return rc.intersectObjects(walls, false).length > 0; });
    });
  }
  var planWalls = null;
  function planWallMeshes() {
    if (!planWalls) { planWalls = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && !o.material.transparent && o.material.side !== THREE.BackSide) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); planWalls.push(o); } }); }); }
    return planWalls;
  }
  function planFixedMeshes() {
    var fixed = [];
    if (meshGroups.furn) meshGroups.furn.traverse(function (o) {
      if (!o.isMesh || o.material.transparent || o.material.side === THREE.BackSide) return;
      for (var q = o; q && q !== meshGroups.furn; q = q.parent) if (q.userData && q.userData.elemId != null && !kitchenElements[q.userData.elemId]) return;
      fixed.push(o);
    });
    return fixed;
  }
  // The room in its own frame (u along its longest edge) and the largest rectangle inside it.
  function planFrame(room, y) {
    var poly = room.poly, n = poly.length, best = 0, dx = 1, dy = 0, cx = 0, cy = 0;
    for (var i = 0; i < n; i++) {
      var p0 = poly[i], p1 = poly[(i + 1) % n], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (len > best) { best = len; dx = (p1[0] - p0[0]) / len; dy = (p1[1] - p0[1]) / len; }
      cx += p0[0] / n; cy += p0[1] / n;
    }
    var A = new THREE.Vector3(dx, 0, -dy), Cv = new THREE.Vector3(-A.z, 0, A.x), O = P(cx, cy);
    var loc = poly.map(function (q) { var w = P(q[0], q[1]).sub(O); return [w.dot(A), w.dot(Cv)]; });
    var PC = 0.05, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    loc.forEach(function (q) { u0 = Math.min(u0, q[0]); u1 = Math.max(u1, q[0]); v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); });
    var nu = Math.ceil((u1 - u0) / PC), nv = Math.ceil((v1 - v0) / PC), hgt = new Int32Array(nv), bestA = 0, R = null;
    for (i = 0; i < nu; i++) {
      for (var j = 0; j < nv; j++) hgt[j] = inPoly(u0 + (i + 0.5) * PC, v0 + (j + 0.5) * PC, loc) ? hgt[j] + 1 : 0;
      var st = [];
      for (j = 0; j <= nv; j++) {
        var h = j < nv ? hgt[j] : 0;
        while (st.length && hgt[st[st.length - 1]] > h) {
          var top = st.pop(), ht = hgt[top], left = st.length ? st[st.length - 1] + 1 : 0, wd = j - left;
          if (ht * wd > bestA) { bestA = ht * wd; R = { u0: u0 + (i - ht + 1) * PC, u1: u0 + (i + 1) * PC, v0: v0 + left * PC, v1: v0 + j * PC }; }
        }
        if (j < nv) st.push(j);
      }
    }
    return R && { O: O, A: A, Cv: Cv, R: R, y: y, room: room, loc: loc };
  }
  // What stands beyond each side of R, every 10 cm: wall, window (a sill below, open above) or door.
  function planSides(F, cuts) {
    var R = F.R, G0 = 0.04, ext = 0.6, gu0 = R.u0 - ext, gv0 = R.v0 - ext, nu = Math.ceil((R.u1 - R.u0 + 2 * ext) / G0), nv = Math.ceil((R.v1 - R.v0 + 2 * ext) / G0);
    function raster(list, keys) {
      var g = new Uint8Array(nu * nv);
      for (var k = 0; k < list.length; k += 4) {
        if (keys && F.loose && F.loose.has(keys[k / 4])) continue;
        var p = [[list[k], list[k + 1]], [list[k + 2], list[k + 3]]].map(function (q) { var dx = q[0] - F.O.x, dz = q[1] - F.O.z; return [dx * F.A.x + dz * F.A.z, dx * F.Cv.x + dz * F.Cv.z]; });
        var L = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), steps = Math.max(1, Math.ceil(L / 0.02));
        if (Math.max(p[0][0], p[1][0]) < gu0 || Math.min(p[0][0], p[1][0]) > gu0 + nu * G0 || Math.max(p[0][1], p[1][1]) < gv0 || Math.min(p[0][1], p[1][1]) > gv0 + nv * G0) continue;
        for (var s = 0; s <= steps; s++) {
          var i = Math.floor((p[0][0] + (p[1][0] - p[0][0]) * s / steps - gu0) / G0), j = Math.floor((p[0][1] + (p[1][1] - p[0][1]) * s / steps - gv0) / G0);
          if (i >= 0 && j >= 0 && i < nu && j < nv) g[i * nv + j] = 1;
        }
      }
      return g;
    }
    var low = raster(cuts.low), mid = raster(cuts.mid), leaf = raster(cuts.leaf), gl = raster(cuts.glass), fix = raster(cuts.fix, cuts.fixKey);
    F.fixed = []; // fixed pieces and walls standing inside the room (a partition in a long master bedroom, villa 4006), as small rectangles
    for (var fi = 0; fi < nu; fi++) for (var fj = 0; fj < nv; fj++) {
      var fu = gu0 + (fi + 0.5) * G0, fv = gv0 + (fj + 0.5) * G0, k0 = fi * nv + fj;
      var inner = fu > R.u0 + 0.08 && fu < R.u1 - 0.08 && fv > R.v0 + 0.08 && fv < R.v1 - 0.08;
      if ((fix[k0] && fu > R.u0 && fu < R.u1 && fv > R.v0 && fv < R.v1) || (inner && (mid[k0] || low[k0]))) F.fixed.push({ u0: fu - 0.07, u1: fu + 0.07, v0: fv - 0.07, v1: fv + 0.07, keep: true });
    }
    function seen(g, s, a) { // how far beyond the edge the first surface stands (3 cm inside to 45 cm out), or Infinity
      for (var o = -0.03; o <= 0.45; o += G0 / 2) for (var l = -0.04; l <= 0.04; l += 0.04) {
        var u = s === 0 ? R.u0 - o : s === 1 ? R.u1 + o : a + l, v = s === 2 ? R.v0 - o : s === 3 ? R.v1 + o : a + l;
        var i = Math.floor((u - gu0) / G0), j = Math.floor((v - gv0) / G0);
        if (i >= 0 && j >= 0 && i < nu && j < nv && g[i * nv + j]) return o;
      }
      return Infinity;
    }
    return [0, 1, 2, 3].map(function (s) {
      var a0 = s < 2 ? R.v0 : R.u0, a1 = s < 2 ? R.v1 : R.u1, cnt = Math.max(1, Math.round((a1 - a0) / 0.1)), step = (a1 - a0) / cnt, samples = [];
      for (var k = 0; k < cnt; k++) {
        var a = a0 + (k + 0.5) * step, lo = seen(low, s, a), md = seen(mid, s, a), lf = seen(leaf, s, a);
        /* a wall must stand flush with the edge (12 cm): farther back is a recess (the corner of an L-shaped
           room left a headboard standing free, villa 4067), not a wall to lean on and not a way through */
        // glass down to the floor is a window, not a way through (villa 4067: French windows blocked every bed wall)
        samples.push({ a: a, k: seen(fix, s, a) < Infinity ? 'store' : lf < Infinity ? 'door' : lo === Infinity ? (seen(gl, s, a) < Infinity ? 'window' : 'door') : lo > 0.12 ? 'recess' : md <= 0.12 ? 'wall' : 'window' });
      }
      return { s: s, a0: a0, a1: a1, step: step, samples: samples };
    });
  }
  /* Furniture exported without an element id comes merged by material across the villa (villa
     4006: the majlis sofas and their wooden frames, the carpet), so it cannot be hidden piece by
     piece. Inside the room each of its triangles is judged on its own: one rising above PLAN_TALL
     (a wardrobe side, shelving, a wall panel) stays, and so does one under a horizontal surface
     above PLAN_TALL (the drawers and shelves inside a wardrobe); the rest (sofas, tables, rugs) is
     loose and goes with the plan furniture. Grouping triangles into connected pieces merged a sofa
     frame with the wall panel it touched (villa 4006), so nothing is grouped. */
  function planLoose(F, room, fixed) {
    var R = F.R, GC = 0.1, ext = 0.3, gu0 = R.u0 - ext, gv0 = R.v0 - ext, nu = Math.ceil((R.u1 - R.u0 + 2 * ext) / GC), nv = Math.ceil((R.v1 - R.v0 + 2 * ext) / GC);
    var roof = new Uint8Array(nu * nv), low = [], loose = new Set(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    function cellOf(x, z) { var dx = x - F.O.x, dz = z - F.O.z, i = Math.floor((dx * F.A.x + dz * F.A.z - gu0) / GC), j = Math.floor((dx * F.Cv.x + dz * F.Cv.z - gv0) / GC); return i >= 0 && j >= 0 && i < nu && j < nv ? i * nv + j : -1; }
    (fixed || []).forEach(function (o, mi) {
      for (var q = o; q && q !== meshGroups.furn; q = q.parent) if (q.userData && q.userData.elemId != null) return; // kitchen elements stay
      if (o.userData.kitchenSource) return;
      var g = o.geometry, p = g.attributes.position, idx = g.index, cnt = idx ? idx.count : p.count;
      for (var t = 0; t < cnt; t += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        var hi = Math.max(a.y, b.y, c.y) - F.y, lo = Math.min(a.y, b.y, c.y) - F.y;
        if (hi < -0.05 || lo > 2.6) continue;
        var cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
        if (!inPoly(cx + CX, -cz + CY, room.poly)) continue;
        if (hi > PLAN_TALL) { // tall: stays; a horizontal one is the top of a cabinet
          n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
          if (Math.abs(n.y) > 0.7 * n.length()) for (var w0 = 0; w0 <= 8; w0++) for (var w1 = 0; w0 + w1 <= 8; w1++) { // the cells under it
            var w2 = 8 - w0 - w1, kk = cellOf((a.x * w0 + b.x * w1 + c.x * w2) / 8, (a.z * w0 + b.z * w1 + c.z * w2) / 8); if (kk >= 0) roof[kk] = 1;
          }
          continue;
        }
        low.push(mi * 1e7 + t, cellOf(cx, cz));
      }
    });
    for (var k = 0; k < low.length; k += 2) if (low[k + 1] < 0 || !roof[low[k + 1]]) loose.add(low[k]);
    return loose;
  }
  var planLooseGeo = [], underCut = new Set();
  function planCutLoose(sets, fixed) { // one index per merged mesh without the loose triangles of the furnished rooms
    var byMesh = new Map();
    sets.forEach(function (set) { set.forEach(function (key) { var mi = Math.floor(key / 1e7), t = key % 1e7; if (!byMesh.has(mi)) byMesh.set(mi, new Set()); byMesh.get(mi).add(t); }); });
    byMesh.forEach(function (ts, mi) {
      var g = fixed[mi].geometry; if (g.groups && g.groups.length) return;
      var idx = g.index, n = idx ? idx.count : g.attributes.position.count, keep = [];
      for (var t = 0; t < n; t += 3) if (!ts.has(t)) keep.push(idx ? idx.getX(t) : t, idx ? idx.getX(t + 1) : t + 1, idx ? idx.getX(t + 2) : t + 2);
      var arr = g.attributes.position.count > 65535 ? new Uint32Array(keep) : new Uint16Array(keep);
      var e = { g: g, orig: idx, cut: new THREE.BufferAttribute(arr, 1), removed: ts.size };
      planLooseGeo.push(e); g.setIndex(e.cut);
    });
  }
  /* Later passes rebuild some of these meshes (the shelf pass splits veneer that a counter covers),
     which dropped the cut (villa 4006: the Revit sofa frames came back): judged again at the end. */
  /* A Revit piece replaced by its modern version (in its own place and size) takes with it the
     furniture exported without an element that lies wholly inside its footprint and height (villa
     4006: the wooden frame, mattress and bolster of the original bed showed through the new one). */
  function underReplaced(fixed) {
    var boxes = (D.furniture || []).filter(function (f) { return Array.isArray(f.bb) && elemGroups[f.id] && elemGroups[f.id].userData.replaced; }).map(function (f) { return f.bb; });
    var out = new Set(); if (!boxes.length) return out;
    var grid = {}; boxes.forEach(function (b) { for (var gx = Math.floor(b[0]); gx <= Math.floor(b[3]); gx++) for (var gy = Math.floor(b[1]); gy <= Math.floor(b[4]); gy++) (grid[gx + ',' + gy] || (grid[gx + ',' + gy] = [])).push(b); });
    var a = new THREE.Vector3(), b2 = new THREE.Vector3(), c = new THREE.Vector3();
    function inBox(bx, v) { var X = v.x + CX, Y = -v.z + CY; return X >= bx[0] - 0.02 && X <= bx[3] + 0.02 && Y >= bx[1] - 0.02 && Y <= bx[4] + 0.02 && v.y >= bx[2] - 0.03 && v.y <= bx[5] + 0.02; }
    fixed.forEach(function (o, mi) {
      for (var q = o; q && q !== meshGroups.furn; q = q.parent) if (q.userData && q.userData.elemId != null) return;
      if (o.userData.kitchenSource) return;
      var g = o.geometry, p = g.attributes.position, idx = g.index, cnt = idx ? idx.count : p.count;
      for (var t = 0; t < cnt; t += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld); b2.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        var list = grid[Math.floor((a.x + b2.x + c.x) / 3 + CX) + ',' + Math.floor(-(a.z + b2.z + c.z) / 3 + CY)]; if (!list) continue;
        if (list.some(function (bx) { return inBox(bx, a) && inBox(bx, b2) && inBox(bx, c); })) out.add(mi * 1e7 + t);
      }
    });
    return out;
  }
  /* Furniture Revit exported without an element (merged by material across the villa) was never
     redressed: there is no element to recognise (villa 4006: the daybed at the foot of the master
     bed kept its old wooden frame). In bedrooms, living rooms and majlis it is now split into pieces where it touches the
     floor (10 cm grid), and each piece is judged by what the plan shows of it, its footprint and
     heights, not by a name: a bed, a seat, a low table. The modern piece is built in the same
     place, size and orientation, from the piece's own height map, by the same builders as the
     Revit furniture; the original triangles go while the realistic furniture shows. A piece
     touching something taller than PLAN_TALL (a wardrobe) or that reads as none of these stays. */
  var idlessCut = new Map(), idlessLog = [], IDLESS_ROOMS = { bedroom: 1, living: 1, majlis: 1 };
  function idlessKind(m) {
    var r = occRect(m, function () { return true; }); if (!r) return '';
    var du = r.u1 - r.u0, dv = r.v1 - r.v0, lo = Math.max(du, dv), sh = Math.min(du, dv), top = 0, cnt = 0, mid = 0, flat = 0;
    cellsWhere(m, function (h) { if (h > top) top = h; return false; });
    cellsWhere(m, function (h) { cnt++; if (h > 0.25 && h < 0.7) mid++; if (Math.abs(h - top) < 0.04) flat++; return false; });
    if (!cnt) return '';
    if (lo >= 1.8 && sh >= 0.9 && top <= 1.5 && mid / cnt > 0.4) return 'bed';
    if (top >= 0.55 && top <= 1.15 && sh >= 0.5 && mid / cnt > 0.3) return 'seat';
    if (top >= 0.3 && top <= 0.6 && sh >= 0.3 && lo / sh <= 2.6 && flat / cnt > 0.6) return 'table'; // coffee and side tables; one at desk height (75 cm, villa 4067) stays as Revit drew it, like named desks
    return '';
  }
  function furnishIdless(mt) {
    if (!D.levels) return;
    scene.updateMatrixWorld(true);
    var fixed = planFixedMeshes(), ax = planAxis(), up = new THREE.Vector3(0, 1, 0);
    var A = new THREE.Vector3(ax[0], 0, -ax[1]).normalize(), Cv = new THREE.Vector3().crossVectors(A, up);
    // a bedroom Revit only labels (villa 4006 upstairs: the room with the daybed) is found from its walls, only to know where it is
    var cuts = planSections(D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); }));
    var origIndex = new Map(planLooseGeo.map(function (e) { return [e.g, e.orig]; }));
    var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), GC = 0.05; // 5 cm cells joined only side by side: two armchairs a few cm apart stay two pieces
    /* Every loose triangle in world space, read once for all levels (it was read again per level), and
       each room's bounding box, so the polygon test runs only where it can succeed. Same pieces, a
       fraction of the time (1.1 s of the 4006 load before). */
    var world = [];
    fixed.forEach(function (o) {
      for (var q = o; q && q !== meshGroups.furn; q = q.parent) if (q.userData && q.userData.elemId != null) return;
      if (o.userData.kitchenSource) return;
      // triangle numbers always refer to the original index: planFinishLoose puts it back before cutting (with ?plan=on a
      // room may already have cut this mesh)
      var g = o.geometry, p = g.attributes.position, idx = origIndex.has(g) ? origIndex.get(g) : g.index, n = idx ? idx.count : p.count;
      var V = new Float64Array(n * 3); // doubles: the same numbers the per-level read gave
      for (var t = 0; t < n; t += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        V[t * 3] = a.x; V[t * 3 + 1] = a.y; V[t * 3 + 2] = a.z; V[t * 3 + 3] = b.x; V[t * 3 + 4] = b.y; V[t * 3 + 5] = b.z; V[t * 3 + 6] = c.x; V[t * 3 + 7] = c.y; V[t * 3 + 8] = c.z;
      }
      world.push({ o: o, n: n, V: V });
    });
    function polyBox(poly) { var bx = [Infinity, Infinity, -Infinity, -Infinity]; poly.forEach(function (pt) { bx[0] = Math.min(bx[0], pt[0]); bx[1] = Math.min(bx[1], pt[1]); bx[2] = Math.max(bx[2], pt[0]); bx[3] = Math.max(bx[3], pt[1]); }); return bx; }
    D.levels.forEach(function (L, li) {
      var rooms = L.rooms.filter(function (r) { return IDLESS_ROOMS[r.type]; }).concat(planZones(L, cuts[li], ax).filter(function (z) { return IDLESS_ROOMS[z.type]; }));
      if (!rooms.length) return;
      var boxes = rooms.map(function (r) { return polyBox(r.poly); });
      var y0 = L.elevation + (L._slabTop || 0), cells = {}, tall = {}, tris = [];
      world.forEach(function (wm) {
        var o = wm.o, V = wm.V;
        for (var t = 0; t < wm.n; t += 3) {
          var j = t * 3;
          a.set(V[j], V[j + 1], V[j + 2]); b.set(V[j + 3], V[j + 4], V[j + 5]); c.set(V[j + 6], V[j + 7], V[j + 8]);
          var lo = Math.min(a.y, b.y, c.y) - y0, hi = Math.max(a.y, b.y, c.y) - y0;
          if (lo < -0.05 || lo > 2.6) continue;
          var cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3, px = cx + CX, py = -cz + CY;
          var inRoom = null; for (var ri = 0; ri < rooms.length && !inRoom; ri++) { var rb = boxes[ri]; if (px >= rb[0] && px <= rb[2] && py >= rb[1] && py <= rb[3] && inPoly(px, py, rooms[ri].poly)) inRoom = rooms[ri]; }
          // the whole level is read, so a piece crossing a room's edge stays one piece (villa 4006: the arms of a U sofa stood past
          // the living room's line); it is then judged by the room most of it stands in
          var x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z), ks = [];
          for (var gx = Math.floor(x0 / GC); gx <= Math.floor(x1 / GC); gx++) for (var gz = Math.floor(z0 / GC); gz <= Math.floor(z1 / GC); gz++) ks.push(gx + ',' + gz);
          if (hi > PLAN_TALL) { ks.forEach(function (k) { tall[k] = 1; }); continue; }
          if (hi < 0.06) continue; // rugs stay
          var ti = tris.length; tris.push({ o: o, t: t, room: inRoom ? inRoom.type : '', v: [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z] });
          ks.forEach(function (k) { (cells[k] || (cells[k] = [])).push(ti); });
        }
      });
      var seen = {};
      Object.keys(cells).forEach(function (k0) {
        if (seen[k0]) return;
        var stack = [k0], comp = {}, hitsTall = false; seen[k0] = 1;
        while (stack.length) {
          var k = stack.pop(), ij = k.split(',').map(Number);
          if (tall[k]) hitsTall = true;
          cells[k].forEach(function (ti) { comp[ti] = 1; });
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) { var nk = (ij[0] + dd[0]) + "," + (ij[1] + dd[1]); if (cells[nk] && !seen[nk]) { seen[nk] = 1; stack.push(nk); } });
        }
        var list = Object.keys(comp).map(Number); if (list.length < 6) return;
        var rc = {}; list.forEach(function (ti) { rc[tris[ti].room] = (rc[tris[ti].room] || 0) + 1; });
        var room = Object.keys(rc).filter(Boolean).sort(function (p, q) { return rc[q] - rc[p]; })[0];
        if (!room || rc[room] < 0.2 * list.length) return; // (almost) wholly outside the rooms handled here
        if (hitsTall) { var t0 = tris[list[0]].v; idlessLog.push({ level: L.id, at: [+(t0[0] + CX).toFixed(2), +(-t0[2] + CY).toFixed(2)], tris: list.length, kind: "kept (touches a tall piece)" }); return; }
        var flatT = [], sx = 0, sz = 0;
        list.forEach(function (ti) { var v = tris[ti].v; for (var q = 0; q < 9; q++) flatT.push(v[q]); sx += (v[0] + v[3] + v[6]) / 3; sz += (v[2] + v[5] + v[8]) / 3; });
        var O = new THREE.Vector3(sx / list.length, 0, sz / list.length), m = heightMap(flatT, O, A, Cv), kind = idlessKind(m);
        if (!kind && CAT_ON) { m.closed = closedness(flatT, m); kind = caseKind(m, room); }
        var rr = occRect(m, function () { return true; }), tp = 0; cellsWhere(m, function (h) { if (h > tp) tp = h; return false; });
        idlessLog.push({ level: L.id, at: [+(O.x + CX).toFixed(2), +(-O.z + CY).toFixed(2)], room: room, tris: list.length, size: rr ? [+(rr.u1 - rr.u0).toFixed(2), +(rr.v1 - rr.v0).toFixed(2), +tp.toFixed(2)] : null, closed: m.closed != null ? +m.closed.toFixed(2) : undefined, kind: kind || "kept" });
        Object.defineProperty(idlessLog[idlessLog.length - 1], 'map', { value: m }); // for __walk.idlessMap(i)
        if (!kind) return;
        // outside a bedroom a large piece at seat height is a sectional or a built-in seating run (L and U shapes)
        if (kind === 'bed' && room !== 'bedroom') { if (tp > 1.15) { idlessLog[idlessLog.length - 1].kind = 'kept (bed outside a bedroom)'; return; } kind = idlessLog[idlessLog.length - 1].kind = 'seat'; }
        var cb = CASE_KINDS[kind] ? caseBack(m, O, A, Cv) : -1;
        // a console-shaped slab standing free in a living room or majlis is the coffee table between the
        // seats (villa 4006 upper living: 1.24 x 0.40 at 80 cm read as a tall console): coffee-table height
        var coffee = kind === 'console' && cb < 0 && (room === 'living' || room === 'majlis');
        if (coffee) { kind = 'table'; idlessLog[idlessLog.length - 1].kind = 'table (free console)'; }
        if (CASE_KINDS[kind] && cb < 0) { if (kind !== 'bench' && kind !== 'console') { idlessLog[idlessLog.length - 1].kind = 'kept (' + kind + ' without a wall behind)'; return; } cb = (rr.u1 - rr.u0) >= (rr.v1 - rr.v0) ? 2 : 0; }
        var G = new THREE.Group(), save = mt.room; mt.room = room; mt.seatInfo = null;
        var keepH = mt.tableH; if (coffee) mt.tableH = 0.42;
        var ok = CASE_KINDS[kind] ? buildCase(m, G, mt, kind, cb) : ({ bed: buildBed, seat: buildSeat, table: buildTable })[kind](m, G, mt);
        mt.room = save; mt.seatInfo = null; mt.tableH = keepH;
        if (!ok) { idlessLog[idlessLog.length - 1].kind += ' (builder refused)'; return; }
        if (CASE_KINDS[kind]) G.userData.front = [A, A, Cv, Cv][cb].clone().multiplyScalar(cb % 2 ? -1 : 1);
        G.matrixAutoUpdate = false; G.matrix.makeBasis(A, up, Cv).setPosition(O.x, m.base, O.z);
        G.userData.kind = kind; G.userData.room = room; G.userData.idless = true;
        if (kind === 'seat' && rr && occFrac(m, rr, 0.15) < 0.8) G.userData.shadowRects = seatBaseRects({ m: m, r: rr });
        if (G.userData.headSide != null) G.userData.front = [A, A, Cv, Cv][G.userData.headSide].clone().multiplyScalar(G.userData.headSide % 2 ? -1 : 1);
        realGroup.add(G);
        list.forEach(function (ti) { var e = tris[ti]; if (!idlessCut.has(e.o)) idlessCut.set(e.o, new Set()); idlessCut.get(e.o).add(e.t); });
      });
      /* Revit model text (3D letters standing on the floor, villa 4006: "HIDDEN DOOR" at the majlis door,
         a note for the builders) is exported with the furniture, in its own material's mesh, often
         touching other pieces (there, a shelving run). Within one mesh, the triangles under 35 cm make
         pieces of their own; a piece 50 cm+ long, under 30 cm deep and dense with faces (150+ per metre:
         letter outlines; a plinth strip has a dozen) is text. It goes with the realistic furniture; the
         exporter now skips ModelText, so this only cleans villas exported before. */
      var byMesh = new Map();
      tris.forEach(function (e, ti) { var v = e.v; if (Math.max(v[1], v[4], v[7]) - y0 > 0.35) return; if (!byMesh.has(e.o)) byMesh.set(e.o, []); byMesh.get(e.o).push(ti); });
      byMesh.forEach(function (ids) {
        var gc = {}, done = {};
        ids.forEach(function (ti) { var v = tris[ti].v; for (var gx = Math.floor(Math.min(v[0], v[3], v[6]) / 0.05); gx <= Math.floor(Math.max(v[0], v[3], v[6]) / 0.05); gx++) for (var gz = Math.floor(Math.min(v[2], v[5], v[8]) / 0.05); gz <= Math.floor(Math.max(v[2], v[5], v[8]) / 0.05); gz++) (gc[gx + ',' + gz] = gc[gx + ',' + gz] || []).push(ti); });
        Object.keys(gc).forEach(function (k0) {
          if (done[k0]) return;
          var st = [k0], part = {}; done[k0] = 1;
          while (st.length) { var k = st.pop(), ij = k.split(',').map(Number); gc[k].forEach(function (ti) { part[ti] = 1; }); for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) { var nk = (ij[0] + di) + ',' + (ij[1] + dj); if (gc[nk] && !done[nk]) { done[nk] = 1; st.push(nk); } } }
          var lst = Object.keys(part).map(Number), x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
          lst.forEach(function (ti) { var v = tris[ti].v; for (var q = 0; q < 9; q += 3) { x0 = Math.min(x0, v[q]); x1 = Math.max(x1, v[q]); z0 = Math.min(z0, v[q + 2]); z1 = Math.max(z1, v[q + 2]); } });
          var lw = Math.max(x1 - x0, z1 - z0);
          if (lw < 0.5 || Math.min(x1 - x0, z1 - z0) > 0.3 || lst.length / lw < 150) return;
          idlessLog.push({ level: L.id, at: [+(x0 + CX).toFixed(2), +(-z1 + CY).toFixed(2)], tris: lst.length, size: [+(x1 - x0).toFixed(2), +(z1 - z0).toFixed(2)], kind: 'hidden (model text)' });
          lst.forEach(function (ti) { var e = tris[ti]; if (!idlessCut.has(e.o)) idlessCut.set(e.o, new Set()); idlessCut.get(e.o).add(e.t); });
        });
      });
    });
  }
  function planFinishLoose() {
    planLooseGeo.forEach(function (e) { e.g.setIndex(e.orig); }); planLooseGeo = [];
    var fixed = planFixedMeshes(), sets = planRooms.map(function (p) { return planLoose(p.F, p.F.room, fixed); });
    underCut = underReplaced(fixed); sets.push(underCut);
    var idl = new Set(); fixed.forEach(function (o, mi) { var ts = idlessCut.get(o); if (ts) ts.forEach(function (t) { idl.add(mi * 1e7 + t); }); }); sets.push(idl);
    planCutLoose(sets, fixed);
    planRooms.forEach(function (p, i) { p.loose = sets[i].size; });
  }
  // Keep clear: 1 m in front of every door or opening, and the tall pieces that stay.
  function planBlocked(F, keep) {
    var out = (F.fixed || []).slice();
    F.sides.forEach(function (sd) {
      var run = null;
      sd.samples.concat([{ a: Infinity, k: '' }]).forEach(function (x) {
        if (x.k === 'door') { if (!run) run = [x.a - sd.step / 2, x.a + sd.step / 2]; else run[1] = x.a + sd.step / 2; return; }
        // a door's swing needs 1 m; a wide opening of an open plan is a passage: 50 cm along it
        if (run && run[1] - run[0] >= 0.25) out.push(bandRect(F.R, sd.s, run[0] - 0.1, run[1] + 0.1, -0.1, run[1] - run[0] > 1.6 ? 0.5 : 1.0));
        run = null;
      });
    });
    keep.forEach(function (box) {
      var us = [], vs = [];
      [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]].forEach(function (q) { var dx = q[0] - F.O.x, dz = q[1] - F.O.z; us.push(dx * F.A.x + dz * F.A.z); vs.push(dx * F.Cv.x + dz * F.Cv.z); });
      out.push({ u0: Math.min.apply(null, us) - 0.05, u1: Math.max.apply(null, us) + 0.05, v0: Math.min.apply(null, vs) - 0.05, v1: Math.max.apply(null, vs) + 0.05, keep: true });
    });
    return out;
  }
  /* Bed: headboard on a solid wall (never a window or door), a nightstand each side when the wall
     allows, 70 cm free at the foot, out of every door's way. Preferred: not on the door's wall,
     facing the door or the window, centred on its wall. Size from the room: 1.8 / 1.6 / 1.4 / 1.2 m. */
  function planBed(F) {
    var R = F.R, du = R.u1 - R.u0, dv = R.v1 - R.v0, S = Math.min(du, dv);
    if (S < 2.6 || Math.max(du, dv) < 3.0) return null;
    var W0 = S >= 3.8 ? 1.8 : S >= 3.2 ? 1.6 : S >= 2.9 ? 1.4 : 1.2, L = 2.15, GAP = 0.1, SW = 0.5, best = null, cands = [];
    F.sides.forEach(function (sd) {
      var s = sd.s, room = s < 2 ? du : dv, opp = F.sides[s ^ 1];
      if (room < L + 0.75) return;
      var doorHere = sd.samples.some(function (x) { return x.k === 'door'; }), doorOpp = opp.samples.some(function (x) { return x.k === 'door'; }), winOpp = opp.samples.some(function (x) { return x.k === 'window'; });
      // a bed one size down keeps its nightstands where the solid wall is short (villa 4067)
      [[true, W0], [true, Math.max(1.2, W0 - 0.2)], [false, W0]].forEach(function (opt) {
        var stands = opt[0], W = opt[1], T = W + (stands ? 2 * (GAP + SW) : 0.4); // 20 cm clear each side: the builder finds the headboard by the tallest edge strip, and a strip along the side caught its corner
        for (var c = sd.a0 + T / 2; c <= sd.a1 - T / 2 + 1e-6; c += 0.05) {
          var a0 = c - T / 2, a1 = c + T / 2;
          if (!sd.samples.every(function (x) { return x.a < a0 || x.a > a1 || x.k === 'wall'; })) continue;
          var q = [bandRect(R, s, c - W / 2 - 0.08, c + W / 2 + 0.08, 0, L), bandRect(R, s, c - W / 2, c + W / 2, L, L + 0.7), bandRect(R, s, a0, a1, 0, 0.45)];
          if (q.some(function (r) { return F.blocked.some(function (b) { return rectHit(r, b, 0.02); }); })) continue;
          var score = (stands ? 3 : 0) - (W < W0 ? 0.5 : 0) - (doorHere ? 3 : 0) + (doorOpp ? 1 : 0) + (winOpp ? 0.5 : 0) - Math.abs(c - (sd.a0 + sd.a1) / 2) * 0.8 + Math.min(room - L - 0.75, 1.5) * 0.5;
          cands.push({ score: score, s: s, c: c, T: T, W: W, L: L, stands: stands });
        }
      });
    });
    /* The head wall is checked on the model itself before the bed goes there: rays from inside the
       room at three points across the bed and two heights must meet a wall flush with the edge
       (villa 4067: an L-shaped bedroom's plan read put a headboard 2.35 m clear of its wall). */
    cands.sort(function (x, y) { return y.score - x.score; });
    for (var ci = 0; ci < cands.length && ci < 400 && !best; ci++) {
      if (ci && cands[ci].s === cands[ci - 1].s && Math.abs(cands[ci].c - cands[ci - 1].c) < 0.01 && cands[ci].W === cands[ci - 1].W) continue;
      if (planHeadFlush(F, cands[ci])) best = cands[ci];
    }
    if (!best) return null;
    var W = best.W, set = bandRect(R, best.s, best.c - best.T / 2, best.c + best.T / 2, 0, L);
    var nu = Math.max(1, Math.round((set.u1 - set.u0) / CELL)), nv = Math.max(1, Math.round((set.v1 - set.v0) / CELL)), H = new Float32Array(nu * nv).fill(-1);
    for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
      var ad = alongDepth(R, best.s, set.u0 + (i + 0.5) * CELL, set.v0 + (j + 0.5) * CELL), off = Math.abs(ad[0] - best.c);
      if (off <= W / 2) H[i * nv + j] = ad[1] < 0.08 ? 1.15 : 0.55;
      else if (best.stands && off >= W / 2 + GAP && off <= W / 2 + GAP + SW && ad[1] <= 0.42) H[i * nv + j] = 0.56;
    }
    best.m = { H: H, nu: nu, nv: nv, u0: set.u0, v0: set.v0, u1: set.u0 + nu * CELL, v1: set.v0 + nv * CELL, base: F.y };
    // the pieces as built: the bed with its upholstered base, and the nightstands (42 cm deep)
    best.rects = [bandRect(R, best.s, best.c - W / 2 - 0.08, best.c + W / 2 + 0.08, 0, L)];
    if (best.stands) [-1, 1].forEach(function (sg) { var x0 = best.c + sg * (W / 2 + GAP), x1 = x0 + sg * SW; best.rects.push(bandRect(R, best.s, Math.min(x0, x1), Math.max(x0, x1), 0, 0.42)); });
    return best;
  }
  /* Majlis: low seating (80 cm deep, back cushions on the wall) along every solid or windowed
     wall run of at least 1.2 m, stopping clear of doors; corners turn (L / U); a travertine table
     in the middle when there is room. */
  function planMajlis(F) {
    var R = F.R, du = R.u1 - R.u0, dv = R.v1 - R.v0, D = 0.8, BKd = 0.18, runs = [];
    if (Math.min(du, dv) < 2.8) return null;
    F.sides.forEach(function (sd) {
      var cur = null;
      sd.samples.concat([{ a: Infinity, k: 'door' }]).forEach(function (x) {
        var ok = (x.k === 'wall' || x.k === 'window') && !F.blocked.some(function (b) { return rectHit(bandRect(R, sd.s, x.a - sd.step / 2, x.a + sd.step / 2, 0, D), b, 0.01); });
        if (ok) { if (!cur) cur = { s: sd.s, a0: x.a - sd.step / 2, a1: x.a + sd.step / 2 }; else cur.a1 = x.a + sd.step / 2; }
        else { if (cur && cur.a1 - cur.a0 >= 1.2) runs.push(cur); cur = null; }
      });
    });
    var total = runs.reduce(function (t, r) { return t + r.a1 - r.a0; }, 0);
    if (total < 4) return null;
    /* Each run is built on its own along its wall (the majlis builder cuts mattresses along a
       piece's length, so one map for a U left the cross run with backs and no seats, villa 4006).
       Where two runs meet, the corner goes to the longer one, with a back on that end too. */
    runs.forEach(function (r) { r.ends = []; });
    runs.forEach(function (r) { runs.forEach(function (o) {
      if ((r.s < 2) === (o.s < 2)) return;
      var x = bandRect(R, r.s, r.a0, r.a1, 0, D), y = bandRect(R, o.s, o.a0, o.a1, 0, D);
      if (!rectHit(x, y, 0.3) || (r.a1 - r.a0) < (o.a1 - o.a0) || ((r.a1 - r.a0) === (o.a1 - o.a0) && r.s > o.s)) return;
      var end = (o.s === 0 || o.s === 2) ? 'a0' : 'a1'; r.ends.push(end); // o's wall is at r's a0 or a1 end
      if (r.s === 0 || r.s === 2) o.a0 = Math.max(o.a0, (r.s === 0 ? R.u0 : R.v0) + D); else o.a1 = Math.min(o.a1, (r.s === 1 ? R.u1 : R.v1) - D);
    }); });
    runs = runs.filter(function (r) { return r.a1 - r.a0 >= 0.9; });
    var parts = runs.map(function (r) {
      var b = bandRect(R, r.s, r.a0, r.a1, 0, D), nu = Math.max(1, Math.round((b.u1 - b.u0) / CELL)), nv = Math.max(1, Math.round((b.v1 - b.v0) / CELL)), H = new Float32Array(nu * nv).fill(-1);
      for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) {
        var ad = alongDepth(R, r.s, b.u0 + (i + 0.5) * CELL, b.v0 + (j + 0.5) * CELL);
        var back = ad[1] < BKd || (r.ends.indexOf('a0') >= 0 && ad[0] - r.a0 < BKd) || (r.ends.indexOf('a1') >= 0 && r.a1 - ad[0] < BKd);
        H[i * nv + j] = back ? 0.9 : 0.4;
      }
      return { H: H, nu: nu, nv: nv, u0: b.u0, v0: b.v0, u1: b.u0 + nu * CELL, v1: b.v0 + nv * CELL, base: F.y };
    });
    var sides = {}; runs.forEach(function (r) { sides[r.s] = 1; });
    var C = { u0: R.u0 + (sides[0] ? D + 0.45 : 0.6), u1: R.u1 - (sides[1] ? D + 0.45 : 0.6), v0: R.v0 + (sides[2] ? D + 0.45 : 0.6), v1: R.v1 - (sides[3] ? D + 0.45 : 0.6) }, tables = [];
    var cdu = C.u1 - C.u0, cdv = C.v1 - C.v0;
    if (cdu >= 0.7 && cdv >= 0.7) {
      var lu = cdu >= cdv, lo = Math.min(lu ? cdu : cdv, 2.6), sh = Math.min(lu ? cdv : cdu, 1.0), n = lo > 1.8 ? 2 : 1, each = n === 2 ? (lo - 0.25) / 2 : lo;
      for (var k = 0; k < n; k++) {
        var c0 = (lu ? (C.u0 + C.u1) : (C.v0 + C.v1)) / 2 - lo / 2 + k * (each + 0.25), cs = (lu ? (C.v0 + C.v1) : (C.u0 + C.u1)) / 2;
        var t = lu ? { u0: c0, u1: c0 + each, v0: cs - sh / 2, v1: cs + sh / 2 } : { u0: cs - sh / 2, u1: cs + sh / 2, v0: c0, v1: c0 + each };
        if (!F.blocked.some(function (b) { return rectHit(t, b, 0.01); })) tables.push(t);
      }
    }
    var all = runs.reduce(function (u, r) { var b = bandRect(R, r.s, r.a0, r.a1, 0, D); return { u0: Math.min(u.u0, b.u0), u1: Math.max(u.u1, b.u1), v0: Math.min(u.v0, b.v0), v1: Math.max(u.v1, b.v1) }; }, { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity });
    // one rug for the whole majlis, inside the seating (each run alone gave a rug each)
    var seat = { r: all, backs: Object.keys(sides).map(Number), style: 'majlis', BK: BKd };
    return { parts: parts, tables: tables, seat: seat,
      rects: runs.map(function (r) { return bandRect(R, r.s, r.a0, r.a1, 0, D); }).concat(tables) };
  }
  /* Rooms furnished from the plan. Returns the seating records for the rugs. Each furnished room
     hides the Revit pieces lower than PLAN_TALL standing in it; taller ones stay and are kept clear. */
  /* Living room: a sofa facing a TV wall (a solid run of at least 1.8 m, no door in the unit's
     way), its front 2.3 to 3.1 m from the TV (or its back on the far wall when the room is
     shallower), a coffee table 45 cm in front of it; the rug comes with the sofa. */
  function planLiving(F) {
    var R = F.R, du = R.u1 - R.u0, dv = R.v1 - R.v0, best = null, SD = 0.95;
    if (Math.min(du, dv) < 3.0 || Math.max(du, dv) < 3.4) return null;
    F.sides.forEach(function (sd) {
      var s = sd.s, depth = s < 2 ? du : dv, opp = F.sides[s ^ 1];
      if (depth < 3.3) return;
      var runs = [], cur = null;
      sd.samples.concat([{ a: Infinity, k: '' }]).forEach(function (x) {
        if (x.k === 'wall') { if (!cur) cur = [x.a - sd.step / 2, x.a + sd.step / 2]; else cur[1] = x.a + sd.step / 2; }
        else { if (cur && cur[1] - cur[0] >= 1.8) runs.push(cur); cur = null; }
      });
      // shorter sofas and a closer TV are tried too, so a door beside the sofa does not rule the room out (villa 4006 upstairs)
      runs.forEach(function (run) { [3.0, 2.6, 2.2].forEach(function (Lmax) { [3.1, 2.8, 2.5].forEach(function (dMax) {
        var Ls = Math.min(Lmax, sd.a1 - sd.a0 - 0.5), tvW = Math.min(2.4, run[1] - run[0] - 0.2, Ls);
        if (Ls < 2.0 || tvW < 1.4) return;
        var dF = Math.min(depth - SD - 0.05, dMax); if (dF < 2.3) return;
        if (depth - (dF + SD) < 0.7) dF = depth - SD - 0.02; // back on the far wall rather than a narrow gap behind it
        for (var c = run[0] + tvW / 2; c <= run[1] - tvW / 2 + 1e-6; c += 0.1) {
          var cs = Math.min(Math.max(c, sd.a0 + Ls / 2 + 0.05), sd.a1 - Ls / 2 - 0.05);
          var sofa = bandRect(R, s, cs - Ls / 2, cs + Ls / 2, dF, dF + SD), tv = bandRect(R, s, c - tvW / 2, c + tvW / 2, 0, 0.45), tab = bandRect(R, s, cs - 0.6, cs + 0.6, dF - 1.05, dF - 0.45);
          if ([sofa, tv, tab].some(function (r) { return F.blocked.some(function (b) { return rectHit(r, b, 0.02); }); })) continue;
          var backOnWall = dF + SD > depth - 0.05 && opp.samples.every(function (x) { return x.a < cs - Ls / 2 || x.a > cs + Ls / 2 || x.k === 'wall'; });
          var score = (run[1] - run[0]) * 0.3 - Math.abs(c - (sd.a0 + sd.a1) / 2) * 0.6 - Math.abs(cs - c) * 1.5 + (backOnWall ? 0.6 : 0) - (sd.samples.some(function (x) { return x.k === 'door'; }) ? 0.5 : 0) + (Ls - 3.0) * 0.8 - (3.1 - dMax) * 0.5;
          if (!best || score > best.score) best = { score: score, s: s, c: c, cs: cs, Ls: Ls, tvW: tvW, dF: dF, sofa: sofa, tv: tv, tab: tab };
        }
      }); }); });
    });
    if (!best) return null;
    function map(rect, fn) {
      var nu = Math.max(1, Math.round((rect.u1 - rect.u0) / CELL)), nv = Math.max(1, Math.round((rect.v1 - rect.v0) / CELL)), H = new Float32Array(nu * nv).fill(-1);
      for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) { var ad = alongDepth(R, best.s, rect.u0 + (i + 0.5) * CELL, rect.v0 + (j + 0.5) * CELL); H[i * nv + j] = fn(ad[0], ad[1]); }
      return { H: H, nu: nu, nv: nv, u0: rect.u0, v0: rect.v0, u1: rect.u0 + nu * CELL, v1: rect.v0 + nv * CELL, base: F.y };
    }
    var b = best;
    // the sofa: seat, a back on the side away from the TV, an arm at each end (20 cm, so the builder reads them as arms)
    best.sofaMap = map(b.sofa, function (a, d) { return Math.abs(a - b.cs) > b.Ls / 2 - 0.2 ? 0.62 : d > b.dF + SD - 0.2 ? 0.85 : 0.42; }); // the back runs between the arms: a back corner inside an arm strip made the builder read the arms as backs (no rug)
    best.tvMap = map(b.tv, function () { return 0.5; });
    best.tables = [b.tab];
    best.seat = { r: b.sofa, backs: [b.s ^ 1], style: 'modern', BK: 0.2 }; // the rug: the plan knows where the back is (away from the TV)
    best.rects = [b.sofa, b.tv, b.tab];
    return best;
  }
  /* Dining (only where Revit has no dining table: one that is there keeps its place and size): a
     table centred in the space, 1.1 m of chairs and passage all round, as long as the space allows
     up to 3 m, chairs every 62 cm along the sides and one at each end of a long table; a round
     table for a square space. */
  function planDining(F) {
    var R = F.R, du = R.u1 - R.u0, dv = R.v1 - R.v0, lu = du >= dv, lo = Math.max(du, dv), sh = Math.min(du, dv);
    var tl = Math.min(3.0, lo - 2.2), tw = Math.min(1.1, sh - 2.2), round = false;
    if (tw < 0.9) return null;
    if (tl < 1.4) { if (sh < 3.2) return null; round = true; tl = tw = Math.min(1.3, sh - 2.0); }
    var cu = (R.u0 + R.u1) / 2, cv = (R.v0 + R.v1) / 2, Lu = lu ? tl : tw, Lv = lu ? tw : tl;
    var table = { u0: cu - Lu / 2, u1: cu + Lu / 2, v0: cv - Lv / 2, v1: cv + Lv / 2 }, ring = { u0: table.u0 - 0.75, u1: table.u1 + 0.75, v0: table.v0 - 0.75, v1: table.v1 + 0.75 };
    if (F.blocked.some(function (b) { return rectHit(ring, b, 0.02); })) return null;
    var chairs = [], OUT = 0.16;
    if (round) {
      var n = tl >= 1.2 ? 6 : 4, Rr = tl / 2 + OUT;
      for (var k = 0; k < n; k++) { var t = k / n * Math.PI * 2; chairs.push({ u: cu + Math.cos(t) * Rr, v: cv + Math.sin(t) * Rr, fu: -Math.cos(t), fv: -Math.sin(t), w: 0.5 }); }
    } else {
      var per = Math.max(1, Math.floor((tl - 0.2) / 0.62)), step = tl / per;
      for (var k2 = 0; k2 < per; k2++) {
        var a = -tl / 2 + step * (k2 + 0.5);
        [-1, 1].forEach(function (sg) { chairs.push(lu ? { u: cu + a, v: cv + sg * (tw / 2 + OUT), fu: 0, fv: -sg, w: Math.min(0.54, step - 0.08) } : { u: cu + sg * (tw / 2 + OUT), v: cv + a, fu: -sg, fv: 0, w: Math.min(0.54, step - 0.08) }); });
      }
      if (tl >= 1.8) [-1, 1].forEach(function (sg) { chairs.push(lu ? { u: cu + sg * (tl / 2 + OUT), v: cv, fu: -sg, fv: 0, w: 0.52 } : { u: cu, v: cv + sg * (tl / 2 + OUT), fu: 0, fv: -sg, w: 0.52 }); });
    }
    return { table: table, round: round, chairs: chairs, rects: [ring] };
  }
  /* Open areas that Revit only labels (villas 4006 and 4067: living, dining and majlis on the
     ground floor have no room outline). On a 10 cm grid of the level, in the building's own axes:
     floor where a slab is, walls, glass and door leaves cut 35 cm and 1.25 m above it, rooms that
     have an outline taken out; every label then grows into the floor around it at the same pace,
     so an open plan is shared between its labels. A space that reaches the edge of the grid
     (outdoors) is dropped. Each labelled space gives its largest rectangle as a room. */
  function planAxis() {
    var best = 0, ax = [1, 0];
    D.levels.forEach(function (L) { L.rooms.forEach(function (r) { var p = r.poly; for (var i = 0; i < p.length; i++) { var q = p[(i + 1) % p.length], l = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]); if (l > best) { best = l; ax = [(q[0] - p[i][0]) / l, (q[1] - p[i][1]) / l]; } } }); });
    return ax;
  }
  /* Kitchens Revit marks only with a text label (no room outline, villa 4006): the label grows over
     the free floor between the walls, at the same pace as the other labels, and the largest
     rectangle it claims becomes a kitchen room, so the kitchen is rebuilt like any other. */
  function labelKitchens(root) {
    root.updateMatrixWorld(true);
    var meshes = { wall: [], glass: [], leaf: [] }, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    ['wall', 'ext', 'arch', 'leaf'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) (k === 'leaf' ? meshes.leaf : o.material.transparent ? meshes.glass : meshes.wall).push(o); }); });
    var isK = function (n) { return /kitchen|pantry|مطبخ|بانتري|تحضير/i.test((n.name || '') + ' ' + (n.nameAr || '')); };
    D.levels.forEach(function (L) {
      if (L._labelRooms) return;
      if (!(L.notes || []).some(function (n) { return isK(n) && !L.rooms.some(function (r) { return r.poly && inPoly(n.x, n.y, r.poly); }); })) return;
      var fy = L.elevation + (L._slabTop || 0), cutsL = { low: [], mid: [], glass: [], leaf: [] };
      [['wall', 'low', 0.35], ['wall', 'mid', 1.25], ['glass', 'glass', 0.35], ['glass', 'glass', 1.25], ['leaf', 'leaf', 0.35], ['leaf', 'leaf', 1.25]].forEach(function (q) {
        var h = fy + q[2], list = cutsL[q[1]];
        meshes[q[0]].forEach(function (o) {
          var gp = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : gp.count;
          for (var t = 0; t < n; t += 3) {
            a.fromBufferAttribute(gp, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(gp, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(gp, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
            if (Math.min(a.y, b.y, c.y) > h || Math.max(a.y, b.y, c.y) < h) continue;
            var pts = [];
            [[a, b], [b, c], [c, a]].forEach(function (e) { var d0 = e[0].y - h, d1 = e[1].y - h; if ((d0 < 0) !== (d1 < 0)) { var k = d0 / (d0 - d1); pts.push(e[0].x + (e[1].x - e[0].x) * k, e[0].z + (e[1].z - e[0].z) * k); } });
            if (pts.length >= 4) list.push(pts[0], pts[1], pts[2], pts[3]);
          }
        });
      });
      planZones(L, cutsL, planAxis(), function (nm) { return /kitchen|pantry|مطبخ|بانتري|تحضير/i.test(nm) ? 'kitchen' : zoneType(nm); }).forEach(function (z) {
        if (z.type !== 'kitchen') return;
        var note = z.note;
        var pz = z.poly, ar = 0; pz.forEach(function (q, i) { var q2 = pz[(i + 1) % pz.length]; ar += q[0] * q2[1] - q2[0] * q[1]; });
        // a strip under 1 m wide is a serving counter in an open room, not a kitchen (4067: "Pantry /
        // تحضير" by the dining counter grew into 0.8 x 5.7 m and tiled the dining wall full height, user 2026-12-05; 4006's first-floor pantry, 1.3 m wide between walls, stays)
        var narrow = Math.min.apply(null, pz.map(function (q, i) { var q2 = pz[(i + 1) % pz.length]; return Math.hypot(q2[0] - q[0], q2[1] - q[1]); }).filter(function (l) { return l > 0.05; }));
        if (narrow < 1.0) { kitchenSkipped.push({ level: L.id, poly: pz, width: +narrow.toFixed(2) }); return; }
        // kept apart from L.rooms (those are the Revit rooms the panel lists and outlines); read by
        // roomAt / roomTypeAt, the wall tile mask and buildKitchen through allRooms(L)
        (L._labelRooms || (L._labelRooms = [])).push({ id: 'label-kitchen-' + L.id, name: z.name, nameAr: note && note.nameAr || 'المطبخ', type: 'kitchen', poly: pz, area: Math.round(Math.abs(ar) / 2 * 100) / 100, fromLabel: true, kitchenAnchor: [note.x, note.y] });
        kitchenFromLabel.push({ level: L.id, poly: z.poly });
      });
    });
  }
  var kitchenFromLabel = [], kitchenFromEmpty = [], kitchenSkipped = [];
  function zoneType(name) {
    if (/majlis|مجلس/i.test(name)) return 'majlis';
    if (/bed\s*room|غرفة نوم/i.test(name)) return 'bedroom';
    if (/dining|طعام|سفرة/i.test(name)) return 'dining';
    if (/living|family|lounge|معيشة/i.test(name)) return 'living';
    return '';
  }
  function planZones(L, cutsL, ax, typeOf) {
    typeOf = typeOf || zoneType;
    var notes = (L.notes || []).filter(function (n) { return !L.rooms.some(function (r) { return inPoly(n.x, n.y, r.poly); }); });
    if (!notes.some(function (n) { return typeOf((n.name || '') + ' ' + (n.nameAr || '')); })) return [];
    var a = ax, c = [-ax[1], ax[0]], slabs = (L.slabs || []).map(function (sl) { return sl.poly; }).filter(function (p) { return p && p.length > 2; });
    var pts = [].concat.apply([], slabs.concat(L.rooms.map(function (r) { return r.poly; })));
    if (!pts.length) return [];
    function toUV(X, Y) { return [X * a[0] + Y * a[1], X * c[0] + Y * c[1]]; }
    var u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    pts.forEach(function (p) { var q = toUV(p[0], p[1]); u0 = Math.min(u0, q[0]); u1 = Math.max(u1, q[0]); v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); });
    var GZ = 0.1; u0 -= 1; v0 -= 1; u1 += 1; v1 += 1;
    var nu = Math.ceil((u1 - u0) / GZ), nv = Math.ceil((v1 - v0) / GZ); if (nu * nv > 4e6) return [];
    var block = new Uint8Array(nu * nv);
    function cellX(i) { return u0 + (i + 0.5) * GZ; } function cellY(j) { return v0 + (j + 0.5) * GZ; }
    function rev(u, v) { return [u * a[0] + v * c[0], u * a[1] + v * c[1]]; }
    // floor: inside a slab, not inside a room that has its own outline
    var polysUV = function (polys) { return polys.map(function (p) { var q = p.map(function (x) { return toUV(x[0], x[1]); }), b = [Infinity, -Infinity, Infinity, -Infinity]; q.forEach(function (x) { b[0] = Math.min(b[0], x[0]); b[1] = Math.max(b[1], x[0]); b[2] = Math.min(b[2], x[1]); b[3] = Math.max(b[3], x[1]); }); return { q: q, b: b }; }); };
    var slabUV = polysUV(slabs), roomUV = polysUV(L.rooms.map(function (r) { return r.poly; }));
    function inAny(list, u, v) { return list.some(function (p) { return u >= p.b[0] && u <= p.b[1] && v >= p.b[2] && v <= p.b[3] && inPoly(u, v, p.q); }); }
    for (var i = 0; i < nu; i++) for (var j = 0; j < nv; j++) { var u = cellX(i), v = cellY(j); if ((slabUV.length && !inAny(slabUV, u, v)) || inAny(roomUV, u, v)) block[i * nv + j] = 1; }
    // walls, glass and door leaves
    var wall = new Uint8Array(nu * nv);
    [cutsL.low, cutsL.mid, cutsL.glass, cutsL.leaf].forEach(function (list) {
      for (var k = 0; k < list.length; k += 4) {
        var p = toUV(list[k] + CX, -list[k + 1] + CY), q = toUV(list[k + 2] + CX, -list[k + 3] + CY), n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (GZ / 2)));
        for (var t = 0; t <= n; t++) { var ii = Math.floor((p[0] + (q[0] - p[0]) * t / n - u0) / GZ), jj = Math.floor((p[1] + (q[1] - p[1]) * t / n - v0) / GZ); if (ii >= 0 && jj >= 0 && ii < nu && jj < nv) wall[ii * nv + jj] = 1; }
      }
    });
    for (i = 0; i < nu; i++) for (j = 0; j < nv; j++) if (wall[i * nv + j]) for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) { var ni = i + di, nj = j + dj; if (ni >= 0 && nj >= 0 && ni < nu && nj < nv) block[ni * nv + nj] = 1; }
    // every label grows into the free floor at the same pace
    var owner = new Int16Array(nu * nv).fill(-1), queue = [], leak = [];
    notes.forEach(function (n, k) {
      var q = toUV(n.x, n.y), i0 = Math.floor((q[0] - u0) / GZ), j0 = Math.floor((q[1] - v0) / GZ), done = false;
      for (var r = 0; r <= 4 && !done; r++) for (var di2 = -r; di2 <= r && !done; di2++) for (var dj2 = -r; dj2 <= r && !done; dj2++) {
        var ii = i0 + di2, jj = j0 + dj2, kk = ii * nv + jj;
        if (ii >= 0 && jj >= 0 && ii < nu && jj < nv && !block[kk] && owner[kk] < 0) { owner[kk] = k; queue.push(kk); done = true; }
      }
    });
    for (var h = 0; h < queue.length; h++) {
      var kq = queue[h], ci = Math.floor(kq / nv), cj = kq % nv, o = owner[kq];
      if (ci === 0 || cj === 0 || ci === nu - 1 || cj === nv - 1) leak[o] = true;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var ni2 = ci + d[0], nj2 = cj + d[1], nk = ni2 * nv + nj2; if (ni2 >= 0 && nj2 >= 0 && ni2 < nu && nj2 < nv && !block[nk] && owner[nk] < 0) { owner[nk] = o; queue.push(nk); } });
    }
    var out = [];
    notes.forEach(function (n, k) {
      var type = typeOf((n.name || '') + ' ' + (n.nameAr || '')); if (!type) return;
      if (leak[k]) { planSkipped.push(L.id + ' ' + n.name + ': open to outside, kept Revit furniture'); return; }
      var hgt = new Int32Array(nv), bestA = 0, Rb = null;
      for (var i3 = 0; i3 < nu; i3++) {
        for (var j3 = 0; j3 < nv; j3++) hgt[j3] = owner[i3 * nv + j3] === k ? hgt[j3] + 1 : 0;
        var st = [];
        for (j3 = 0; j3 <= nv; j3++) {
          var hh = j3 < nv ? hgt[j3] : 0;
          while (st.length && hgt[st[st.length - 1]] > hh) { var top = st.pop(), ht = hgt[top], left = st.length ? st[st.length - 1] + 1 : 0, wd = j3 - left; if (ht * wd > bestA) { bestA = ht * wd; Rb = [i3 - ht + 1, i3 + 1, left, j3]; } }
          if (j3 < nv) st.push(j3);
        }
      }
      if (!Rb || bestA * GZ * GZ < (type === 'kitchen' ? 2 : 9)) { planSkipped.push( // a pantry is small (116: 3 m2) and still gets its cabinets
        L.id + ' ' + n.name + ': space too small, kept Revit furniture'); return; }
      var cu0 = u0 + Rb[0] * GZ - 0.1, cu1 = u0 + Rb[1] * GZ + 0.1, cv0 = v0 + Rb[2] * GZ - 0.1, cv1 = v0 + Rb[3] * GZ + 0.1; // the free cells stop 10-20 cm short of a wall face (one cell grown round walls): out to the face
      if (type === 'kitchen') {
        var anchor = toUV(n.x, n.y);
        if (anchor[0] < cu0 || anchor[0] > cu1 || anchor[1] < cv0 || anchor[1] > cv1) return;
        if (/pantry|\u0628\u0627\u0646\u062a\u0631\u064a|\u062a\u062d\u0636\u064a\u0631/i.test((n.name || '') + ' ' + (n.nameAr || ''))) {
          cu0 = Math.max(cu0, anchor[0] - 1.2); cu1 = Math.min(cu1, anchor[0] + 1.2);
          cv0 = Math.max(cv0, anchor[1] - 1.2); cv1 = Math.min(cv1, anchor[1] + 1.2);
        }
      }
      out.push({ name: n.name, note: n, type: type, zone: true, poly: [rev(cu0, cv0), rev(cu1, cv0), rev(cu1, cv1), rev(cu0, cv1)] });
    });
    return out;
  }
  /* Rooms furnished from the plan. Returns the seating records for the rugs. Each furnished room
     hides the Revit pieces lower than PLAN_TALL standing in it; taller ones stay and are kept clear. */
  function planFurnish(mt) {
    var recs = [];
    if (planOff || !D.levels) return recs;
    if (!solids.length) colliders();
    var lvY = D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); }), cuts = planSections(lvY);
    var boxes = Object.keys(elemGroups).filter(function (id) { return !kitchenElements[id]; }).map(function (id) { return { id: id, box: new THREE.Box3().setFromObject(elemGroups[id]) }; })
      .filter(function (e) { return isFinite(e.box.min.x); });
    var up = new THREE.Vector3(0, 1, 0), looseSets = [], ax = planAxis();
    var revitDining = (D.furniture || []).filter(function (f) { return Array.isArray(f.bb) && redressKind(f) === 'dining'; });
    D.levels.forEach(function (L, li) {
      var rooms = L.rooms.filter(function (r) { return r.type === 'bedroom' || r.type === 'majlis'; }).concat(planZones(L, cuts[li], ax));
      var seen = {};
      rooms.forEach(function (room) {
        var pid = L.id + ' ' + room.name; seen[pid] = (seen[pid] || 0) + 1; if (seen[pid] > 1) pid += ' ' + seen[pid];
        var F = planFrame(room, lvY[li]); if (!F) { planSkipped.push(pid + ': no outline'); return; }
        var fy = floorAt(F.O.x, F.O.z, lvY[li] + 1.0); if (fy != null && Math.abs(fy - lvY[li]) < 0.3) F.y = fy;
        if (room.type === 'dining' && revitDining.some(function (f) { return Math.abs(f.bb[2] - (F.y)) < 0.5 && inPoly((f.bb[0] + f.bb[3]) / 2, (f.bb[1] + f.bb[4]) / 2, room.poly); })) { planSkipped.push(pid + ': Revit dining table kept'); return; }
        var inside = boxes.filter(function (e) {
          var c = e.box.getCenter(new THREE.Vector3()); if (e.box.min.y > F.y + 1.0 || e.box.max.y < F.y + 0.05) return false;
          return inPoly(c.x + CX, -c.z + CY, room.poly);
        });
        var keep = inside.filter(function (e) { var s = e.box.getSize(new THREE.Vector3()); return s.y > PLAN_TALL && s.x * s.z > 0.15; });
        F.loose = planLoose(F, room, cuts.fixed);
        F.sides = planSides(F, cuts[li]); F.blocked = planBlocked(F, keep.map(function (e) { return e.box; }));
        var plan = room.type === 'bedroom' ? planBed(F) : room.type === 'majlis' ? planMajlis(F) : room.type === 'living' ? planLiving(F) : planDining(F);
        if (!plan) { planSkippedF.push({ pid: pid, F: F }); planSkipped.push(pid + ': kept Revit furniture (' + (F.R.u1 - F.R.u0).toFixed(1) + ' x ' + (F.R.v1 - F.R.v0).toFixed(1) + ' m, sides ' + F.sides.map(function (sd) { return sd.samples.map(function (x) { return x.k === 'window' ? 'n' : x.k[0]; }).join('').replace(/(.)\1*/g, function (m, c) { return c + m.length; }); }).join(' | ') + ', ' + F.blocked.length + ' kept clear)'); return; }
        var made = [], save = mt.room, ok = false, infos = [];
        function piece(kind) { var g = new THREE.Group(); g.userData.kind = kind; made.push(g); return g; }
        mt.room = room.type; mt.seatInfo = null;
        if (room.type === 'bedroom') ok = buildBed(plan.m, piece('bed'), mt);
        else if (room.type === 'majlis') { var MG = piece('seat'); plan.parts.forEach(function (pm) { mt.seatInfo = null; var PF = seatFrame(pm); if (PF && seatMajlis(PF, MG, mt)) ok = true; }); }
        else if (room.type === 'living') {
          ok = buildSeat(plan.sofaMap, piece('seat'), mt);
          if (mt.seatInfo) infos.push(mt.seatInfo);
          var TVG = piece('tv'); TVG.userData.wall = true;
          if (!buildTV(plan.tvMap, TVG, mt, plan.s)) made.pop();
        } else {
          var DG = piece('dining'); tableAt(DG, mt, plan.table, 0.75, plan.round, true);
          plan.chairs.forEach(function (c) { chairAt(DG, mt, c.u, c.v, c.w, 0.55, 0.84, c.fu, c.fv); });
          ok = true;
        }
        if (plan.seat) infos = [plan.seat];
        mt.room = save;
        if (!ok) { planSkipped.push(pid + ': builder refused'); return; }
        (plan.tables || []).forEach(function (t) { tableAt(piece('table'), mt, t, 0.42, false, false); });
        made.forEach(function (G) {
          G.matrixAutoUpdate = false; G.matrix.makeBasis(F.A, up, F.Cv).setPosition(F.O.x, F.y, F.O.z);
          G.userData.room = room.type; G.userData.plan = pid;
          if (G.userData.headSide != null) G.userData.front = [F.A, F.A, F.Cv, F.Cv][G.userData.headSide].clone().multiplyScalar(G.userData.headSide % 2 ? -1 : 1);
          if (G.userData.kind === 'tv') G.userData.front = [F.A, F.A, F.Cv, F.Cv][plan.s].clone().multiplyScalar(plan.s % 2 ? -1 : 1);
          realGroup.add(G);
        });
        infos.forEach(function (si) {
          var r2 = si.r, cs = [[r2.u0, r2.v0], [r2.u1, r2.v0], [r2.u0, r2.v1], [r2.u1, r2.v1]].map(function (c) { return F.O.clone().addScaledVector(F.A, c[0]).addScaledVector(F.Cv, c[1]); });
          recs.push({ plan: pid, O: F.O, A: F.A, Cv: F.Cv, base: F.y, backs: si.backs, style: si.style, BK: si.BK, corners: cs,
            wb: [Math.min.apply(null, cs.map(function (c) { return c.x; })), Math.min.apply(null, cs.map(function (c) { return c.z; })), Math.max.apply(null, cs.map(function (c) { return c.x; })), Math.max.apply(null, cs.map(function (c) { return c.z; }))] });
        });
        mt.seatInfo = null;
        var hidden = inside.filter(function (e) { return keep.indexOf(e) < 0; }).map(function (e) { return e.id; });
        hidden.forEach(function (id) { elemGroups[id].userData.replaced = true; planReplacedIds.add(String(id)); });
        looseSets.push(F.loose);
        planRooms.push({ name: pid, level: L.id, type: room.type, zone: !!room.zone, F: F, plan: plan, hidden: hidden, loose: F.loose.size, groups: made });
      });
    });
    planCutLoose(looseSets, cuts.fixed);
    return recs;
  }
  // Self-check of the plan furniture: every piece inside its room, clear of doors and kept pieces.
  function auditPlanRooms() {
    var out = { furnished: planRooms.map(function (p) { return p.name; }), skipped: planSkipped.slice(), bad: [] };
    planRooms.forEach(function (p) {
      var R = p.F.R;
      p.plan.rects.forEach(function (r) {
        if (r.u0 < R.u0 - 0.03 || r.u1 > R.u1 + 0.03 || r.v0 < R.v0 - 0.03 || r.v1 > R.v1 + 0.03) out.bad.push(p.name + ': a piece outside the room');
        p.F.blocked.forEach(function (b) { if (rectHit(r, b, 0.02)) out.bad.push(p.name + ': a piece in front of a ' + (b.keep ? 'kept piece' : 'door')); });
      });
      if (S.realFurn) p.hidden.forEach(function (id) { if (elemGroups[id] && elemGroups[id].visible) out.bad.push(p.name + ': Revit piece ' + id + ' still shown'); });
      if (p.type === 'bedroom' && !planHeadFlush(p.F, p.plan)) out.bad.push(p.name + ': headboard not against a wall');
      if (p.type === 'bedroom' && p.groups.some(function (g) { return g.userData.kind === 'bed' && g.userData.headSide !== p.plan.s; })) out.bad.push(p.name + ': bed built facing the wrong way');
    });
    out.looseRemoved = planLooseGeo.reduce(function (t, e) { return t + e.removed; }, 0); out.underReplaced = underCut.size;
    planLooseGeo.forEach(function (e) { if (e.g.index !== (S.realFurn ? e.cut : e.orig)) out.bad.push('merged Revit furniture not switched with the plan furniture'); });
    return out;
  }

  function buildRealFurniture() {
    if (realBuilt) return;
    realBuilt = true;
    var mt = MX(), up = new THREE.Vector3(0, 1, 0), made = 0;
    mt.rugC = rmat('rug', 0.9, '#E3DCCF', 1, 'rug', 2.4);
    var fronts = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side !== THREE.BackSide) fronts.push(o); }); });
    var wrc = new THREE.Raycaster();
    // rugs already lying in the model (those of pieces that stay), and the ones placed here
    var willGo = {}, rugBoxes = [];
    var planRecs = timed('planFurnish', function () { return planFurnish(mt); });
    planReplacedIds.forEach(function (id) { willGo[id] = 1; });
    (D.furniture || []).forEach(function (f) { if (!kitchenElements[f.id] && redressKind(f)) willGo[f.id] = 1; });
    Object.keys(elemGroups).forEach(function (id) {
      if (willGo[id]) return;
      elemGroups[id].traverse(function (o) { if (o.isMesh && o.userData.rug) { var b = new THREE.Box3().setFromObject(o); rugBoxes.push([b.min.x, b.min.z, b.max.x, b.max.z]); } });
    });
    var seatRecs = planRecs.slice();
    var revitRugs = []; if (meshGroups.furn) meshGroups.furn.traverse(function (o) {
      if (!o.isMesh || !o.userData.rug) return;
      for (var q = o.parent; q; q = q.parent) if (q.userData && q.userData.elemId != null && willGo[q.userData.elemId]) return;
      revitRugs.push(o);
    });
    var downRc = new THREE.Raycaster(), downV = new THREE.Vector3(0, -1, 0);
    function rugTaken(O, A, Cv, cu, cv, du, dv, base) {
      if (base != null && revitRugs.length && [[0, 0], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].some(function (k) {
        var u = cu + k[0] * du, v = cv + k[1] * dv; downRc.set(new THREE.Vector3(O.x + A.x * u + Cv.x * v, base + 0.5, O.z + A.z * u + Cv.z * v), downV); downRc.far = 0.7;
        return downRc.intersectObjects(revitRugs, false).length > 0;
      })) return true;
      var xs = [], zs = [];
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (k) { var u = cu + k[0] * du / 2, v = cv + k[1] * dv / 2; xs.push(O.x + A.x * u + Cv.x * v); zs.push(O.z + A.z * u + Cv.z * v); });
      var bx = [Math.min.apply(null, xs), Math.min.apply(null, zs), Math.max.apply(null, xs), Math.max.apply(null, zs)], area = (bx[2] - bx[0]) * (bx[3] - bx[1]);
      var hit = rugBoxes.some(function (o) {
        var w = Math.min(bx[2], o[2]) - Math.max(bx[0], o[0]), h = Math.min(bx[3], o[3]) - Math.max(bx[1], o[1]);
        return w > 0 && h > 0 && w * h > 0.08 * Math.min(area, (o[2] - o[0]) * (o[3] - o[1]));
      });
      if (!hit) rugBoxes.push(bx);
      return hit;
    }
    // Shared Revit chairs can be exported separately from the dining family.
    var sourceChairs = (D.furniture || []).filter(function (f) {
      return keepsRevitChair(f) && elemGroups[f.id] && Array.isArray(f.bb);
    });
    function diningSourceChairs(table) {
      if (!Array.isArray(table.bb)) return [];
      var bounds = table.bb;
      return sourceChairs.filter(function (chair) {
        var box = chair.bb;
        return Math.abs(box[2] - bounds[2]) < 0.12 &&
          [0, 1].every(function (axis) {
            return box[axis] >= bounds[axis] - 0.05 && box[axis + 3] <= bounds[axis + 3] + 0.05;
          });
      });
    }
    var tPlan = tablePlan(), SEAT_ROOMS = { living: 1, majlis: 1, bedroom: 1 };
    var PLANT_TIDY = !/[?&]plantTidy=0(&|$)/.test(location.search);
    function besideTree(f) { // a tall plant (a plant stand or a foliage vase) within 2.6 m on the same floor: the same row
      var c = [(f.bb[0] + f.bb[3]) / 2, (f.bb[1] + f.bb[4]) / 2];
      return (D.furniture || []).some(function (o) {
        if (o === f || !Array.isArray(o.bb) || !/plant stand|foliage ceramic vase/i.test(o.name || '') || Math.abs(o.bb[2] - f.bb[2]) > 0.3) return false;
        return Math.hypot((o.bb[0] + o.bb[3]) / 2 - c[0], (o.bb[1] + o.bb[4]) / 2 - c[1]) < 2.6;
      });
    }
    (D.furniture || []).forEach(function (f) { timed('piece:' + (redressKind(f) || 'other'), function () { buildPiece(f); }); });
    function buildPiece(f) {
      if (kitchenElements[f.id] || planReplacedIds.has(String(f.id))) return; // furnished from the plan
      var kind = redressKind(f);
      if (kind === 'plant') {
        var pg = buildPlant(f, mt);
        if (pg) { pg.userData.elem = f.id; realGroup.add(pg); made++; }
        return;
      }
      /* Named pots (4067: Rubber Plant, Foliage Ceramic, Cyclant Glass). Older exports carry no
         geometry for them at all, so they are built from the bounding box whether or not a
         Revit mesh exists; a mesh that does exist is hidden behind the stand-in. */
      var plantStyle = !kind && pottedPlantStyle(f);
      if ((plantStyle === 'rubber' || plantStyle === 'glass') && PLANT_TIDY && besideTree(f)) { // a small pot between the trees of a row goes (the owner, 2026-12-18: the row by the 4067 living windows)
        if (elemGroups[f.id]) elemGroups[f.id].userData.replaced = true;
        return;
      }
      if (plantStyle) {
        // every named pot (ceramic, rubber, glass) as the house's olive with real leaves, at Revit's place and
        // size: the flat broad leaves read as a cartoon beside the olives (the owner, 2026-12-18).
        // ?potOlive=0 keeps the broad-leaf plants.
        var potted = POT_OLIVE ? buildPlant(f, mt, true) : buildPottedPlant(f, mt, plantStyle);
        potted.userData.elem = f.id;
        potted.userData.kind = 'plant';
        realGroup.add(potted);
        if (elemGroups[f.id]) elemGroups[f.id].userData.replaced = true;
        made++;
        return;
      }
      var tris = elemTris[f.id]; if (!tris || !kind) return;
      var al = Math.hypot(f.ax[0], f.ax[1]) || 1, A = new THREE.Vector3(f.ax[0] / al, 0, -f.ax[1] / al), Cv = new THREE.Vector3().crossVectors(A, up);
      var O = P(f.p[0], f.p[1]), m = heightMap(tris, O, A, Cv), G = new THREE.Group();
      var r0 = occRect(m, function () { return true; });
      mt.room = r0 ? roomTypeAt(O.x + A.x * (r0.u0 + r0.u1) / 2 + Cv.x * (r0.v0 + r0.v1) / 2, m.base + 0.2, O.z + A.z * (r0.u0 + r0.u1) / 2 + Cv.z * (r0.v0 + r0.v1) / 2) : '';
      mt.seatInfo = null;
      mt.rugTaken = function (cu, cv, du, dv) { return rugTaken(O, A, Cv, cu, cv, du, dv); };
      var back = -1;
      if (kind === 'tv') { // the side of the unit that has a wall right behind it
        var rr = occRect(m, function () { return true; }), best = 0.7;
        if (rr) [[0, -1, 0], [1, 1, 0], [2, 0, -1], [3, 0, 1]].forEach(function (sd) {
          var cu = (rr.u0 + rr.u1) / 2, cv = (rr.v0 + rr.v1) / 2, half = sd[1] ? (rr.u1 - rr.u0) / 2 : (rr.v1 - rr.v0) / 2;
          var o = O.clone().addScaledVector(A, cu).addScaledVector(Cv, cv); o.y = m.base + 1.2;
          var dir = A.clone().multiplyScalar(sd[1]).addScaledVector(Cv, sd[2]);
          wrc.set(o, dir); wrc.near = 0; wrc.far = half + 0.4;
          var hit = wrc.intersectObjects(fronts, false)[0];
          if (hit && hit.distance - half < best) { best = hit.distance - half; back = sd[0]; }
        });
        G.userData.wall = back >= 0; if (back >= 0) G.userData.front = [A, A, Cv, Cv][back].clone().multiplyScalar(back % 2 ? -1 : 1); // faces into the room
        if (back < 0) back = 2;
      }
      var tp = kind === 'table' ? tPlan[f.id] : null, nb = tp && tp.night ? caseBack(m, O, A, Cv, true) : -1;
      mt.tableH = tp && !tp.night && (SEAT_ROOMS[mt.room] || tp.set) ? tp.h : 0; mt.noDecor = !!(tp && tp.nested);
      var ok = nb >= 0 ? buildNightstand(m, G, mt, nb, tp.h) : kind === 'tv' ? buildTV(m, G, mt, back) : ({ seat: buildSeat, bed: buildBed, table: buildTable, chair: buildChair, dining: function (m2, G2, mt2) {
        /* With its chairs exported as separate Revit elements, nothing hides the top in the height
           map, and the type name can be stale (villa 4006: "2000x1000 6 Seats" on a 3.01 x 1.50 m
           top with 12 visible chairs), so the top keeps its measured size. */
        var srcList = diningSourceChairs(f), src = srcList.length > 0, dm = !src &&/(\d{3,4})\s*[x×]\s*(\d{3,4})(?:\s*[x×]\s*\d{3,4})?\s*mm/i.exec(f.name);
        if (src) G2.userData.sourceChairs = srcList;
        var spots = src && srcList.map(function (c) { var q = P((c.bb[0] + c.bb[3]) / 2, (c.bb[1] + c.bb[4]) / 2).sub(O); return { u: q.dot(A), v: q.dot(Cv) }; });
        return buildDiningSet(m2, G2, mt2, diningChairCount(f.name), dm ? [Math.max(+dm[1], +dm[2]) / 1000, Math.min(+dm[1], +dm[2]) / 1000] : null, spots); } })[kind](m, G, mt);
      mt.tableH = 0; mt.noDecor = false;
      if (nb >= 0) { G.userData.nightstand = true; G.userData.front = [A, A, Cv, Cv][nb].clone().multiplyScalar(nb % 2 ? -1 : 1); }
      if (!ok) return;
      if (G.userData.headSide != null) G.userData.front = [A, A, Cv, Cv][G.userData.headSide].clone().multiplyScalar(G.userData.headSide % 2 ? -1 : 1);
      G.matrixAutoUpdate = false; G.matrix.makeBasis(A, up, Cv).setPosition(O.x, m.base, O.z);
      G.userData.elem = f.id; G.userData.room = mt.room; G.userData.kind = kind; realGroup.add(G); made++;
      if (mt.seatInfo) {
        var si = mt.seatInfo, rr2 = si.r, cs = [[rr2.u0, rr2.v0], [rr2.u1, rr2.v0], [rr2.u0, rr2.v1], [rr2.u1, rr2.v1]].map(function (c) { return O.clone().addScaledVector(A, c[0]).addScaledVector(Cv, c[1]); });
        seatRecs.push({ O: O, A: A, Cv: Cv, base: m.base, backs: si.backs, style: si.style, BK: si.BK, corners: cs,
          wb: [Math.min.apply(null, cs.map(function (c) { return c.x; })), Math.min.apply(null, cs.map(function (c) { return c.z; })), Math.max.apply(null, cs.map(function (c) { return c.x; })), Math.max.apply(null, cs.map(function (c) { return c.z; }))] });
      }
      if (elemGroups[f.id]) elemGroups[f.id].userData.replaced = true;
      (G.userData.sourceChairs || []).forEach(function (c) { elemGroups[c.id].userData.replaced = true; replacedChairIds.add(c.id); });
    }
    scene.updateMatrixWorld(true);
    var sourceTables = realGroup.children.filter(function (g) { return g.userData.kind === 'table'; })
      .map(function (g) { return new THREE.Box3().setFromObject(elemGroups[g.userData.elem] || g); });
    bedStands.forEach(function (stand) {
      var box = new THREE.Box3().setFromObject(stand);
      if (sourceTables.some(function (source) { return source.intersectsBox(box); })) stand.parent.remove(stand);
    });
    timed('groupRugs', function () { groupRugs(seatRecs, rugTaken); });
    timed('buildChandeliers', function () { buildChandeliers(); });
    if (D.curtains !== false) timed('buildCurtains', function () { buildCurtains(); }); // the engineer can export without curtains (Revit button)
    timed('dressWetAndKitchen', function () { dressWetAndKitchen(); });
    timed('buildFalseCeilings', function () { buildFalseCeilings(); });
    timed('raiseWardrobes', function () { raiseWardrobes(); });
    timed('buildKitchen', function () { buildKitchen(); });
    timed('buildShelfDecor', function () { buildShelfDecor(mt); });
    timed('replaceSanitary', function () { replaceSanitary(mt); });
    timed('furnishIdless', function () { furnishIdless(mt); });
    timed('buildContactShadows', function () { buildContactShadows(); });
    timed('planFinishLoose', function () { planFinishLoose(); });
    timed('applyRealFurniture', function () { applyRealFurniture(); });
    timed('mergeFurniture', function () { mergeFurniture(); });
    return made;
  }
  // Each built piece was 5-60 small meshes, one draw call each (4067 on a phone: 600-900 calls in a
  // room). Inside every group, its own plain meshes become one mesh per material; sub-groups stay
  // (a library model still swaps out a piece's body), and anything special keeps its own mesh.
  function mergeFurniture(final) {
    var before = new Set();
    [realGroup, kitchenGroup].forEach(function (root) { root.traverse(function (o) { if (o.isMesh) before.add(o.geometry); }); });
    mergeFurnitureParts(final);
    scene.traverse(function (o) { if (o.geometry) before.delete(o.geometry); });
    before.forEach(function (g) { g.dispose(); }); // the parts now live in the merged meshes: their copies leave the graphics memory
  }
  function mergeFurnitureParts(final) {
    var groups = [];
    [realGroup, kitchenGroup].forEach(function (root) { // built kitchens too: a run was ~50 parts
      root.traverse(function (o) { if (o !== root && !o.isMesh && o.children.length > 1) groups.push(o); });
    });
    groups.forEach(function (g) { mergeStatic(g, 0); }); // no cells: a piece is small, and its parts sit both sides of its origin
    if (!final) return;
    // Once the library is in nothing swaps any more: a piece's sub-groups (a dining set's eight chairs) merge
    // into the piece too. Not beds and nightstands: the audit measures their library models.
    var keep = new Set();
    furniturePilot.loaded.forEach(function (f) { if (/^NQ-BED-|^NQ-TBL-007$/.test(f.role)) keep.add(f.target); });
    realGroup.updateMatrixWorld(true);
    realGroup.children.forEach(function (G) {
      if (G.isMesh || keep.has(G)) return;
      var deep = [];
      G.traverse(function (o) {
        if (o === G || o.parent === G || !mergeable(o)) return;
        for (var a = o.parent; a !== G; a = a.parent) if (!a.visible) return; // inside a hidden sub-group: stays hidden there
        deep.push(o);
      });
      if (!deep.length) return;
      var inv = new THREE.Matrix4().copy(G.matrixWorld).invert();
      deep.forEach(function (m) { m.matrix.multiplyMatrices(inv, m.matrixWorld); m.matrixAutoUpdate = false; m.parent.remove(m); G.add(m); });
      mergeStatic(G, 0);
    });
    // Then across pieces: a majlis is 20-60 modules in the same few fabrics (116: 61 seat pieces, ~150 draws
    // from its kitchen). One group per floor, one mesh per material per 6 m cell, so a far cell is still
    // culled and phones still hide other floors. The pieces stay as empty groups with their tags: the
    // self-check and the report read those, not meshes.
    scene.updateMatrixWorld(true);
    var rinv = new THREE.Matrix4().copy(realGroup.matrixWorld).invert(), byLevel = {}, bx = new THREE.Box3();
    realGroup.children.slice().forEach(function (G) {
      if (G.isMesh || keep.has(G) || G.userData.level != null) return;
      bx.setFromObject(G); if (bx.isEmpty() || bx.max.y - bx.min.y > 3.2) return; // as floorCull: taller pieces stay apart
      var li = levelOfY((bx.min.y + bx.max.y) / 2 - 0.4), L = byLevel[li];
      if (!L) { L = byLevel[li] = new THREE.Group(); L.userData.level = li; L.userData.kind = 'merged'; }
      var mv = [];
      G.traverse(function (o) {
        if (o === G || !mergeable(o)) return;
        for (var a = o.parent; a !== realGroup; a = a.parent) if (!a.visible) return;
        mv.push(o);
      });
      mv.forEach(function (o) { o.matrix.multiplyMatrices(rinv, o.matrixWorld); o.matrixAutoUpdate = false; o.parent.remove(o); L.add(o); });
    });
    Object.keys(byLevel).forEach(function (li) { realGroup.add(byLevel[li]); mergeStatic(byLevel[li], 6); });
  }
  /* Phones only: while walking, furniture and door frames on the other floors are not drawn. They sat
     behind the ceiling yet were ~40% of the draw calls in 4067's busiest rooms. Seen up a stair or a
     double-height space they are missing too: the owner chose speed on phones (2026-12-12). Only the
     meshes hidden here are shown again, so a part hidden for its own reason stays hidden. */
  var floorHidden = [], floorCullLi = -1, floorPieces = null;
  function levelOfY(y) {
    var li = 0, best = -Infinity;
    D.levels.forEach(function (L, i) { if (L.elevation <= y + 0.5 && L.elevation > best) { best = L.elevation; li = i; } });
    return li;
  }
  function floorCullPieces() {
    var out = [], b = new THREE.Box3();
    scene.updateMatrixWorld(true);
    function piece(G) {
      if (G.userData.level != null) { var lm = []; G.traverse(function (o) { if (o.isMesh) lm.push(o); }); out.push({ li: G.userData.level, meshes: lm }); return; } // furniture merged per floor
      b.setFromObject(G); if (b.isEmpty()) return;
      if (b.max.y - b.min.y > 3.2) return; // taller than a storey (villa-wide decor, a stair piece): always drawn
      var li = levelOfY((b.min.y + b.max.y) / 2 - 0.4); // by its middle: a part can reach below its floor (villa-wide decor, a stair piece): always drawn
      var ms = []; G.traverse(function (o) { if (o.isMesh) ms.push(o); });
      out.push({ li: li, meshes: ms });
    }
    [realGroup, kitchenGroup, curtainGroup, chandGroup, doorDetail].forEach(function (grp) { grp.children.forEach(piece); });
    Object.keys(elemGroups).forEach(function (id) { piece(elemGroups[id]); }); // furniture still shown as Revit drew it
    leafPivots.forEach(function (lf) { piece(lf.inner); }); // door leaves
    return out;
  }
  function floorCullReset() {
    floorHidden.forEach(function (m) { m.visible = true; });
    floorHidden = []; floorPieces = null; floorCullLi = -1;
  }
  function floorCull() {
    var want = PILOT_LOD1 && S.walk && meshReady ? levelOfY(W.floor) : -1;
    if (want === floorCullLi) return;
    floorHidden.forEach(function (m) { m.visible = true; });
    floorHidden = []; floorCullLi = want; dirtyShadow();
    if (want < 0) return;
    if (!floorPieces) floorPieces = floorCullPieces();
    floorPieces.forEach(function (p) {
      if (p.li !== want) p.meshes.forEach(function (m) { if (m.visible) { m.visible = false; floorHidden.push(m); } });
    });
  }
  function furnitureReport() {
    var builders = new Map(), library = new Map(), generatedCabinets = new Set(), integratedChairs = new Set();
    realGroup.children.forEach(function (root) {
      if (root.visible && root.userData.elem != null) builders.set(String(root.userData.elem), root);
      if (root.visible && root.userData.sourceChairs) {
        root.userData.sourceChairs.forEach(function (chair) { integratedChairs.add(String(chair.id)); });
      }
    });
    furniturePilot.loaded.forEach(function (entry) {
      for (var root = entry.target; root && root !== realGroup; root = root.parent) {
        if (root.userData.elem == null) continue;
        var id = String(root.userData.elem), codes = library.get(id) || [];
        if (codes.indexOf(entry.code) === -1) codes.push(entry.code);
        library.set(id, codes);
        break;
      }
    });
    kitchenParts.forEach(function (part) {
      if ((part.replaced || part.rangeReplacement) && part.bucket.elem != null) generatedCabinets.add(String(part.bucket.elem));
    });
    var rows = (D.furniture || []).map(function (f) {
      var id = String(f.id), root = builders.get(id), kind = redressKind(f), b = f.bb;
      var preserved = keepsRevitChair(f) ? 'chair' : keepsRevitDesk(f) ? 'desk' : '';
      var plantStyle = pottedPlantStyle(f);
      var size = b && b.length === 6 ? [b[3] - b[0], b[4] - b[1], b[5] - b[2]].map(function (n) { return +n.toFixed(3); }) : null;
      var room = size && roomTypeAt((b[0] + b[3]) / 2 - CX, b[2] + 0.2, CY - (b[1] + b[4]) / 2);
      var assets = library.get(id) || [];
      var dressed = S.realFurn && S.furn;
      var path = dressed && assets.length ? 'library' :
        dressed && (root || integratedChairs.has(id) || planReplacedIds.has(id) || generatedCabinets.has(id)) ? 'builder' : 'raw';
      var detected = kind || preserved || (plantStyle ? 'plant' : '');
      var reason = null;
      if (path === 'raw') {
        if (!dressed) reason = 'realistic-furniture-off';
        else if (!elemGroups[id]) reason = 'no-element-geometry';
        else if (preserved) reason = 'revit-shape-preserved';
        else if (!detected) reason = 'unclassified';
        else if (!elemTris[id]) reason = 'no-buildable-triangles';
        else reason = 'builder-kept-source';
      }
      return { id: id, family: f.name || '', kind: detected || null,
        confidence: f.kind === detected ? 'exported' : plantStyle ? 'name and size' : detected ? 'name' : 'unknown',
        size: size, room: room || null, path: path, reason: reason, assets: assets };
    });
    var counts = { library: 0, builder: 0, raw: 0 };
    rows.forEach(function (row) { counts[row.path]++; });
    return { libraryStatus: furniturePilot.status, counts: counts, rows: rows };
  }
  function applyRealFurniture() {
    floorCullReset(); // it sets parts' visibility itself: start from what is really shown
    dirtyShadow();
    realGroup.visible = S.realFurn && S.furn;
    kitchenGroup.visible = S.realFurn && S.furn;
    kitchenParts.forEach(function (p) { p.mesh.visible = p.cap.visible = !(p.replaced || p.rangeReplacement) || !S.realFurn; });
    wetOrig.forEach(function (o) { o.visible = !S.realFurn; }); // the Revit fixtures that were replaced
    planLooseGeo.forEach(function (e) { e.g.setIndex(S.realFurn ? e.cut : e.orig); }); // merged Revit furniture in rooms furnished from the plan
    Object.keys(elemGroups).forEach(function (id) { var g = elemGroups[id]; g.visible = !(S.realFurn && g.userData.replaced); });
    if (meshReady) loadFurniturePilot();
  }

  /* Optional catalog models. Placement is measured from the Revit mesh; existing furniture is
     visible while the assets load and for parts that cannot be matched safely. */
  var furniturePilot = { jobs: [], loaded: [], files: {}, status: 'waiting', tried: [] };
  if (/[?&]debug(&|$)/.test(location.search)) window.__pilot = furniturePilot;
  var pilotDir = new URL('furniture/', document.currentScript.src);
  var pilotDisabled = /[?&]debug(&|$)/.test(location.search) && new URLSearchParams(location.search).get('pilot') === 'off';
  /* NITAQ Furniture Library, sofa board 01 (approved 2026-11-30, furniture/index.json). Only a
     standalone sofa (one straight back) takes a library design, NQ-SOF-001 unless ?sofa=NQ-SOF-00x
     asks for another approved one; connected seating (L and U runs, majlis seating) keeps its earlier
     look (the user, 2026-11-30): the L keeps the pilot sectional, the rest the builders. Each keeps
     the Revit footprint (the plan's place, size and orientation); a piece outside the scale limits
     keeps the builder's own look. Phones load the lighter LOD1. */
  var sofaParam = new URLSearchParams(location.search).get('sofa') || '';
  var SOFA_STRAIGHT = /^NQ-SOF-\d{3}$/.test(sofaParam) ? sofaParam : 'NQ-SOF-001';
  /* Chair board 02 (approved 2026-11-30): a single living-room armchair takes NQ-CHR-001, one in a
     bedroom the tub chair NQ-CHR-003, and every dining chair the upholstered NQ-CHR-006 (the user's pick 2026-12-04; it was the curved-back 004), each at its
     place and facing; ?armchair= and ?chair= show another approved design. */
  var libParam = function (k, re, d) { var v = new URLSearchParams(location.search).get(k) || ''; return re.test(v) ? v : d; };
  /* Real furniture (pilot, the user 2026-12-16): artists' models from Poly Haven (CC0, furniture/real/)
     with their own textures, never redressed and never stretched: one uniform scale fits each to its
     Revit footprint. ?real=0 shows the generated library pieces again for comparison. */
  var REAL_ON = !/[?&]real=0(&|$)/.test(location.search);
  var REAL_SWAP = { 'NQ-TBL-003': 'PH-CT01', 'NQ-TBL-004': 'PH-ST01' };
  var ARMCHAIR_LIVING = libParam('armchair', /^NQ-CHR-00[123]$/, REAL_ON ? 'PH-AC01' : 'NQ-CHR-001'), ARMCHAIR_BED = 'NQ-CHR-003';
  var DINING_CHAIR = libParam('chair', /^NQ-CHR-00[456]$/, 'NQ-CHR-006');
  /* Bedroom board 04 (approved 2026-12-04): each bed takes the design for its Revit mattress width,
     king (1.75 m and up) NQ-BED-001 (?bed=NQ-BED-002 for the oak frame), queen NQ-BED-003, single
     NQ-BED-004. The whole frame takes the width the drawn bed always had (W + 16 cm: W is the Revit
     bed at mattress height, frame included), so it never runs into the nightstands beside it; the
     length follows the Revit bed and the headboard height stays within 0.8-1.15 of the design. */
  var BED_KING = libParam('bed', /^NQ-BED-00[12]$/, 'NQ-BED-002'); // the low oak frame (the owner, 2026-12-17: the upholstered 001 read heavy)
  function bedCode(w) { return w >= 1.75 ? BED_KING : w >= 1.45 ? 'NQ-BED-003' : 'NQ-BED-004'; }
  /* The office's own furniture (trial, the owner 2026-12-17): pieces from its SketchUp blocks, converted
     to GLB and kept with the villa data in data/furniture/ (never in git: the repo is public and most
     blocks may not be shared further). Its catalog.json names, per piece, the piece it stands in for
     ("replaces"); without that folder nothing changes. ?own=0 shows the earlier set for comparison. */
  var OWN = {}, OWN_ALL = {};
  function ownPick(book, code) { var k = OWN[code]; return k && book[k] ? k : code; }
  /* Every own piece for a role, the set's own first: a table tries each in turn before the library one,
     so a second coffee table can take the sizes the first does not fit (1.24 m squares, 2026-12-17). */
  function ownAll(book, code) { return (OWN_ALL[code] || []).filter(function (k) { return book[k]; }); }
  var FSET = ((/[?&]fset=([a-z])(&|$)/.exec(typeof location !== 'undefined' ? location.search : '') || [])[1]) || 'a';
  function renderFurnSets(list) {
    var box = $('fsets'), k = $('kFset'); if (!box || list.length < 2) return;
    k.hidden = box.hidden = false; k.textContent = T('fset'); box.innerHTML = '';
    list.forEach(function (id) {
      var b = document.createElement('button'), names = { a: ['أ', 'A'], b: ['ب', 'B'], c: ['ج', 'C'], d: ['د', 'D'] }, nm = names[id] || [id, id.toUpperCase()];
      b.className = 'fin' + (id === FSET ? ' on' : ''); b.dataset.id = id;
      b.textContent = (S.lang === 'ar' ? 'طقم ' + nm[0] : 'Set ' + nm[1]);
      b.onclick = function () { if (id === FSET) return; var u = new URL(location.href); u.searchParams.set('fset', id); location.replace(u.href); };
      box.appendChild(b);
    });
  }
  function loadOwnFurniture(book) {
    if (/[?&]own=0(&|$)/.test(location.search)) return book;
    var dir = new URL('../data/furniture/', pilotDir);
    return fetch(new URL('catalog.json', dir), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (own) {
      /* Furniture sets (the owner, 2026-12-17: variety and quick choices): an entry with "set" belongs to that
         set only, one without belongs to every set; ?fset=b (the panel's buttons) picks the set, a by default.
         A set's own piece replaces the shared one for the same role. */
      var keys = Object.keys(own || {}), sets = new Set(['a']);
      keys.forEach(function (k) { if (own[k] && own[k].set && own[k].replaces) sets.add(String(own[k].set).toLowerCase()); });
      renderFurnSets(Array.from(sets).sort());
      keys.sort(function (p, q) { return (own[p] && own[p].set ? 1 : 0) - (own[q] && own[q].set ? 1 : 0); }).forEach(function (k) {
        var e = own[k];
        if (!e || !e.file || !e.replaces || !Array.isArray(e.bounds)) return;
        if (e.set && String(e.set).toLowerCase() !== FSET) return;
        book[k] = Object.assign({}, e, { code: k, real: true, own: true, file: new URL(e.file, dir).href, lod1: e.lod1 ? new URL(e.lod1, dir).href : null });
        OWN[e.replaces] = k;
        (OWN_ALL[e.replaces] = OWN_ALL[e.replaces] || [])[e.set ? 'unshift' : 'push'](k);
        (Array.isArray(e.tone) ? e.tone : []).forEach(function (t) { REAL_TONE.splice(1, 0, [new RegExp('^' + k + '$'), new RegExp(t[0], 'i'), Object.assign({ avg: t[1] }, t[2] || {})]); }); // its colours to the house palette
      });
      return book;
    }).catch(function () { return book; });
  }
  function bedPilotPlan(bed, book) {
    var code = ownPick(book, bedCode(bed.size[0])), a = book[code];
    if (a && a.own && a.mattress) { // the office's own bed: its mattress to the Revit mattress, its height in step
      // Revit's bed length is its mattress (villa 4067's twin: 1.84 of a 1981 mm bed): the frame adds 12 cm
      // (the owner, 2026-12-18: the single bed read short; its mattress was 1.49 m long)
      var sx = bed.size[0] / a.mattress[0], sz = (bed.size[1] + 0.12) / a.bounds[1];
      if (sx >= 0.8 && sx <= 1.2 && sz >= 0.8 && sz <= 1.2) return Object.assign({}, bed, { key: code, scale: [sx, sz, (sx + sz) / 2] });
      code = bedCode(bed.size[0]); a = book[code]; // too far from its own size: the library bed
    }
    if (a && a.mattress) {
      var s = [(bed.size[0] + 0.16) / a.bounds[0], bed.size[1] / a.bounds[1], Math.min(1.15, Math.max(0.8, bed.size[2] / a.bounds[2]))];
      if (s[0] >= 0.8 && s[0] <= 1.25 && s[1] >= 0.8 && s[1] <= 1.2) return Object.assign({}, bed, { key: code, scale: s });
    }
    var scale = book.bed && bed.size[0] >= 1.45 && bed.size[2] > 0.86 && pilotScale(book.bed, bed.size); // the earlier pilot bed
    return scale ? Object.assign({ key: 'bed', scale: scale }, bed) : null;
  }
  var PILOT_LOD1 = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || Math.min(screen.width, screen.height) < 700 || /[?&]lod1=1(&|$)/.test(location.search); // ?lod1=1: the phone models on a desktop, to check them

  function seatPilotPlans(F, book, noOwn) {
    var r = F.r, w = r.u1 - r.u0, d = r.v1 - r.v0, plans = [];
    F.backs.forEach(function (side) {
      var fu = [1, -1, 0, 0][side], fv = [0, 0, 1, -1][side];
      var width = side < 2 ? d : w, depth = side < 2 ? w : d;
      var u = fu > 0 ? r.u0 : fu < 0 ? r.u1 : (r.u0 + r.u1) / 2;
      var v = fv > 0 ? r.v0 : fv < 0 ? r.v1 : (r.v0 + r.v1) / 2;
      (F.armchair ? [['sofa', F.armchair]] : [['sofa', SOFA_STRAIGHT], ['sectional', 'sectional']]).forEach(function (kc) {
        var key = kc[0], k1 = noOwn ? kc[1] : ownPick(book, kc[1]), code = book[k1] ? k1 : key, asset = book[code], size = [width, depth, F.top];
        if (!asset) return;
        var scale = pilotScale(asset, size);
        if (!scale || (key === 'sofa' && F.backs.length !== 1)) return;
        (key === 'sofa' ? [1] : [1, -1]).forEach(function (hand) {
          var missing = 0, extra = 0, expected = 0, blank = 0;
          for (var row = 0; row < 10; row++) for (var col = 0; col < 12; col++) {
            var x = (col + 0.5) / 12, z = (row + 0.5) / 10;
            var inShape = key === 'sofa' || z <= asset.mainDepth / asset.bounds[1] ||
              (hand > 0 ? x >= 1 - asset.returnWidth / asset.bounds[0] : x <= asset.returnWidth / asset.bounds[0]);
            var across = (x - 0.5) * width, along = z * depth;
            var i = Math.floor((u + fv * across + fu * along - F.m.u0) / CELL);
            var j = Math.floor((v - fu * across + fv * along - F.m.v0) / CELL);
            var occupied = hAt(F.m, i, j) > 0.15;
            if (inShape) { expected++; if (!occupied) missing++; }
            else { blank++; if (occupied) extra++; }
          }
          (F._fit = F._fit || []).push(+(missing / expected).toFixed(2));
          // an armchair's rounded corners leave about a sixth of its box empty (villa 4006 upstairs: 16%)
          if (missing / expected > (F.armchair ? 0.25 : 0.12) || (blank && extra / blank > 0.20)) return;
          // Prefer the orientation whose opening best matches the Revit footprint.
          plans.push({ key: code, origin: [u, v], size: size, yaw: Math.atan2(fu, fv), hand: hand, scale: scale,
            score: missing + extra + Math.abs(scale[0] - 1) + Math.abs(scale[1] - 1) });
        });
      });
    });
    return plans.sort(function (a, b) { return a.score - b.score; })[0];
  }
  function pilotScale(asset, size) {
    var s = size.map(function (v, i) { return v / asset.bounds[i]; });
    if (asset.real) { // one scale for all three axes: a real model keeps its proportions
      var u = Math.min(s[0], s[1]);
      return u >= 0.8 && u <= 1.2 ? [u, u, u] : null;
    }
    return s.every(function (n, i) { return n >= (i === 2 ? 0.69 : 0.75) && n <= 1.25; }) ? s : null;
  }
  function pilotLoader() {
    if (THREE.GLTFLoader) return Promise.resolve(new THREE.GLTFLoader());
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';
      script.onload = function () {
        if (THREE.GLTFLoader) resolve(new THREE.GLTFLoader());
        else reject(new Error('GLTFLoader unavailable'));
      };
      script.onerror = function () { reject(new Error('GLTFLoader failed to load')); };
      document.head.appendChild(script);
    });
  }
  function pilotMaterials() {
    return {
      upholstery: rmat('fabric', 0.65, '#B5A291', 0.96, 'fabric', 0.11),
      linen: rmat('fabric', 0.91, '#EEE6DA', 0.97, 'fabric', 0.13),
      walnut: woodMaterial(true),
      accent: rmat('accent', 0.45, '#A06C50', 0.93, 'fabric', 0.1)
    };
  }
  var finishCache = {};
  var LIB_DEPTH = { fabric: 0.72, boucle: 0.78, stone: 0.72, lacquer: 0.86, enamel: 0.86 };
  function libMaterials(asset) {
    var out = {};
    Object.keys(asset.finishes).forEach(function (role) {
      // own kinds (libFabric, libBoucle): the finish schemes recolour the old pieces' 'fabric', never a catalogue piece's board colour
      // the board colours are sRGB (picked off the renders): linear here, or every fabric renders near white; soft goods and
      // stone a shade deeper again, since the house is lit by its lights and its sky together and would wash them out
      var f = asset.finishes[role];
      // the house's calm palette over the board colours (Codex furniture review + Gemini reference, user 2026-12-06):
      // a bed's cover is ivory linen, not a taupe slab; every metal is the champagne brass; lacquer is satin
      if (asset.type === 'bed' && role === 'cushion') f = { kind: 'fabric', color: '#E8E0D3', rough: 0.97 };
      else if (f.kind === 'metal') f = { kind: 'metal', color: '#B89C70', rough: 0.4 };
      else if (f.kind === 'lacquer') f = { kind: 'lacquer', color: f.color, rough: Math.max(f.rough, 0.3) };
      /* a dining table's marble is one slab, not the floor (the owner, 2026-12-17: the top read as the floor's
         marble): a cool white (warm tints stained the veins orange), veins a fifth longer across a 2.8 m top (scale 2.2, was 1.8, the floor's
         slabs are 1.2 m) and a polished face against the floor's honed 0.27 */
      if (f.kind === 'marble' && asset.type === 'table' && (asset.rooms || []).indexOf('dining') >= 0) f = { kind: 'diningMarble', color: '#F2F2F0', rough: 0.08 };
      var deep = LIB_DEPTH[f.kind] || 1;
      // a bed's linens at their own lightness (the user, 2026-12-16: the beds read as one taupe slab): white
      // sheets and pillows, an oatmeal duvet, and a headboard a shade lighter than before, still the darkest
      if (asset.type === 'bed') {
        if (role === 'linen') { f = { kind: 'fabric', color: '#F3F0EA', rough: 0.95 }; deep = 1; }
        else if (role === 'cushion') { f = { kind: 'fabric', color: '#ECE7DF', rough: 0.97 }; deep = 1; } // a near-white duvet: the bed reads apart from the beige walls
        else if (role === 'upholstery') deep = 0.85;
      }
      var k = f.kind + f.color + f.rough + deep;
      var c = '#' + new THREE.Color(f.color).convertSRGBToLinear().multiplyScalar(deep).getHexString();
      out[role] = finishCache[k] || (finishCache[k] = f.kind === 'wood' ? woodMaterial(true) // the house's one honey oak (the user's choice), as on every other piece
        : f.kind === 'metal' ? rmat('brassD', 0.5, '#B89C70', f.rough, null, 1, 1) // linear as given, like M().metal
        : f.kind === 'stone' ? rmat('stone', 0.8, c, f.rough, 'travertine', 0.7)
        : f.kind === 'marble' ? rmat('stoneTop', 0.93, c, f.rough, 'calacatta', 1.8)
        : f.kind === 'diningMarble' ? rmat('stoneTop', 0.95, c, f.rough, 'calacatta', 2.2)
        : f.kind === 'lacquer' ? rmat('creamL', 0.9, c, f.rough)
        : f.kind === 'enamel' ? rmat('enamel', 0.9, c, f.rough)
        : f.kind === 'steel' ? rmat('steelL', 0.75, c, f.rough, 'brushedSteel', 1.25, 0.68)
        : f.kind === 'glass' ? rmat('ovenGlass', 0.1, c, f.rough, null, 1, 0.2)
        : f.kind === 'leather' ? rmat('leather', 0.4, '#FFFFFF', f.rough, 'leather', 0.45) // the texture is the cognac itself (as at the dining table)
        : f.kind === 'boucle' ? rmat('libBoucle', 0.86, c, f.rough, 'boucle', 0.25)
        : rmat('libFabric', 0.8, c, f.rough, 'fabric', 0.11));
    });
    return out;
  }
  /* A straight run of Revit seat modules along one wall (villa 116: five 0.83 m blocks) is one sofa in
     the real room: the run takes the real sofa, centred on it, its back on the run's back edge, facing
     into the room, at its own size (0.9-1.05). Runs much shorter or longer keep the built modules.
     Phones load its lighter version (lod1, 34k triangles, welded on a 3.5 cm grid). */
  var REAL_SOFA = 'PH-SF01';
  /* A bedroom does not take a sofa (the owner, 2026-12-17: too big and heavy for the room). Its seating
     run becomes two real armchairs (oak frame, camel leather), turned 12 degrees toward each other (30 cm or more
     between them; a shorter run takes one chair), with
     the real side table between them when the run leaves room for it. */
  var BED_CHAIR = 'PH-AC01', BED_SIDE = 'PH-ST01';
  function roomOfRun(r, mid, dm) {
    var L = levelAt(r.mods[0].bb[2] + 0.05), room = null;
    (L.rooms || []).forEach(function (rm) {
      if (!rm.poly) return;
      var pt = r.k ? [mid, dm] : [dm, mid], c = false;
      for (var i = 0, j = rm.poly.length - 1; i < rm.poly.length; j = i++) {
        var pi = rm.poly[i], pj = rm.poly[j];
        if (((pi[1] > pt[1]) !== (pj[1] > pt[1])) && pt[0] < (pj[0] - pi[0]) * (pt[1] - pi[1]) / (pj[1] - pi[1]) + pi[0]) c = !c;
      }
      if (c) room = rm;
    });
    return room;
  }
  function bedroomChairs(r, lo, hi, d0, d1, room, chair, side) {
    // two chairs need 30 cm between their arms; a shorter run takes one chair and the side table beside it
    var len = hi - lo, cw = chair.bounds[0], two = (len - 0.4) / (2 * cw) >= 0.9, s = Math.min(1, two ? (len - 0.4) / (2 * cw) : (len - 0.05) / cw);
    if (s < 0.85 || d1 - d0 < 0.6) return null;
    var dm = (d0 + d1) / 2, rc = room.poly.reduce(function (acc, q) { return acc + q[r.a] / room.poly.length; }, 0);
    var sign = rc > dm ? 1 : -1, backD = (sign > 0 ? d0 : d1) + sign * 0.1, inset = 0.05 + cw * s / 2;
    var gap = two ? len - 2 * inset - cw * s : len - 2 * inset - 0.05; // free run between the chairs, or beside the one chair
    var withTable = side && gap >= side.bounds[0] * 0.85 + 0.1;
    var ux = r.k ? 1 : 0, uz = r.k ? 0 : -1, fx = r.k ? 0 : sign, fz = r.k ? -sign : 0, out = [], tilt = two ? 12 * Math.PI / 180 : 0;
    var T = new THREE.Group(); T.position.y = 0; T.userData.kind = 'seat'; T.userData.realSofa = true;
    function at(t, dd) { var pb = r.k ? [t, dd] : [dd, t]; return P(pb[0], pb[1]); }
    (two ? [[lo + inset, 1], [hi - inset, -1]] : [[lo + inset, 0]]).forEach(function (c) {
      var a = tilt * c[1], gx = fx * Math.cos(a) + ux * Math.sin(a), gz = fz * Math.cos(a) + uz * Math.sin(a), o = at(c[0], backD);
      out.push({ job: { target: T, body: null }, plan: { key: chair.code, origin: [o.x, o.z], yaw: Math.atan2(gx, gz), hand: 1, scale: [s, s, s] } });
    });
    if (withTable) {
      var ts = Math.min(1, (gap - 0.1) / side.bounds[0]), tm = two ? (lo + hi) / 2 : lo + 2 * inset + 0.05 + side.bounds[0] * ts / 2, o2 = at(tm, backD - sign * 0.05);
      out.push({ job: { target: T, body: null }, plan: { key: side.code, origin: [o2.x, o2.z], yaw: Math.atan2(fx, fz), hand: 1, scale: [ts, ts, 1] } });
    }
    return { T: T, list: out };
  }
  function realSofaRuns(asset0, book) {
    var out = [], used = {}, groups = {};
    realGroup.children.forEach(function (G) { if (G.userData.kind === 'seat' && G.userData.elem != null) groups[G.userData.elem] = G; });
    var seats = (D.furniture || []).filter(function (f) { return f.kind === 'seat' && Array.isArray(f.bb) && groups[f.id] && !groups[f.id].userData.realSofaRun; }); // a second pass skips runs already taken
    [0, 1].forEach(function (k) { // k 0: a run along plan y (its depth across x), 1: along plan x
      var a = k ? 1 : 0, b = k ? 0 : 1; // b: the axis the run runs along
      var lines = {};
      seats.forEach(function (f) {
        var d0 = f.bb[a], d1 = f.bb[a + 3];
        if (d1 - d0 > 1.2 || d1 - d0 < 0.6) return;
        var key = Math.round(d0 * 10) + ':' + Math.round(d1 * 10) + ':' + Math.round(f.bb[2] * 2); // one storey: a bedroom stacked on the one below keeps its own run
        (lines[key] || (lines[key] = [])).push(f);
      });
      Object.keys(lines).forEach(function (key) {
        var l = lines[key].sort(function (p, q) { return p.bb[b] - q.bb[b]; }), run = [];
        l.concat([null]).forEach(function (f) {
          if (f && run.length && f.bb[b] - run[run.length - 1].bb[b + 3] < 0.08) { run.push(f); return; }
          if (run.length >= 2) out.push({ k: k, a: a, b: b, mods: run.slice() });
          run = f ? [f] : [];
        });
      });
    });
    var placed = [];
    out.sort(function (p, q) { return q.mods.length - p.mods.length; }).forEach(function (r) {
      if (r.mods.some(function (f) { return used[f.id]; })) return;
      var lo = r.mods[0].bb[r.b], hi = r.mods[r.mods.length - 1].bb[r.b + 3], len = hi - lo;
      var d0 = Math.min.apply(null, r.mods.map(function (f) { return f.bb[r.a]; })), d1 = Math.max.apply(null, r.mods.map(function (f) { return f.bb[r.a + 3]; }));
      var bedRoom = roomOfRun(r, (lo + hi) / 2, (d0 + d1) / 2);
      // a living room's short run the living sofa does not fit (116 second floor: the U's two end pairs): armchairs, as a bedroom's, not the Revit blocks (2026-12-18)
      var livSofa = bedRoom && /^(living|family)$/i.test(bedRoom.type || '') && SALON_LABEL && book && book[SALON_SOFA] && book[SALON_SOFA].own ? book[SALON_SOFA] : null;
      var livShort = !!livSofa && len - 0.05 < livSofa.bounds[0] * 0.85;
      if (bedRoom && (/bedroom/i.test(bedRoom.type || '') || livShort)) {
        // a bedroom chair: the office's own bedroom chair (it stands in for NQ-CHR-003), else its living armchair, else the real one
        var bSide = book && book[ownPick(book, BED_SIDE)], bc = null;
        [book && book[OWN['NQ-CHR-003']], book && book[ownPick(book, BED_CHAIR)], book && book[BED_CHAIR]].some(function (ch, i, all) {
          if (!ch || all.indexOf(ch) < i) return false;
          bc = bedroomChairs(r, lo, hi, d0, d1, bedRoom, ch, null); return !!bc; // two chairs alone: no cube table between them
        });
        if (!bc) return;
        bc.T.position.y = groups[r.mods[0].id].matrix.elements[13]; realGroup.add(bc.T);
        var bcCodes = bc.list.map(function (e) { return e.plan.key; });
        r.mods.forEach(function (f) { used[f.id] = 1; stashSeat(groups[f.id], bcCodes); });
        // the other leg of an L of blocks goes with it: the chairs are the room's seating (no odd module beside them)
        if (!livShort) seats.forEach(function (f2) {
          if (used[f2.id] || !groups[f2.id] || f2.bb[2] > r.mods[0].bb[2] + 0.5 || f2.bb[5] < r.mods[0].bb[2]) return;
          var touch = r.mods.some(function (f) { return f2.bb[0] < f.bb[3] + 0.15 && f2.bb[3] > f.bb[0] - 0.15 && f2.bb[1] < f.bb[4] + 0.15 && f2.bb[4] > f.bb[1] - 0.15; });
          if (!touch) return;
          used[f2.id] = 1; stashSeat(groups[f2.id], bcCodes);
        });
        placed.push.apply(placed, bc.list);
        return;
      }
      // a living room's straight run takes the sofa the owner chose for living rooms (SK-SF02, as in 4067), not the older grey one (116, 2026-12-18)
      var asset = asset0;
      if (bedRoom && /^(living|family)$/i.test(bedRoom.type || '') && SALON_LABEL && book && book[SALON_SOFA] && book[SALON_SOFA].own) asset = book[SALON_SOFA];
      var W = asset.bounds[0], cut = null, s = Math.min(1.05, Math.max(0.9, (len - 0.3) / W));
      var squeeze = 0, ends = null;
      if (asset.own) { // the office's own sofa: as made, never cut; a longer run takes a side table at each end
        s = Math.min(1.05, Math.max(0.85, (len - 0.05) / W));
        // centred on the run; no side tables of its own (Revit's own small tables stand at the ends already)
        var spare = len - W * s;
        if (spare < -0.05 || spare > 1.8) return;
      } else if (len > W * 1.05 + 1.2) return;
      else if (len < W * 0.9 + 0.1) { // a shorter run: the same sofa with its middle module taken out (two seats)
        var Ws = W - (SOFA_CUT[1] - SOFA_CUT[0]);
        cut = SOFA_CUT; s = Math.min(1.05, Math.max(0.8, (len - 0.05) / Ws));
        if (len < Ws * 0.8) { // a bedroom's two blocks (1.5-2.1 m): the two seats narrowed, the arms as made, the depth from the blocks
          if (len < 1.5) return;
          s = Math.min(1, Math.max(0.8, (d1 - d0) / asset.bounds[1]));
          squeeze = Math.round((len - 0.05) / s * 20) / 20;
          if (squeeze < 1.7) return;
        }
      } else if (r.mods.length < 3) return;
      // the room is on the side away from the nearer wall: the room polygon's centre decides
      var mid = (lo + hi) / 2, dm = (d0 + d1) / 2, L = levelAt(r.mods[0].bb[2] + 0.05), room = null;
      (L.rooms || []).forEach(function (rm) {
        if (!rm.poly) return;
        var pt = r.k ? [mid, dm] : [dm, mid], c = false;
        for (var i = 0, j = rm.poly.length - 1; i < rm.poly.length; j = i++) {
          var pi = rm.poly[i], pj = rm.poly[j];
          if (((pi[1] > pt[1]) !== (pj[1] > pt[1])) && pt[0] < (pj[0] - pi[0]) * (pt[1] - pi[1]) / (pj[1] - pi[1]) + pi[0]) c = !c;
        }
        if (c) room = rm;
      });
      if (!room || !/living|majlis|family/i.test(room.type || '')) return;
      var rc = room.poly.reduce(function (acc, q) { return [acc[0] + q[r.a] / room.poly.length, 0]; }, [0, 0])[0];
      var sign = rc > dm ? 1 : -1, backD = sign > 0 ? d0 : d1; // plan direction the sofa faces, across the run
      var pb = r.k ? [mid, backD] : [backD, mid], fp = r.k ? [0, sign] : [sign, 0];
      var o = P(pb[0], pb[1]), fx = fp[0], fz = -fp[1]; // scene: z = -(plan y)
      var G0 = groups[r.mods[0].id], base = G0.matrix.elements[13];
      var T = new THREE.Group(); T.position.y = base; T.userData.kind = 'seat'; T.userData.realSofa = true; realGroup.add(T);
      r.mods.forEach(function (f) { used[f.id] = 1; stashSeat(groups[f.id], [asset.code]); });
      placed.push({ job: { target: T, body: null }, plan: { key: asset.code, origin: [o.x, o.z], yaw: Math.atan2(fx, fz), hand: 1, scale: [s, s, s], cut: cut, squeeze: squeeze } });
      if (ends) [-1, 1].forEach(function (k) {
        var eb = r.k ? [mid + k * ends.off, backD + sign * 0.03] : [backD + sign * 0.03, mid + k * ends.off], eo = P(eb[0], eb[1]);
        placed.push({ job: { target: T, body: null }, plan: { key: ends.asset.code, origin: [eo.x, eo.z], yaw: Math.atan2(fx, fz), hand: 1, scale: [ends.s, ends.s, ends.s] } });
      });
    });
    return placed;
  }
  /* The majlis as a modern salon (the owner, 2026-12-17, with the office's own sofa): every straight run
     of Revit seat blocks in a majlis, at any angle (villa 116: two runs on 40-degree walls), takes the
     sofa centred on it, its back on the run's back line, facing into the room, with a side table at each
     end where the run leaves room. The blocks' majlis seating goes; the rug and coffee tables stay. A run
     that bends (an L or U of blocks) keeps the majlis seating. */
  /* The same for a living room's runs that stand at an angle (villa 116 ground floor: a curved sectional of
     blocks along a bent wall, the owner 2026-12-17: one sofa family in the room, not modules beside a sofa).
     A bent group of blocks is split into its straight legs; a leg of 2.4 m or more takes the sofa, and in a
     living room the short curved pieces left between the sofas go (no side tables are added there). */
  /* The seat at a bed's foot (villa 4067: a bench of two Revit sofa blocks between the bed and the TV) as
     the office's sofa, as wide as the bed (the owner, 2026-12-18), its back 15 cm off the foot, facing the TV. */
  // the furthest (k 1) or nearest (k -1) reach of a group's meshes along f from c, each mesh by its own box corners
  function alongExt(G, c, f, skipLow, k) {
    var best = k > 0 ? -Infinity : Infinity, gb = new THREE.Box3().setFromObject(G), q = new THREE.Vector3();
    G.updateMatrixWorld(true);
    G.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      var g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); var bb = g.boundingBox;
      if (skipLow && new THREE.Box3().copy(bb).applyMatrix4(o.matrixWorld).max.y < gb.min.y + 0.05) return;
      for (var i = 0; i < 8; i++) {
        q.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld);
        var d = (q.x - c.x) * f.x + (q.z - c.z) * f.z; best = k > 0 ? Math.max(best, d) : Math.min(best, d);
      }
    });
    return isFinite(best) ? best : (k > 0 ? -Infinity : Infinity);
  }
  function bedFootSofas(book) {
    var A = SALON_LABEL && book && book[SALON_SOFA], out = [];
    if (!A || !A.own) return out;
    var seats = realGroup.children.filter(function (G) { return G.userData.kind === 'seat' && G.userData.room === 'bedroom' && G.userData.elem != null && !G.userData.realSofaRun; })
      .map(function (G) { return { G: G, b: new THREE.Box3().setFromObject(G) }; }).filter(function (e) { return !e.b.isEmpty(); });
    var beds = realGroup.children.filter(function (G) { return G.userData.kind === 'bed' && G.userData.front; }).map(function (G) { return { G: G, b: new THREE.Box3().setFromObject(G) }; });
    var seen = new Set();
    seats.forEach(function (e0) {
      if (seen.has(e0)) return;
      var cl = [e0], q = [e0]; seen.add(e0);
      while (q.length) { var e = q.pop(); seats.forEach(function (o) { if (!seen.has(o) && o.b.clone().expandByScalar(0.06).intersectsBox(e.b)) { seen.add(o); cl.push(o); q.push(o); } }); }
      var cb = new THREE.Box3(); cl.forEach(function (x) { cb.union(x.b); });
      var cc = cb.getCenter(new THREE.Vector3());
      beds.some(function (bd) {
        var f = bd.G.userData.front.clone().setY(0).normalize(), side = new THREE.Vector3(-f.z, 0, f.x), bc = bd.b.getCenter(new THREE.Vector3()), bs = bd.b.getSize(new THREE.Vector3());
        var hl = (Math.abs(f.x) * bs.x + Math.abs(f.z) * bs.z) / 2, hw = (Math.abs(side.x) * bs.x + Math.abs(side.z) * bs.z) / 2;
        var fit = bd.G.userData.bedFit; // the mattress, not the box with the nightstands
        if (fit) { var hd = new THREE.Vector3(fit.head[0], 0, fit.head[1]).applyMatrix4(bd.G.matrixWorld); hd.y = bc.y; bc = hd.addScaledVector(f, fit.L / 2); hl = fit.L / 2; hw = fit.W / 2; }
        var d = cc.clone().sub(bc), along = d.dot(f), lat = Math.abs(d.dot(side));
        if (along < hl || along - hl > 1.6 || lat > hw || Math.abs(cb.min.y - bd.b.min.y) > 0.3) return false;
        var s = Math.max(0.75, Math.min(1, hw * 2 / A.bounds[0])); // as wide as the bed
        // measured along the bed's own axis from each piece's own box (not the world box: a bed at 40 degrees,
        // villa 116 upstairs, has a world box far longer than the bed and the sofa went 1 m past it); a rug
        // under the bed (under 5 cm) does not count as the bed's foot
        var near = Infinity; cl.forEach(function (x) { near = Math.min(near, alongExt(x.G, bc, f, false, -1)); });
        var foot = alongExt(bd.G, bc, f, true, 1); // the frame and the throw past the mattress
        var o = bc.clone().addScaledVector(f, Math.max(hl + 0.27, foot + 0.1, near)); // the library bed is 12 cm longer than the mattress, and its throw hangs past it // where Revit has the seat, clear of the bed's foot
        var T = new THREE.Group(); T.position.y = cl[0].G.matrix.elements[13]; T.userData.kind = 'seat'; T.userData.realSofa = true; realGroup.add(T);
        cl.forEach(function (x) { stashSeat(x.G, [A.code]); });
        out.push({ job: { target: T, body: null }, plan: { key: A.code, origin: [o.x, o.z], yaw: Math.atan2(f.x, f.z), hand: 1, scale: [s, s, s] } });
        if (window.__walk) (window.__walk.bedFoot = window.__walk.bedFoot || []).push({ room: bd.G.userData.elem, s: +s.toFixed(2), bedW: +(hw * 2).toFixed(2), gap: +(near - hl).toFixed(2), o: [o.x, o.y, o.z].map(function (v) { return +v.toFixed(2); }), f: [+f.x.toFixed(2), +f.z.toFixed(2)] });
        return true;
      });
    });
    return out;
  }
  /* A Revit seat taken out for a library piece is kept aside, not thrown away: if that piece's model fails to
     load (a missing file, bounds that do not match, a phone without its lod1) the Revit seat comes back, so a
     room is never left without its seating (GPT review 2026-12-18). */
  var seatStash = [], salonCodes = [], salonShort = false;
  function stashSeat(G, codes) {
    if (!G || G.userData.realSofaRun) return;
    seatStash.push({ G: G, codes: codes, kids: G.children.slice() });
    G.children.slice().forEach(function (c) { G.remove(c); }); G.userData.realSofaRun = true;
  }
  function unstashSeats(code) {
    seatStash = seatStash.filter(function (e) {
      if (e.codes.indexOf(code) < 0) return true;
      e.kids.forEach(function (c) { e.G.add(c); }); e.G.userData.realSofaRun = false; return false;
    });
  }
  var SALON_LABEL = !/[?&]salon=0(&|$)/.test(location.search), SALON_SOFA = 'SK-SF02'; // the office's sofa the owner chose for living sectionals and the bed's foot (2026-12-18) // ?salon=0: open plan seating keeps the Revit blocks (before 2026-12-18)
  function majlisSalon(asset, book, living) {
    var placed = [], groups = {}, side = !living && book && book[ownPick(book, BED_SIDE)], RT = living ? /^(living|family)$/ : /^majlis$/, labelRooms = {};
    var sec = living && SALON_LABEL && book && book[SALON_SOFA] && book[SALON_SOFA].own ? book[SALON_SOFA] : null;
    /* An open-plan living L of Revit modules (villa 4067) as one sectional of the office's sofa (the owner,
       2026-12-18: the Revit layout, size and seat count, not two loose sofas; the modules read as cartoon
       boxes): each leg one or two sofa sections, the joint between two sections without arms (the arm cut
       off the model: cutModel folds it onto the cushion edge), the long leg from the corner with its arm on
       the wall side, the return leg starting at its front, open towards it, its arm at the far end. */
    function sectional(run, group, mx, my, ux, uy, nx, ny, b0, e0, e1) {
      var A = sec, W0 = A.bounds[0], ARM = A.arm || 0.24, PW = W0 - ARM, len = e1 - e0, ret = feet.length > 0;
      var others = group.filter(function (m) { return run.indexOf(m) < 0; }), cEnd = 0;
      if (others.length) { var ot = 0; others.forEach(function (m) { ot += ((m.c[0] - mx) * ux + (m.c[1] - my) * uy) / others.length; }); cEnd = Math.abs(ot - e0) < Math.abs(ot - e1) ? -1 : 1; }
      if (ret && cEnd) { var fb = feet[0], ft = (fb.cx - mx) * ux + (fb.cy - my) * uy; cEnd = Math.abs(ft - e0) < Math.abs(ft - e1) ? -1 : 1; }
      var k = len - 0.05 >= 2 * PW * 0.82 ? 2 : 1, // two sections when they fit at 82% or more: the Revit seat count (a 3.9 m leg of four modules)
        one = ret && cEnd ? PW : W0;
      var s = Math.min(1.05, (len - 0.05) / (k === 2 ? 2 * PW : one));
      if (s < 0.82) return false;
      var yaw = Math.atan2(nx, -ny), Xx = Math.cos(yaw), Xy = Math.sin(yaw); // the model's +x in plan
      var span = function (cut) { var f = function (x) { return !cut || x <= cut[0] ? x : x <= cut[1] ? cut[0] : x - (cut[1] - cut[0]); }; return [f(-W0 / 2), f(W0 / 2)]; };
      var armCut = function (d) { return (d * ux * Xx + d * uy * Xy) > 0 ? [W0 / 2 - ARM, W0 / 2 + 0.1, 'drop'] : [-W0 / 2 - 0.1, -W0 / 2 + ARM, 'drop']; }; // the arm towards plan direction d*u
      var dir = cEnd || -1; // the corner lies towards dir*u; the sections run from it the other way (no corner: from e0, centred)
      var pieces = k === 2 ? [armCut(-dir), armCut(dir)] : [ret && cEnd ? armCut(dir) : null]; // two: the joint open; a return: open at the corner
      var lens = pieces.map(function (c) { var sp = span(c); return (sp[1] - sp[0]) * s; }), total = lens.reduce(function (a, b) { return a + b; }, 0);
      /* Two sections meet edge to edge: the cut is a clean plane in the crease beside the arm, so the joint reads as
         one more seam between cushions. (They used to run 5 cm into each other to hide a torn edge, and the
         two layers of cloth fought in patches, the owner 2026-12-24.) A return's open end goes LAP into the long leg. */
      var LAP = 0.06;
      var t = !cEnd ? (e0 + e1) / 2 - total / 2 : dir < 0 ? e0 + 0.02 - (ret ? LAP : 0) : e1 - 0.02 + (ret ? LAP : 0); // a return into the long leg's front
      var base = groups[run[0].f.id].matrix.elements[13];
      var T = new THREE.Group(); T.position.y = base; T.userData.kind = 'seat'; T.userData.realSofa = true; realGroup.add(T);
      var tA = Infinity, tB = -Infinity;
      pieces.forEach(function (c, i) {
        var Lp = lens[i], Lr = Lp, tc = dir < 0 ? t + Lr / 2 : t - Lr / 2; t = dir < 0 ? t + Lp : t - Lp; // Lr: its real length
        tA = Math.min(tA, tc - Lr / 2); tB = Math.max(tB, tc + Lr / 2);
        var px = mx + ux * tc + nx * b0, py = my + uy * tc + ny * b0, o = P(px, py); // cutModel centres the cut model again
        placed.push({ job: { target: T, body: null }, plan: { key: A.code, origin: [o.x, o.z], yaw: yaw, hand: 1, scale: [s, s, s], cut: c } });
      });
      var bcx = mx + ux * (tA + tB) / 2 + nx * b0, bcy = my + uy * (tA + tB) / 2 + ny * b0;
      feet.push({ cx: bcx, cy: bcy, ux: ux, uy: uy, nx: nx, ny: ny, hw: (tB - tA) / 2, d: (A.depth || A.bounds[1]) * s });
      if (window.__walk) (window.__walk.salon = window.__walk.salon || []).push({ code: A.code, sectional: pieces.length, ret: ret, corner: cEnd, len: +len.toFixed(2), s: +s.toFixed(2), cuts: pieces });
      return true;
    }
    realGroup.children.forEach(function (G) { if (G.userData.kind === 'seat' && G.userData.elem != null) groups[G.userData.elem] = G; });
    var mods = (D.furniture || []).filter(function (f) { return (f.kind === 'seat' || (SALON_LABEL && !f.kind)) && Array.isArray(f.bb) && groups[f.id] && !groups[f.id].userData.realSofaRun; }).map(function (f) { // an export without kinds (villa 4067): the seat the viewer built

      var c = [(f.bb[0] + f.bb[3]) / 2, (f.bb[1] + f.bb[4]) / 2], L = levelAt(f.bb[2] + 0.05), room = null;
      (L.rooms || []).forEach(function (rm) {
        if (!rm.poly || !RT.test(rm.type || '')) return;
        for (var i = 0, j = rm.poly.length - 1, inside = false; i < rm.poly.length; j = i++) {
          var pi = rm.poly[i], pj = rm.poly[j];
          if (((pi[1] > c[1]) !== (pj[1] > c[1])) && c[0] < (pj[0] - pi[0]) * (c[1] - pi[1]) / (pj[1] - pi[1]) + pi[0]) inside = !inside;
        }
        if (inside) room = rm;
      });
      if (!room && SALON_LABEL) { // an open plan (villa 4067 ground floor: no room outlines, only "Living" / "Majlis" labels): the nearest label names the room
        var lt = groups[f.id].userData.room || '', lk = L.id + ':' + lt; // the room the seat was built for (its label)
        if (living && lt === 'bedroom' && /\bsofa \d+ module\b/i.test(f.name || '')) lt = 'living', lk = L.id + ':suite'; // touching blocks make the group // a master suite's sitting room ("Sitting" reads as a bedroom): its modular sectional takes the living sectional
        if (RT.test(lt)) room = labelRooms[lk] || (labelRooms[lk] = { type: lt, poly: null });
      }
      return room && { f: f, c: c, room: room };
    }).filter(Boolean);
    if (window.__walk) (window.__walk.salonTry = window.__walk.salonTry || []).push({ living: !!living, code: asset.code, seats: (D.furniture || []).filter(function (f) { return f.kind === 'seat'; }).length, groups: Object.keys(groups).length, mods: mods.map(function (m) { return m.f.id + ':' + m.room.type; }) });
    var seen = new Set(), feet = [];
    mods.forEach(function (m0) { // blocks that touch (centres under 1.25 m apart) make one run
      if (seen.has(m0)) return;
      var run = [m0], q = [m0]; seen.add(m0);
      var touch = function (o, m) { return Math.hypot(o.c[0] - m.c[0], o.c[1] - m.c[1]) < 1.25 || (!o.room.poly && o.f.bb[0] < m.f.bb[3] + 0.08 && o.f.bb[3] > m.f.bb[0] - 0.08 && o.f.bb[1] < m.f.bb[4] + 0.08 && o.f.bb[4] > m.f.bb[1] - 0.08); };
      while (q.length) { var m = q.pop(); mods.forEach(function (o) { if (!seen.has(o) && o.room === m.room && touch(o, m)) { seen.add(o); run.push(o); q.push(o); } }); }
      if (run.length < 3) return;
      if (living && !run[0].room.poly && !sec) return; // without the office's sofa an open-plan living sectional keeps the Revit modules (the owner, 2026-12-18: two loose sofas did not suit the room)
      var legs = [run];
      feet = []; // the sofas already set in this group: a later leg stops short of them (an L or U corner)
      if (living || !run[0].room.poly) { // straight legs: the largest set of touching blocks within 25 cm of one line, again and again
        legs = []; var rest = run.slice();
        while (rest.length >= 3) {
          var best = null;
          rest.forEach(function (a) { rest.forEach(function (b) {
            var L2 = Math.hypot(b.c[0] - a.c[0], b.c[1] - a.c[1]); if (a === b || L2 > 1.25 || L2 < 0.3) return;
            var ux2 = (b.c[0] - a.c[0]) / L2, uy2 = (b.c[1] - a.c[1]) / L2;
            var on = rest.filter(function (m) { return Math.abs(-(m.c[0] - a.c[0]) * uy2 + (m.c[1] - a.c[1]) * ux2) < 0.25; })
              .sort(function (p, q) { return ((p.c[0] - a.c[0]) * ux2 + (p.c[1] - a.c[1]) * uy2) - ((q.c[0] - a.c[0]) * ux2 + (q.c[1] - a.c[1]) * uy2); });
            var i0 = on.indexOf(a), lo2 = i0, hi2 = i0; // the touching stretch through a
            while (lo2 > 0 && touch(on[lo2], on[lo2 - 1])) lo2--;
            while (hi2 < on.length - 1 && touch(on[hi2], on[hi2 + 1])) hi2++;
            var seg = on.slice(lo2, hi2 + 1); if (!best || seg.length > best.length) best = seg;
          }); });
          if (!best || best.length < 3) break;
          legs.push(best); rest = rest.filter(function (m) { return best.indexOf(m) < 0; });
        }
        var sofaHere = false;
        var keepLeg = []; // a full leg the sofa could not take keeps its Revit blocks (only the short pieces between sofas go)
        legs.forEach(function (leg) { salonShort = false; if (salonRun(leg, run)) sofaHere = true; else if (!salonShort) keepLeg = keepLeg.concat(leg); });
        if (sofaHere) run.forEach(function (m) { if (keepLeg.indexOf(m) < 0) stashSeat(groups[m.f.id], salonCodes); }); // the short pieces left between the sofas go
        if (sofaHere && !run[0].room.poly) (D.furniture || []).forEach(function (f) { // a block of the same seating labelled for the next room (4067: the majlis end block by "Dining / Game") goes with it
          var G = groups[f.id]; if (!G || G.userData.realSofaRun || !Array.isArray(f.bb)) return;
          if (!run.some(function (m) { var b = m.f.bb; return Math.abs(b[2] - f.bb[2]) < 0.3 && f.bb[0] < b[3] + 0.08 && f.bb[3] > b[0] - 0.08 && f.bb[1] < b[4] + 0.08 && f.bb[4] > b[1] - 0.08; })) return;
          stashSeat(G, salonCodes);
        });
        return;
      }
      salonRun(run);
    });
    function salonRun(run, group) {
      var A = living && sec ? sec : asset; if (salonCodes.indexOf(A.code) < 0) salonCodes.push(A.code); // an open-plan living sectional: the office's sofa in sections (below)
      var mx = 0, my = 0; run.forEach(function (m) { mx += m.c[0] / run.length; my += m.c[1] / run.length; });
      var sxx = 0, sxy = 0, syy = 0; run.forEach(function (m) { var dx = m.c[0] - mx, dy = m.c[1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; });
      var ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      if (!run[0].room.poly) ang = Math.round(ang / (Math.PI / 2)) * Math.PI / 2; // square blocks of an open plan: the run is square to the plan (a wider end block tilts the fit)
      var ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
      var t0 = Infinity, t1 = -Infinity, off = 0;
      run.forEach(function (m) { var dx = m.c[0] - mx, dy = m.c[1] - my, t = dx * ux + dy * uy; t0 = Math.min(t0, t); t1 = Math.max(t1, t); off = Math.max(off, Math.abs(dx * nx + dy * ny)); });
      if (off > 0.3) return false; // it bends: the majlis seating stays
      var rp = run[0].room.poly || (group || run).map(function (m) { return m.c; }), rx = 0, ry = 0; rp.forEach(function (p) { rx += p[0] / rp.length; ry += p[1] / rp.length; }); // no outline: the middle of the whole group (an L or U faces its inside)
      if ((rx - mx) * nx + (ry - my) * ny < 0) { nx = -nx; ny = -ny; } // n: into the room
      var len = t1 - t0 + 0.8, W = A.bounds[0], D0 = 0.83; // the blocks are ~0.83 m deep, the ends ~0.8 m along
      if (!run[0].room.poly) { // square blocks of an open plan: the back line and the ends from the blocks themselves
        var b0 = Infinity, e0 = Infinity, e1 = -Infinity;
        run.forEach(function (m) { [[0, 1], [3, 1], [0, 4], [3, 4]].forEach(function (ij) { var dx = m.f.bb[ij[0]] - mx, dy = m.f.bb[ij[1]] - my, t = dx * ux + dy * uy; b0 = Math.min(b0, dx * nx + dy * ny); e0 = Math.min(e0, t); e1 = Math.max(e1, t); }); });
        D0 = -2 * b0; t0 = e0 + 0.4; t1 = e1 - 0.4; len = e1 - e0;
        var A0 = A, fitAt = function (lo, hi) { // the sofa on [lo, hi]: does it clear the sofas already set?
          var tc2 = (lo + hi) / 2, cx = mx + ux * tc2 + nx * b0, cy = my + uy * tc2 + ny * b0, hw = (hi - lo) / 2, dp = (A.depth || A.bounds[1]) * 1.05; // depth: the sofa's body; its bounds take in a throw hanging to the floor in front, which left a return 35 cm off the long leg (4067, 2026-12-24)
          return feet.filter(function (q) { // separating axes of two rectangles: the four sides
            var A = [[ux, uy, hw, 0], [nx, ny, dp / 2, dp / 2]], B = [[q.ux, q.uy, q.hw, 0], [q.nx, q.ny, q.d / 2, q.d / 2]];
            var ca = [cx + nx * dp / 2, cy + ny * dp / 2], cb = [q.cx + q.nx * q.d / 2, q.cy + q.ny * q.d / 2];
            return A.concat(B).every(function (ax) {
              var ext = function (R) { return R.reduce(function (sum, r) { return sum + Math.abs(r[0] * ax[0] + r[1] * ax[1]) * r[2]; }, 0) + R[1][3] * 0; };
              var dist = Math.abs((cb[0] - ca[0]) * ax[0] + (cb[1] - ca[1]) * ax[1]);
              return dist < ext(A) + ext(B) + (A0 === sec ? 0.01 : 0.1); // 10 cm clear at a corner between two sofas (their cushions never touch the other's arm); a sectional's sections meet
            });
          })[0];
        };
        for (var guard = 0, hit2; guard < 80 && (hit2 = fitAt(e0, e1)); guard++) { // step the end nearer the sofa in the way
          var mid2 = (e0 + e1) / 2, qt = (hit2.cx - mx) * ux + (hit2.cy - my) * uy;
          if (qt < mid2) e0 += 0.03; else e1 -= 0.03;
        }
        if (fitAt(e0, e1)) return false;
        t0 = e0 + 0.4; t1 = e1 - 0.4; len = e1 - e0;
        if (A === sec) return sectional(run, group, mx, my, ux, uy, nx, ny, b0, e0, e1);
      }
      var withT = false, s = 0, cut = null;
      if (living && len < 2.4) { salonShort = true; return false; } // a short curved piece between the sofas (villa 116): it goes with them
      if (Array.isArray(A.seams)) { // a long sofa of equal seat units: whole units come out of its middle, the rest within 0.9-1.05
        var sm = A.seams, unit = sm[1] - sm[0];
        for (var n = 0; n < sm.length && !s; n++) {
          var sn = (len - 0.05) / (W - n * unit);
          if (sn > 1.05 || sn < 0.9) continue;
          s = sn; if (n) { var i0 = Math.round((sm.length - 1 - n) / 2); cut = [sm[i0], sm[i0 + n]]; }
        }
        if (!s && !run[0].room.poly && len - 0.05 > W * 1.05 && len - 0.05 < W * 1.05 + 0.8) s = 1.05; // a wall a little longer than the whole sofa (4067 majlis: 6.5 m): the whole sofa, centred
        if (!s) return false;
        W -= cut ? cut[1] - cut[0] : 0;
      } else {
        withT = side && (len - 2 * (side.bounds[0] + 0.15)) / W >= 0.85;
        s = Math.min(1, withT ? (len - 2 * (side.bounds[0] + 0.15)) / W : (len - 0.05) / W);
        if (s < 0.85) return false;
      }
      var tc = (t0 + t1) / 2, bx = mx + ux * tc - nx * D0 / 2, by = my + uy * tc - ny * D0 / 2; // back line, centre of the run
      feet.push({ cx: bx, cy: by, ux: ux, uy: uy, nx: nx, ny: ny, hw: W * s / 2, d: A.bounds[1] * s });
      if (window.__walk) (window.__walk.salon = window.__walk.salon || []).push({ code: A.code, room: run[0].room.type, blocks: run.length, len: +len.toFixed(2), s: +s.toFixed(2), cut: cut, back: [+bx.toFixed(2), +by.toFixed(2)], n: [+nx.toFixed(2), +ny.toFixed(2)] });
      var base = groups[run[0].f.id].matrix.elements[13], yaw = Math.atan2(nx, -ny); // scene: z = -(plan y)
      var T = new THREE.Group(); T.position.y = base; T.userData.kind = 'seat'; T.userData.realSofa = true; realGroup.add(T);
      run.forEach(function (m) { stashSeat(groups[m.f.id], [A.code]); });
      var o = P(bx, by);
      placed.push({ job: { target: T, body: null }, plan: { key: A.code, origin: [o.x, o.z], yaw: yaw, hand: 1, scale: [s, s, s], cut: cut } });
      if (withT) [-1, 1].forEach(function (k) {
        var d = W * s / 2 + 0.08 + side.bounds[0] / 2, e = P(bx + k * ux * d + nx * 0.03, by + k * uy * d + ny * 0.03);
        placed.push({ job: { target: T, body: null }, plan: { key: side.code, origin: [e.x, e.z], yaw: yaw, hand: 1, scale: [1, 1, 1] } });
      });
      return true;
    }
    return placed;
  }
  /* The Feathers sofa is three modules on one base: two ends (arm and a wide seat) and a 0.74 m middle
     (its seat seams at x -0.39 / +0.34, its back seams at -0.37 / +0.37). Taking the middle out gives
     the two-seat of the same family (2.65 m) for bedrooms and the shorter living runs: every vertex
     right of the cut moves left by its width, those inside fold onto the seam (the base and the back
     are the same profile all along, so the join closes), and the feet inside it go. Built once and
     shared by every short sofa (its geometry is baked to the model's own frame). */
  var SOFA_CUT = [-0.395, 0.38], SOFA_ARM = 0.27, sofaCuts = new Map(); // just outside every middle seam: no sliver of the middle cushions is left
  // squeeze: the two-seat's width (model units) when it must be narrower still; the seats between the
  // arms take it (a narrower cushion), the arms keep their own shape
  /* A mesh cut on the plane x = at, straight through its triangles (side 1: the part below stays, -1: above). Dropping
     whole triangles left a torn, saw-toothed edge at every open end (the owner, 2026-12-24). cap: the open end is closed
     with a face of the same cloth, from the section's own outline. */
  function clipAtX(g, idx, at, side, cap) {
    var names = Object.keys(g.attributes), src = names.map(function (n) { return g.attributes[n]; }), out = names.map(function () { return []; }), seg = [];
    var pos = g.attributes.position, get = ['getX', 'getY', 'getZ', 'getW'];
    function vert(i, j, t) { // vertex i, or the point t of the way from i to j
      src.forEach(function (at2, k) { for (var c = 0; c < at2.itemSize; c++) { var u = at2[get[c]](i); out[k].push(t ? u + (at2[get[c]](j) - u) * t : u); } });
    }
    for (var n = 0; n < idx.length; n += 3) {
      var tri = [idx[n], idx[n + 1], idx[n + 2]], d = tri.map(function (v) { return (at - pos.getX(v)) * side; }); // >= 0 stays
      if (d[0] < 0 && d[1] < 0 && d[2] < 0) continue;
      var poly = [], cross = [];
      for (var e = 0; e < 3; e++) {
        var f = (e + 1) % 3;
        if (d[e] >= 0) poly.push([tri[e], tri[e], 0]);
        if ((d[e] >= 0) !== (d[f] >= 0)) { var t = d[e] / (d[e] - d[f]); poly.push([tri[e], tri[f], t]); cross.push([pos.getZ(tri[e]) + (pos.getZ(tri[f]) - pos.getZ(tri[e])) * t, pos.getY(tri[e]) + (pos.getY(tri[f]) - pos.getY(tri[e])) * t]); }
      }
      if (cross.length === 2) seg.push(cross);
      for (var q = 1; q + 1 < poly.length; q++) [poly[0], poly[q], poly[q + 1]].forEach(function (v) { vert(v[0], v[1], v[2]); });
    }
    if (!out[0].length) return null;
    if (cap && seg.length > 2) {
      var z0 = Infinity, z1 = -Infinity; seg.forEach(function (c) { z0 = Math.min(z0, c[0][0], c[1][0]); z1 = Math.max(z1, c[0][0], c[1][0]); });
      var N = 96, prev = null;
      for (var i = 0; i <= N; i++) { // the outline's lowest and highest point across the depth
        var z = z0 + (z1 - z0) * Math.min(0.9995, Math.max(0.0005, i / N)), lo = Infinity, hi = -Infinity;
        seg.forEach(function (c) { var u = c[0], v = c[1]; if ((u[0] - z) * (v[0] - z) > 0 || u[0] === v[0]) return; var y = u[1] + (v[1] - u[1]) * (z - u[0]) / (v[0] - u[0]); lo = Math.min(lo, y); hi = Math.max(hi, y); });
        var cur = hi > lo ? [z, lo, hi] : null;
        if (prev && cur) {
          var quad = [[prev[0], prev[1]], [cur[0], cur[1]], [cur[0], cur[2]], [prev[0], prev[2]]];
          (side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).forEach(function (w) {
            names.forEach(function (nm, k) {
              if (nm === 'position') out[k].push(at, quad[w][1], quad[w][0]);
              else if (nm === 'normal') out[k].push(side, 0, 0);
              else if (/^uv/.test(nm)) out[k].push(quad[w][0], quad[w][1]);
              else for (var c = 0; c < src[k].itemSize; c++) out[k].push(1);
            });
          });
        }
        prev = cur;
      }
    }
    var res = new THREE.BufferGeometry();
    names.forEach(function (nm, k) { res.setAttribute(nm, new THREE.Float32BufferAttribute(out[k], src[k].itemSize)); });
    res.computeBoundingBox(); return res;
  }
  function cutModel(model, cut, squeeze) {
    var key = cut.join(':') + ':' + (squeeze || 0); if (sofaCuts.has(model) && sofaCuts.get(model)[key]) return sofaCuts.get(model)[key];
    model.updateMatrixWorld(true);
    var a = cut[0], b = cut[1], w = b - a, out = new THREE.Group(), root = model.matrixWorld.clone().invert();
    model.traverse(function (o) {
      if (!o.isMesh) return;
      var g = o.geometry.clone().applyMatrix4(root.clone().multiply(o.matrixWorld)), pa = g.attributes.position;
      g.computeBoundingBox();
      if (g.boundingBox.min.x >= a && g.boundingBox.max.x <= b) return; // a foot under the middle module
      if (cut[2] === 'drop') { // an arm cut off an end: its faces go (folded flat they stood up as a board at the joint, 4067 living)
        var ix = g.index ? g.index.array : null, nT = (ix ? ix.length : pa.count) / 3, keep = [];
        // loose pieces (a scatter pillow, a throw: under 0.9 m) lying over the arm go whole, so the joint shows no torn pillow (2026-12-18)
        var par = new Int32Array(pa.count), find = function (v) { while (par[v] !== v) { par[v] = par[par[v]]; v = par[v]; } return v; }, join = function (p, q) { p = find(p); q = find(q); if (p !== q) par[p] = q; };
        for (var v = 0; v < pa.count; v++) par[v] = v;
        var seenPos = {};
        for (v = 0; v < pa.count; v++) { var hk = Math.round(pa.getX(v) * 1e4) + ',' + Math.round(pa.getY(v) * 1e4) + ',' + Math.round(pa.getZ(v) * 1e4); if (seenPos[hk] != null) join(v, seenPos[hk]); else seenPos[hk] = v; }
        var tri = function (t2) { return ix ? [ix[3 * t2], ix[3 * t2 + 1], ix[3 * t2 + 2]] : [3 * t2, 3 * t2 + 1, 3 * t2 + 2]; };
        for (var t = 0; t < nT; t++) { var tv = tri(t); join(tv[0], tv[1]); join(tv[1], tv[2]); }
        var bb = {};
        for (v = 0; v < pa.count; v++) { var r = find(v), e = bb[r] || (bb[r] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]), X = pa.getX(v), Y = pa.getY(v), Z = pa.getZ(v); e[0] = Math.min(e[0], X); e[1] = Math.max(e[1], X); e[2] = Math.min(e[2], Y); e[3] = Math.max(e[3], Y); e[4] = Math.min(e[4], Z); e[5] = Math.max(e[5], Z); }
        var gone = {};
        Object.keys(bb).forEach(function (r) { var e = bb[r]; if (Math.max(e[1] - e[0], e[3] - e[2], e[5] - e[4]) < 0.9 && e[1] > a + 0.05 && e[0] < b - 0.05) gone[r] = 1; }); // reaching well into the arm (a seat cushion stops at it)
        for (t = 0; t < nT; t++) {
          var tv2 = tri(t), i0 = tv2[0], i1 = tv2[1], i2 = tv2[2];
          if (gone[find(i0)]) continue;
          keep.push(i0, i1, i2);
        }
        var right = b >= g.boundingBox.max.x - 1e-4 || a > 0, whole = Math.max(g.boundingBox.max.x - g.boundingBox.min.x, 0) > 1.5;
        g = clipAtX(g, keep, right ? a : b, right ? 1 : -1, whole); // the arm on the right goes: what lies left of a stays; on the left: right of b
        if (!g) return;
        pa = g.attributes.position;
      }
      for (var i = 0; i < pa.count; i++) { var x = pa.getX(i); pa.setX(i, x > b ? x - w : x > a ? a : x); }
      pa.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
      var m = new THREE.Mesh(g, o.material); m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow;
      out.add(m);
    });
    var box = new THREE.Box3().setFromObject(out), sh = -(box.min.x + box.max.x) / 2; // centred again
    out.children.forEach(function (m) { m.geometry.translate(sh, 0, 0); });
    var H = (box.max.x - box.min.x) / 2, Ht = squeeze ? squeeze / 2 : H;
    if (Ht < H) {
      var inner = H - SOFA_ARM, k = (Ht - SOFA_ARM) / inner;
      out.children.forEach(function (m) {
        var q = m.geometry.attributes.position;
        for (var i = 0; i < q.count; i++) { var x = q.getX(i), ax = Math.abs(x); q.setX(i, ax < inner ? x * k : Math.sign(x) * (Ht - (H - ax))); }
        q.needsUpdate = true; m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
      });
    }
    var c = sofaCuts.get(model) || {}; c[key] = out; sofaCuts.set(model, c);
    return out;
  }
  /* The house's own colours are written as linear values (a builder hex goes in unconverted), so a real
     model's colour texture is read the same way or its linen turns tan beside them; ?realLin=0 decodes
     it as sRGB instead, for comparison. */
  var REAL_LIN = !/[?&]realLin=0(&|$)/.test(location.search);
  /* A Revit TV (the arch model's display, one black screen) that stands with nothing under it, its
     bottom 0.35-1.0 m off the floor, gets the real media cabinet below it: one scale (0.7-1) so its top
     stays under the screen and it is wider than the screen, the screen over its back third, facing
     away from a wall behind the screen or, free-standing, towards the nearer seating. */
  /* Decor (the owner, 2026-12-17: "كمل تطوير على الفرش"): the office's floor lamp beside a sofa's arm,
     its shade over the seat, and a floor plant at the sofa's other end, in living rooms and the majlis
     only, and only where the spot is clear: inside the room 20 cm or more from its walls, 90 cm from a
     door opening, clear of every Revit piece left standing, of the other sofas and of decor already
     placed. At most two lamps and two plants a room. ?decor=0 leaves them out. */
  var DECOR_LAMP = 'decor-lamp', DECOR_PLANT = 'decor-plant', PLANT_SCALE = 1.35, decorRooms = 0;
  function decorPieces(sofas, book) {
    if (typeof location !== 'undefined' && /[?&]decor=0(&|$)/.test(location.search)) return [];
    var lampK = ownPick(book, DECOR_LAMP), plantK = ownPick(book, DECOR_PLANT), lamp = book[lampK], plant = book[plantK];
    if (lamp && !lamp.own) lamp = null; if (plant && !plant.own) plant = null;
    if ((!lamp && !plant) || (PILOT_LOD1 && !((lamp && lamp.lod1) || (plant && plant.lod1)))) return [];
    var groups = {}, out = [], placedPts = [], count = {};
    realGroup.children.forEach(function (G) { if (G.userData.elem != null) groups[G.userData.elem] = G; });
    var feet = sofas.filter(function (e) { var a = book[e.plan.key]; return a && a.type === 'sofa'; }).map(function (e) {
      var a = book[e.plan.key], p = e.plan, y = p.yaw, w = a.bounds[0] * p.scale[0] * (p.cut ? 0.7 : 1), d = a.bounds[1] * p.scale[2];
      return { e: e, o: [p.origin[0], p.origin[1]], u: [Math.cos(y), -Math.sin(y)], f: [Math.sin(y), Math.cos(y)], w: w, d: d, base: e.job.target.position.y, yaw: y };
    });
    function segDist(px, py, a, b) {
      var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0;
      return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
    }
    function clear(sx, sz, r, base) { // a scene point (x, z) on the floor at height base, free within r; returns the room or null
      var x = sx + CX, y = CY - sz, L = levelAt(base + 0.05), room = null;
      (L.rooms || []).forEach(function (rm) { if (rm.poly && /^(living|family|majlis)$/.test(rm.type || '') && inPoly(x, y, rm.poly)) room = rm; });
      if (!room) return null;
      for (var i = 0, j = room.poly.length - 1; i < room.poly.length; j = i++) if (segDist(x, y, room.poly[j], room.poly[i]) < r + 0.2) return null;
      if ((L.doorOpenings || []).some(function (s) { return segDist(x, y, s[0], s[1]) < r + 0.9; })) return null;
      var hit = (D.furniture || []).some(function (f) {
        if (!Array.isArray(f.bb) || Math.abs(f.bb[2] - base) > 1.2) return false;
        var G = groups[f.id]; if (G && (G.userData.realSofaRun || !G.children.length)) return false; // a cleared seat block is gone
        return x > f.bb[0] - r && x < f.bb[3] + r && y > f.bb[1] - r && y < f.bb[4] + r;
      });
      if (hit) return null;
      if (feet.some(function (s) {
        if (Math.abs(s.base - base) > 1) return false;
        var qx = sx - s.o[0], qz = sz - s.o[1], a = qx * s.u[0] + qz * s.u[1], d = qx * s.f[0] + qz * s.f[1];
        return Math.abs(a) < s.w / 2 + r && d > -r && d < s.d + r;
      })) return null;
      if (placedPts.some(function (q) { return Math.abs(q[2] - base) < 1 && Math.hypot(q[0] - sx, q[1] - sz) < r + q[3] + 0.1; })) return null;
      return room;
    }
    function put(key, asset, s, ox, oz, yaw, base, pt, r) {
      var T = new THREE.Group(); T.position.y = base; T.userData.kind = 'decor'; realGroup.add(T);
      out.push({ job: { target: T, body: null }, plan: { key: key, origin: [ox, oz], yaw: yaw, hand: 1, scale: [s, s, s] } });
      placedPts.push([pt[0], pt[1], base, r]);
    }
    feet.sort(function (p, q) { return q.w - p.w; }).forEach(function (s) {
      var lampSide = 0;
      if (lamp) [1, -1].some(function (side) {
        var bx = s.o[0] + s.u[0] * side * (s.w / 2 + 0.2) + s.f[0] * 0.28, bz = s.o[1] + s.u[1] * side * (s.w / 2 + 0.2) + s.f[1] * 0.28;
        var room = clear(bx, bz, 0.17, s.base), id = room && (room._decorKey || (room._decorKey = 'r' + (++decorRooms)));
        if (!room || (count['L' + id] || 0) >= 2) return false;
        var y = side > 0 ? s.yaw + Math.PI : s.yaw, lx = [Math.cos(y), -Math.sin(y)], lz = [Math.sin(y), Math.cos(y)]; // the shade (+x) over the seat
        put(lampK, lamp, 1, bx - (lx[0] * -0.26 + lz[0] * 0.165), bz - (lx[1] * -0.26 + lz[1] * 0.165), y, s.base, [bx, bz], 0.17);
        count['L' + id] = (count['L' + id] || 0) + 1; lampSide = side; return true;
      });
      if (plant) (lampSide ? [-lampSide] : [1, -1]).some(function (side) {
        var r = 0.21 * PLANT_SCALE, bx = s.o[0] + s.u[0] * side * (s.w / 2 + r + 0.08) + s.f[0] * (r + 0.05), bz = s.o[1] + s.u[1] * side * (s.w / 2 + r + 0.08) + s.f[1] * (r + 0.05);
        var room = clear(bx, bz, r, s.base), id = room && (room._decorKey || (room._decorKey = 'r' + (++decorRooms)));
        if (!room || (count['P' + id] || 0) >= 2) return false;
        var dz = plant.bounds[1] * PLANT_SCALE / 2;
        put(plantK, plant, PLANT_SCALE, bx - s.f[0] * dz, bz - s.f[1] * dz, s.yaw, s.base, [bx, bz], r);
        count['P' + id] = (count['P' + id] || 0) + 1; return true;
      });
    });
    return out;
  }
  var REAL_TV = 'PH-TV01';
  var tvZones = [];
  function dropTrisIn(box, list) { // the triangles wholly inside a world box leave each mesh's index (and its plan-cut twin); returns how many left
    var v = new THREE.Vector3(), total = 0;
    list.forEach(function (o) {
      var g = o.geometry, pa = g.attributes.position; if (!pa || (g.groups && g.groups.length)) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(box)) return;
      var inside = new Uint8Array(pa.count), any = false;
      for (var i = 0; i < pa.count; i++) if (box.containsPoint(v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld))) inside[i] = 1, any = true;
      if (!any) return;
      var filt = function (idx) {
        var n = idx ? idx.count : pa.count, keep = [], cut = 0;
        for (var t = 0; t < n; t += 3) {
          var a = idx ? idx.getX(t) : t, b2 = idx ? idx.getX(t + 1) : t + 1, c2 = idx ? idx.getX(t + 2) : t + 2;
          if (inside[a] && inside[b2] && inside[c2]) { cut++; total++; continue; }
          keep.push(a, b2, c2);
        }
        return cut ? new THREE.BufferAttribute(pa.count > 65535 ? new Uint32Array(keep) : new Uint16Array(keep), 1) : idx;
      };
      // a mesh switched between its Revit and plan-cut index keeps the very index object its twin holds, so the
      // switch (and the audit) still knows it (villa 116: a screen behind a bed's head, 2026-12-18)
      var cur = g.index, twin = null;
      planLooseGeo.forEach(function (e) { if (e.g === g) { var wasCut = cur === e.cut, wasOrig = cur === e.orig; e.orig = filt(e.orig); e.cut = filt(e.cut); twin = wasCut ? e.cut : wasOrig ? e.orig : twin; } });
      var ni = twin || filt(cur); if (ni !== cur) g.setIndex(ni);
    });
    return total;
  }
  function realTvUnits(asset, alt) {
    var pts = [], v = new THREE.Vector3(), out = [];
    if (!archScreenMat) return out;
    scene.updateMatrixWorld(true);
    scene.traverse(function (o) {
      if (!o.isMesh || o.material !== archScreenMat) return;
      var p = o.geometry.attributes.position;
      for (var i = 0; i < p.count; i++) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).clone());
    });
    var cl = []; // one cluster per screen (its vertices sit only on its edges): close across, within a storey's band
    pts.forEach(function (q) {
      var c = cl.find(function (c) { return q.y > c.min.y - 1.2 && q.y < c.max.y + 1.2 && Math.hypot(q.x - (c.min.x + c.max.x) / 2, q.z - (c.min.z + c.max.z) / 2) < 1.6; });
      if (c) c.expandByPoint(q); else cl.push(new THREE.Box3(q.clone(), q.clone()));
    });
    var meshes = []; scene.traverse(function (o) { if (o.isMesh && o.visible && o.material !== archScreenMat) meshes.push(o); });
    var seats = realGroup.children.filter(function (g) { return g.userData.kind === 'seat'; }).map(function (g) { return new THREE.Box3().setFromObject(g); }).filter(function (b) { return !b.isEmpty(); });
    var pieces = realGroup.children.concat(kitchenGroup.children).map(function (g) { return new THREE.Box3().setFromObject(g); }).filter(function (b) { return !b.isEmpty(); });
    var rc = new THREE.Raycaster();
    var beds = realGroup.children.filter(function (g) { return g.userData.kind === 'bed'; }).map(function (g) { return new THREE.Box3().setFromObject(g); }).filter(function (q) { return !q.isEmpty(); });
    var screens = []; scene.traverse(function (o) { if (o.isMesh && o.material === archScreenMat) screens.push(o); });
    cl.forEach(function (b) {
      // a screen drawn on the wall right behind a bed's head (villa 116 upstairs) read as a black headboard
      // (the owner, 2026-12-17): it goes
      if (beds.some(function (q) { return q.clone().expandByVector(new THREE.Vector3(0.25, 0, 0.25)).intersectsBox(b) && b.min.y < q.max.y + 0.8; })) {
        dropTrisIn(b.clone().expandByScalar(0.06), screens); return;
      }
      var sx = b.max.x - b.min.x, sz = b.max.z - b.min.z, w = Math.max(sx, sz), t = Math.min(sx, sz);
      if (w < 0.9 || w > 2.6 || t > 0.15) return;
      var L = levelAt(b.min.y + 0.05), fy = L.elevation + (L._slabTop || 0), lift = b.min.y - fy;
      if (lift < 0.35 || lift > 1.0) return;
      var c = b.getCenter(new THREE.Vector3()), along = sx >= sz ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      var nrm = sx >= sz ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      // nothing under the screen already (a Revit console, a built cabinet); the TV's own low stand
      // (villa 116: a brass base 0.17 m high under the whole set) disappears inside the cabinet, so only
      // something standing more than 0.3 m off the floor at both ends counts
      var full = [-0.4, 0.4].every(function (k) {
        var o = c.clone().addScaledVector(along, k * w); o.y = b.min.y - 0.02;
        rc.set(o, new THREE.Vector3(0, -1, 0)); rc.near = 0; rc.far = lift + 0.2;
        var h = rc.intersectObjects(meshes, false)[0];
        return h && h.distance < lift - 0.3;
      });
      if (full) return;
      var wall = [1, -1].map(function (sg) { // a wall right behind the screen on this side?
        rc.set(c.clone().addScaledVector(nrm, sg * (t / 2 + 0.08)), nrm.clone().multiplyScalar(sg)); rc.near = 0; rc.far = 0.3; // from clear of the set's own back
        return !!rc.intersectObjects(meshes, false)[0];
      });
      var face;
      if (wall[0] !== wall[1]) face = wall[0] ? -1 : 1;
      else if (!wall[0]) { // free-standing: towards the nearer seating
        var best = [Infinity, Infinity];
        seats.forEach(function (s) {
          var sc = s.getCenter(new THREE.Vector3()); if (Math.abs(sc.y - c.y) > 2) return;
          var d = sc.clone().sub(c), side = d.dot(nrm) > 0 ? 0 : 1; best[side] = Math.min(best[side], d.length());
        });
        if (!isFinite(best[0]) && !isFinite(best[1])) return;
        face = best[0] <= best[1] ? 1 : -1;
      } else return;
      // the office's own unit first; where it is too narrow or too tall for this screen, the earlier one
      var fitS = function (u) { return Math.min(1, (lift - 0.04) / u.bounds[2], (w + 0.9) / u.bounds[0]); };
      for (var ci = 0, cands = alt ? [asset, alt] : [asset]; ci < cands.length; ci++) {
      var A = cands[ci], s = fitS(A);
      if (s < 0.7) continue;
      var f = nrm.clone().multiplyScalar(face), depth = A.bounds[1] * s;
      var plane = c.clone().addScaledVector(f, -(t / 2 + depth / 3)); // the screen over the back third
      var mid = plane.clone().addScaledVector(f, depth / 2);
      // a cabinet may run up to 35% longer than its height allows: wider than the screen, and past the TV's own
      // low base (villa 116: a brass stand wider than a 2 m cabinet) so that base hides inside it
      var sx0 = Math.max(s, (w + 0.22) / A.bounds[0]);
      var sxs = [sx0, s * 1.15, s * 1.25, s * 1.35].filter(function (v, k) { return k === 0 || v > sx0; }).filter(function (v) { return v <= s * 1.351; });
      var sx = sxs.find(function (sx) {
        if (A.bounds[0] * sx < w + 0.2) return false;
        // never into a piece already there (villa 116 upstairs: a TV on the wall right above a bed's head)
        var half = along.clone().multiplyScalar(A.bounds[0] * sx / 2 - 0.02).add(f.clone().multiplyScalar(depth / 2 - 0.02));
        var foot = new THREE.Box3(new THREE.Vector3(mid.x - Math.abs(half.x), fy + 0.05, mid.z - Math.abs(half.z)), new THREE.Vector3(mid.x + Math.abs(half.x), fy + A.bounds[2] * s, mid.z + Math.abs(half.z)));
        if (pieces.some(function (p) { return p.intersectsBox(foot); })) return false;
        // a low ledge under the TV as wide as the cabinet (villa 116 upstairs: a 12 cm white plinth) is the
        // designer's own TV unit: it stays as drawn; anything narrower (the TV's own base) hides in the cabinet
        return ![-1, 1].every(function (k) {
          var o = mid.clone().addScaledVector(along, k * (A.bounds[0] * sx / 2 - 0.05)); o.y = fy + 0.4;
          rc.set(o, new THREE.Vector3(0, -1, 0)); rc.near = 0; rc.far = 0.45;
          var h = rc.intersectObjects(meshes, false)[0]; return h && 0.4 - h.distance > 0.03;
        });
      });
      if (!sx) continue;
      // the drawn TV's own base under the screen (villa 116: a 12 cm white plinth, a brass foot) goes: the cabinet
      // is the TV unit now (the owner, 2026-12-17: the old plinth showed under the new unit)
      // in front of the wall only: from just behind the screen to 75 cm into the room, so nothing in the room on
      // the wall's other side is touched (GPT review 2026-12-18)
      var zBack = wall[0] || wall[1] ? t / 2 + 0.1 : 0.75, zFront = 0.75, zc = c.clone().addScaledVector(f, (zFront - zBack) / 2);
      var zone = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(zc.x, (fy + b.min.y) / 2 - 0.01, zc.z),
        along.clone().multiplyScalar(w + 0.7).add(nrm.clone().multiplyScalar(zFront + zBack)).add(new THREE.Vector3(0, b.min.y - fy - 0.02, 0)));
      zone.min.y = fy - 0.02;
      dropTrisIn(zone, meshes.filter(function (o) { return o.userData.bk; })); tvZones.push([zone.min.toArray(), zone.max.toArray()].map(function (q) { return q.map(function (x) { return +x.toFixed(2); }); }));
      var T = new THREE.Group(); T.position.y = fy; T.userData.kind = 'tvunit'; T.userData.realTv = true; realGroup.add(T);
      out.push({ job: { target: T, body: null }, plan: { key: A.code, origin: [plane.x, plane.z], yaw: Math.atan2(f.x, f.z), hand: 1, scale: [sx, s, s] } });
      break;
      }
    });
    return out;
  }
  function realMaterial(m) { // an artist's material as it came, cut with the house and lit like the rest
    m.clippingPlanes = [cutPlane]; m.clipShadows = true;
    m.envMapIntensity = m.metalness > 0.5 ? 1 : 0.7;
    if (REAL_LIN && m.map) { m.map.encoding = THREE.LinearEncoding; m.map.needsUpdate = true; m.needsUpdate = true; }
    return m;
  }
  /* One palette for the whole house (user 2026-12-16, "تنسيق ألوان كاملة"): an artist's model keeps
     its texture (grain, weave, creases) but is brought to the house's own colours, so a downloaded
     walnut, a black leather or a chrome foot no longer stands apart from the honey oak, the greige
     linen and the champagne brass of everything else. Each texture's average is measured once and the
     material's colour scales it onto the target (the house colour as rendered: its hex times its
     procedural texture, ~0.93). ?realTone=0 shows the models as they came. */
  var REAL_TONE_ON = !/[?&]realTone=0(&|$)/.test(location.search);
  var REAL_TONE = [ // [catalogue code, material name, target average 0-255 or a fixed finish]
    [/./, /chrome|steel|metal(?!ness)/i, { brass: true }],                       // every foot and frame: champagne brass
    // the coffee table (PH-CT01) too (the owner, 2026-12-18: its pale oak stood apart from the house's honey wood)
    [/^PH-(TV01|ST01|CT01)$/, /./, { avg: [122, 88, 56] }],                            // cabinet and side table: a soft honey oak (a straight x2 of the walnut read orange)
    [/^PH-AC01$/, /legs|wood/i, { avg: [131, 86, 44] }],
    [/^PH-AC01$/, /pillow|seat|cushion|leather/i, { avg: [150, 112, 80], leather: true }], // black leather -> camel leather
    [/^PH-LC01$/, /wood|frame|shell/i, { avg: [131, 86, 44] }],
    [/^PH-LC01$/, /./, { avg: [150, 112, 80], leather: true }],
    [/^PH-SF01$/, /./, { avg: [186, 175, 158] }]                                  // the sofa: the house's greige linen
  ];
  var toneAvg = new Map();
  function textureAverage(t) {
    if (toneAvg.has(t)) return toneAvg.get(t);
    var a = null;
    try {
      var c = document.createElement('canvas'); c.width = c.height = 16;
      var x = c.getContext('2d'); x.drawImage(t.image, 0, 0, 16, 16);
      var d = x.getImageData(0, 0, 16, 16).data, r = 0, g = 0, b = 0;
      for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      a = [r / 256, g / 256, b / 256];
    } catch (e) { a = null; }
    toneAvg.set(t, a); return a;
  }
  function toneReal(m, code) {
    if (!REAL_TONE_ON || m.userData.toned) return m;
    var rule = REAL_TONE.filter(function (r) { return r[0].test(code) && r[1].test(m.name || ''); })[0];
    if (!rule) return m;
    var t = rule[2]; m.userData.toned = true;
    if (t.brass) { m.map = null; m.metalnessMap = m.roughnessMap = null; m.color.set('#B89C70'); m.metalness = 1; m.roughness = 0.4; m.envMapIntensity = 1; m.needsUpdate = true; return m; }
    // catalogue options (2026-12-18): rough, a matte cloth for a satin that read as plastic; plain, drop the texture
    if (t.plain) { m.map = null; if (m.sheen) m.sheen = 0; if (m.clearcoat) m.clearcoat = 0; } // a texture with its lighting baked in (creases, pink glints): a plain cloth
    if (t.rough != null) { m.roughness = t.rough; m.roughnessMap = null; m.metalness = 0; m.metalnessMap = null; }
    if (!m.map) { m.color.setRGB(t.avg[0] / 255, t.avg[1] / 255, t.avg[2] / 255); m.needsUpdate = true; return m; }
    var a = textureAverage(m.map); if (!a) return m;
    var k = function (i) { return Math.min(8, Math.max(0.25, t.avg[i] / Math.max(4, a[i]))); };
    m.color.setRGB(k(0), k(1), k(2));
    if (t.leather) { m.metalness = 0; m.metalnessMap = null; m.roughness = 0.55; m.envMapIntensity = 0.7; }
    m.needsUpdate = true;
    return m;
  }
  /* A folded throw across the foot of every library bed, over the duvet and down both sides: the layer a
     made bed has (sheets, duvet, throw) and the one warm accent in a bedroom of whites and taupe. */
  var bedThrowMat = null;
  // A folded throw across the foot of the bed that lies on the duvet: its top follows the duvet's own surface
  // (found by casting down onto it) and its ends fall over the sides, so it never floats as a slab.
  function addBedThrow(model, duvet) {
    var box = new THREE.Box3(), hits = []; model.updateMatrixWorld(true);
    model.traverse(function (m) { if (m.isMesh && m.material === duvet) { box.expandByObject(m); hits.push(m); } });
    if (box.isEmpty()) return;
    model.userData.bedThrow = true;
    bedThrowMat = bedThrowMat || rmat('bedThrow', 0.3, '#5F574E', 0.97, 'fabric', 0.1).clone();
    bedThrowMat.side = THREE.DoubleSide; bedThrowMat.clippingPlanes = [cutPlane]; // a clone keeps a frozen copy of the cut plane
    var ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    var NX = 22, NZ = 9, NF = 4, d = 0.5, lift = 0.014, drop = Math.min(0.22, (box.max.y - box.min.y) * 0.9);
    var z0 = box.max.z - 0.1 - d, x0 = box.min.x + 0.03, x1 = box.max.x - 0.03;
    var pos = [], cols = NX + 2 * NF, ok = true;
    for (var j = 0; j < NZ && ok; j++) {
      var z = z0 + d * j / (NZ - 1), row = [];
      for (var i = 0; i < NX; i++) {
        var x = x0 + (x1 - x0) * i / (NX - 1), o = new THREE.Vector3(x, box.max.y + 1, z).applyMatrix4(model.matrixWorld);
        ray.set(o, down.clone().transformDirection(model.matrixWorld));
        var h = ray.intersectObjects(hits, false)[0];
        if (!h) { ok = false; break; }
        row.push(new THREE.Vector3().copy(h.point).applyMatrix4(inv).y + lift);
      }
      if (!ok) break;
      var L = row[0], R = row[NX - 1], k;
      for (k = NF; k >= 1; k--) { var s = k / NF; pos.push(box.min.x - 0.012 * s - 0.008, L - drop * s * s * 0.15 - drop * s * 0.85, z); }
      for (i = 0; i < NX; i++) pos.push(x0 + (x1 - x0) * i / (NX - 1) + (i === 0 ? -0.018 : i === NX - 1 ? 0.018 : 0), row[i], z);
      for (k = 1; k <= NF; k++) { s = k / NF; pos.push(box.max.x + 0.012 * s + 0.008, R - drop * s * s * 0.15 - drop * s * 0.85, z); }
    }
    if (!ok) return;
    var idx = [];
    for (j = 0; j < NZ - 1; j++) for (i = 0; i < cols - 1; i++) {
      var a = j * cols + i, b = a + 1, c = a + cols, e = c + 1; idx.push(a, c, b, b, c, e);
    }
    var g = new THREE.BufferGeometry();
    var uv = []; for (i = 0; i < pos.length; i += 3) uv.push(pos[i] + (pos[i] < x0 ? -1 : pos[i] > x1 ? 1 : 0) * (box.max.y - pos[i + 1]), pos[i + 2]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    var m = new THREE.Mesh(g, bedThrowMat); m.castShadow = m.receiveShadow = true; model.add(m);
  }
  /* An own bed whose platform stands far past its mattress (Bed.skp: 32 cm a side) would run into the
     Revit nightstands, which stand beside the mattress: everything past the mattress edge m is drawn
     in to t, so the mattress and duvet keep their shape and the frame reads as a slim border. */
  // inner: material names of a layer under the duvet (a white sheet); it is drawn in to half of t so its folds
  // stay under the duvet's (villa 116, SK-BED02: squeezed into the same 8 cm they poked through as white shards)
  function trimSides(model, m, t, inner) {
    var half = 0, inRe = inner ? new RegExp(inner) : null;
    model.traverse(function (o) { if (o.isMesh) { o.geometry.computeBoundingBox(); half = Math.max(half, -o.geometry.boundingBox.min.x, o.geometry.boundingBox.max.x); } });
    if (half <= m + t) return half;
    var k0 = t / (half - m);
    model.traverse(function (o) {
      if (!o.isMesh) return;
      var k = inRe && inRe.test((o.material && o.material.name) || '') ? k0 * 0.5 : k0;
      var q = o.geometry.attributes.position, n = o.geometry.attributes.normal, v = new THREE.Vector3();
      for (var i = 0; i < q.count; i++) {
        var x = q.getX(i), ax = Math.abs(x);
        if (ax <= m) continue;
        q.setX(i, Math.sign(x) * (m + (ax - m) * k));
        if (n) { v.set(n.getX(i) / k, n.getY(i), n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } // a squeeze along x tilts the normals the other way
      }
      q.needsUpdate = true; if (n) n.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
    });
    return m + t;
  }
  /* A catalog piece's loose cloth (the owner's SK-SF02, 4067 first-floor lounge 2026-12-18: its throw ran
     from the seat to the floor in torn folds, its fringe lay on the floor in 160 loose shreds). tidy.drop:
     material names whose meshes go; tidy.keepLargest: material names whose mesh keeps only its largest
     connected piece (the sofa's body), every loose shred of the same cloth goes. ?tidy=0 keeps them. */
  var TIDY_ON = !/[?&]tidy=0(&|$)/.test(location.search);
  function keepLargestPiece(g) {
    var pa = g.attributes.position, ix = g.index ? g.index.array : null, nv = pa.count, nT = (ix ? ix.length : nv) / 3;
    var par = new Int32Array(nv), find = function (v) { while (par[v] !== v) { par[v] = par[par[v]]; v = par[v]; } return v; };
    var join = function (p, q) { p = find(p); q = find(q); if (p !== q) par[p] = q; }, tri = function (t) { return ix ? [ix[3 * t], ix[3 * t + 1], ix[3 * t + 2]] : [3 * t, 3 * t + 1, 3 * t + 2]; };
    for (var v = 0; v < nv; v++) par[v] = v;
    var seen = {};
    for (v = 0; v < nv; v++) { var hk = Math.round(pa.getX(v) * 1e4) + ',' + Math.round(pa.getY(v) * 1e4) + ',' + Math.round(pa.getZ(v) * 1e4); if (seen[hk] != null) join(v, seen[hk]); else seen[hk] = v; }
    for (var t = 0; t < nT; t++) { var a = tri(t); join(a[0], a[1]); join(a[1], a[2]); }
    var cnt = {}, best = -1, bn = 0;
    for (v = 0; v < nv; v++) { var r = find(v); cnt[r] = (cnt[r] || 0) + 1; if (cnt[r] > bn) { bn = cnt[r]; best = r; } }
    var keep = [];
    for (t = 0; t < nT; t++) { var b = tri(t); if (find(b[0]) === best) keep.push(b[0], b[1], b[2]); }
    if (keep.length < nT * 3) { g.setIndex(keep); g.computeBoundingBox(); g.computeBoundingSphere(); }
    return nT - keep.length / 3;
  }
  function tidyModel(model, tidy) {
    var drop = tidy.drop ? new RegExp(tidy.drop) : null, big = tidy.keepLargest ? new RegExp(tidy.keepLargest) : null, gone = [], cut = 0;
    model.traverse(function (o) {
      if (!o.isMesh) return;
      var nm = (o.material && o.material.name) || '';
      if (drop && drop.test(nm)) gone.push(o);
      else if (big && big.test(nm)) cut += keepLargestPiece(o.geometry);
    });
    gone.forEach(function (o) { o.parent.remove(o); });
    // tidy.clipSide {mat, x}: a throw's part hanging over the bed's side (past |x|) goes, the part lying on the
    // bed stays (the owner 2026-12-18, SK-BED02: drawn in with the sides it crumpled)
    var cs = tidy.clipSide, csRe = cs && new RegExp(cs.mat), clipped = 0;
    if (cs) model.traverse(function (o) {
      if (!o.isMesh || !csRe.test((o.material && o.material.name) || '')) return;
      var g = o.geometry, pa = g.attributes.position, ix = g.index ? g.index.array : null, nT = (ix ? ix.length : pa.count) / 3, keep = [];
      for (var t = 0; t < nT; t++) {
        var a = ix ? ix[3 * t] : 3 * t, b = ix ? ix[3 * t + 1] : 3 * t + 1, c = ix ? ix[3 * t + 2] : 3 * t + 2;
        var cx3 = (pa.getX(a) + pa.getX(b) + pa.getX(c)) / 3, cz3 = (pa.getZ(a) + pa.getZ(b) + pa.getZ(c)) / 3;
        if ((cs.x != null && Math.abs(cx3) > cs.x) || (cs.z != null && cz3 > cs.z)) { clipped++; continue; } // z: everything toward the foot (a throw), the cushion by the pillows stays
        keep.push(a, b, c);
      }
      g.setIndex(keep); g.computeBoundingBox(); g.computeBoundingSphere();
    });
    if (window.__walk) (window.__walk.tidy = window.__walk.tidy || []).push({ dropped: gone.length, shreds: cut, clipped: clipped });
  }
  function placePilotModel(gltf, mat, asset, entries) {
    if (asset.tidy && TIDY_ON) tidyModel(gltf.scene, asset.tidy);
    if (asset.trim) asset = Object.assign({}, asset, { bounds: [2 * trimSides(gltf.scene, asset.trim[0], asset.trim[1], TIDY_ON && asset.trimInner), asset.bounds[1], asset.bounds[2]] });
    if (asset.finishes) mat = libMaterials(asset);
    var model = gltf.scene, bounds = new THREE.Box3().setFromObject(model), roles = new Set();
    if (asset.real) {
      model.traverse(function (mesh) {
        if (!mesh.isMesh) return;
        mesh.material = toneReal(realMaterial(mesh.material), asset.code); mesh.material.userData.realCode = asset.code;
        mesh.castShadow = mesh.receiveShadow = true;
      });
      mat = null;
    }
    var expected = asset.bounds;
    if (bounds.isEmpty() || bounds.min.x < -expected[0] / 2 - 0.005 || bounds.max.x > expected[0] / 2 + 0.005 ||
        bounds.min.y < -0.005 || bounds.max.y > expected[2] + 0.005 ||
        bounds.min.z < -0.005 || bounds.max.z > expected[1] + 0.005) throw new Error('catalog bounds do not match ' + asset.code);
    if (mat) model.traverse(function (mesh) {
      if (!mesh.isMesh) return;
      var role = mesh.material.name;
      if (!Object.prototype.hasOwnProperty.call(mat, role)) throw new Error('unknown catalog material ' + role);
      roles.add(role);
      mesh.material = mat[role];
      mesh.castShadow = mesh.receiveShadow = true;
    });
    if (mat && !asset.materialSlots.every(function (r) { return roles.has(r); })) throw new Error('missing catalog material ' + asset.code);
    if (mat && asset.type === 'bed' && mat.cushion && !model.userData.bedThrow) addBedThrow(model, mat.cushion);
    entries.forEach(function (entry) {
      var p = entry.plan, job = entry.job, mesh = (p.cut ? cutModel(model, p.cut, p.squeeze) : model).clone(true);
      mesh.position.set(p.origin[0], 0, p.origin[1]);
      mesh.rotation.y = p.yaw;
      mesh.scale.set(p.hand * p.scale[0], p.scale[2], p.scale[1]);
      job.target.add(mesh);
      job.target.remove(job.body);
      furniturePilot.loaded.push({ target: job.target, model: mesh, plan: p, code: asset.code, role: asset.replaces || asset.code, bounds: asset.bounds, job: job });
    });
    dirtyShadow();
  }
  /* A bedside lamp on each library nightstand: a cream glazed ceramic gourd, a short brass neck and
     a tapered linen drum, ~0.55 m tall. Each lamp is its own small piece in realGroup, so the per-floor
     merge folds all of them into the few meshes it already draws. */
  var lampGeo = null, DESK_DRESS = !/[?&]deskDress=0(&|$)/.test(location.search);
  function bedsideLamp(G0, x, y, z, sc) { // the gourd lamp, 0.55 m at scale 1, standing on (x, y, z) of G0's parent space
    if (!lampGeo) {
      var prof = [[0, 0], [0.05, 0], [0.062, 0.02], [0.075, 0.08], [0.074, 0.15], [0.06, 0.22], [0.032, 0.27], [0.018, 0.29], [0, 0.29]]
        .map(function (p) { return new THREE.Vector2(p[0], p[1]); });
      lampGeo = {
        base: new THREE.LatheGeometry(prof, 28),
        neck: new THREE.CylinderGeometry(0.009, 0.009, 0.1, 12),
        shade: new THREE.CylinderGeometry(0.115, 0.15, 0.2, 36, 1, true)
      };
    }
    var mm = M(), ceramic = rmat('lampCeramic', 0.9, '#E9E2D6', 0.3);
    if (!lampGeo.shadeMat) { lampGeo.shadeMat = mm.shade.clone(); lampGeo.shadeMat.side = THREE.DoubleSide; lampGeo.shadeMat.emissive = new THREE.Color('#5A4428'); lampGeo.shadeMat.emissiveIntensity = 0.25; lampGeo.shadeMat.clippingPlanes = [cutPlane]; } // clone() copies the cut plane, which then never moves: the first-floor shades were cut away
    var G = new THREE.Group(); G.position.set(x, y, z); if (sc) G.scale.setScalar(sc); G.userData.kind = 'decor';
    put(G, lampGeo.base, ceramic, 0, 0, 0);
    put(G, lampGeo.neck, mm.metal, 0, 0.33, 0);
    put(G, lampGeo.shade, lampGeo.shadeMat, 0, 0.44, 0).castShadow = false;
    G0.add(G); return G;
  }
  function dressStands() {
    var pilot = furniturePilot, made = 0;
    var rinv = new THREE.Matrix4(); realGroup.updateMatrixWorld(true); rinv.copy(realGroup.matrixWorld).invert();
    pilot.loaded.forEach(function (f) {
      if (f.role !== 'NQ-TBL-007' || !f.model.visible) return;
      var b = new THREE.Box3().setFromObject(f.model), sx = b.max.x - b.min.x, sz = b.max.z - b.min.z;
      if (b.isEmpty() || Math.min(sx, sz) < 0.3 || b.max.y - b.min.y > 0.9) return;
      var c = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2).applyMatrix4(rinv);
      bedsideLamp(realGroup, c.x, c.y, c.z); made++;
    });
    return made;
  }
  /* A library bed narrows (never below 0.8 of its design) until its frame clears the nightstands
     next to its head: in Revit the nightstands can stand closer than the bed's drawn frame. */
  var STAND_FIX = !/[?&]standFix=0(&|$)/.test(location.search);
  function fitBedsToStands() {
    var pilot = furniturePilot, corner = new THREE.Vector3();
    var stands = pilot.loaded.filter(function (f) { return f.role === 'NQ-TBL-007'; }).map(function (f) { var b = new THREE.Box3().setFromObject(f.model); b.userData = { model: f.model, f: f }; return b; });
    pilot.loaded.forEach(function (f) {
      if (!/^NQ-BED-/.test(f.role) || !stands.length) return;
      var m = f.model, p = f.plan, sx = m.scale.x;
      m.scale.x = p.hand; m.updateMatrixWorld(true);
      var inv = m.matrixWorld.clone().invert(), half = f.bounds[0] / 2 * p.scale[0], room = half;
      stands.forEach(function (s) {
        var lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
        for (var c = 0; c < 8; c++) {
          corner.set(c & 1 ? s.max.x : s.min.x, c & 2 ? s.max.y : s.min.y, c & 4 ? s.max.z : s.min.z).applyMatrix4(inv);
          lo.min(corner); hi.max(corner);
        }
        if (hi.z < 0 || lo.z > 1.2 || hi.y < 0.05 || lo.y > 0.6) return; // only a stand beside the head end, on the bed's own floor (not one in a bedroom stacked above)
        if (lo.x > 0) room = Math.min(room, lo.x - 0.01); else if (hi.x < 0) room = Math.min(room, -hi.x - 0.01);
      });
      // the stands step aside first, up to 25 cm, so the bed keeps its width (the owner, 2026-12-18: the king
      // beds of villa 4067 were drawn in to a 1.57 m mattress)
      if (STAND_FIX && room < half && half - room <= 0.25) {
        // first the moves, then a wall check: a stand goes aside only as far as the wall beside it allows, the
        // bed is drawn in for the rest (GPT review 2026-12-18: 4067 upstairs, two stands went 10-13 cm into a wall)
        var moves = [];
        stands.forEach(function (s) {
          var lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
          for (var c = 0; c < 8; c++) {
            corner.set(c & 1 ? s.max.x : s.min.x, c & 2 ? s.max.y : s.min.y, c & 4 ? s.max.z : s.min.z).applyMatrix4(inv);
            lo.min(corner); hi.max(corner);
          }
          if (hi.z < 0 || lo.z > 1.2 || hi.y < 0.05 || lo.y > 0.6) return;
          var ov = lo.x > 0 ? half + 0.01 - lo.x : hi.x < 0 ? half + 0.01 + hi.x : 0; if (ov <= 0) return;
          var a0 = new THREE.Vector3(0, 0, 0).applyMatrix4(m.matrixWorld), a1 = new THREE.Vector3(lo.x > 0 ? ov : -ov, 0, 0).applyMatrix4(m.matrixWorld), d = a1.sub(a0);
          moves.push({ s: s, d: d });
        });
        var walls = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh) walls.push(o); }); });
        var rcS = new THREE.Raycaster(), short = 0;
        moves.forEach(function (mv) { // how far each stand may go before a wall: the rest of the overlap is taken by the bed
          var len = mv.d.length(); mv.k = 1; if (len < 1e-4) return;
          var dir = mv.d.clone().normalize(), c0 = mv.s.getCenter(new THREE.Vector3()), sz = mv.s.getSize(new THREE.Vector3());
          var reach = Math.abs(dir.x) * sz.x / 2 + Math.abs(dir.z) * sz.z / 2, free = len;
          [0.15, 0.45].forEach(function (hy) { rcS.set(new THREE.Vector3(c0.x, mv.s.min.y + hy, c0.z), dir); rcS.near = 0; rcS.far = reach + len + 0.01; var h = rcS.intersectObjects(walls, false)[0]; if (h) free = Math.min(free, Math.max(0, h.distance - reach - 0.01)); });
          mv.k = free / len; short = Math.max(short, len - free);
          if (free < len && window.__walk) window.__walk.standBlocked = (window.__walk.standBlocked || []).concat([{ at: [c0.x, c0.z].map(function (v) { return +v.toFixed(2); }), want: +len.toFixed(3), free: +free.toFixed(3) }]);
        });
        window.__walk && (window.__walk.standShift = (window.__walk.standShift || []).concat([+(half - room - short).toFixed(3)]));
        moves.forEach(function (mv) {
          if (mv.k <= 0) return;
          var s = mv.s, d = mv.d.clone().multiplyScalar(mv.k), sm = s.userData.model, w = sm.getWorldPosition(new THREE.Vector3()).add(d);
          sm.parent.worldToLocal(w); sm.position.copy(w); sm.updateMatrixWorld(true);
          s.userData.f.plan = Object.assign({}, s.userData.f.plan, { origin: [w.x, w.z] }); // the audit reads the stand where it now stands
          s.translate(d);
        });
        room = half - short;
      }
      var s0 = p.scale[0] * room / half;
      if (room < half && s0 >= 0.8 * p.scale[0] && s0 >= 0.75) p.scale[0] = s0;
      m.scale.x = p.hand * p.scale[0]; m.updateMatrixWorld(true);
    });
    dirtyShadow();
  }
  function loadFurniturePilot() {
    var pilot = furniturePilot;
    if (pilotDisabled || pilot.status !== 'waiting' || !pilot.jobs.length || !S.realFurn || !S.furn) return;
    pilot.status = 'loading';
    // Wait for the existing viewer to paint, even when requestIdleCallback isn't available.
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      fetch(new URL('catalog.json', pilotDir), { cache: 'no-cache' }).then(function (r) { // revalidated: a library update must reach returning visitors
        if (!r.ok) throw new Error('catalog request failed');
        return r.json();
      }).then(loadOwnFurniture).then(function (book) {
        var requested = {};
        /* An "armchair" touching another seat is a module of connected seating (villa 4067: bedroom
           seating made of 0.72 m modules side by side); connected seating keeps its earlier look
           (the user, 2026-11-30), so only a chair standing on its own takes the library chair. */
        scene.updateMatrixWorld(true);
        var seatBoxes = realGroup.children.filter(function (g) { return g.userData.kind === 'seat'; }).map(function (g) { return { g: g, b: new THREE.Box3().setFromObject(g) }; });
        pilot.jobs.forEach(function (job) {
          if (!job.seat || !job.seat.armchair) return;
          var own = new THREE.Box3().setFromObject(job.target).expandByScalar(0.03); // modules abut; two armchairs 13 cm apart (villa 4006) stay single
          if (seatBoxes.some(function (s) { return s.g !== job.target && own.intersectsBox(s.b); })) job.seat.armchair = false, job.connected = true;
        });
        /* Tables Revit places overlapping are a nesting set (villa 4006 living: two 1.24 m tables one over the
           other): square tops cut into each other, so a nesting set takes only pieces marked "nest" (low, frameless), else the round real tops (2026-12-17). */
        var tableBoxes = pilot.jobs.filter(function (job) { return job.box; }).map(function (job) { return { job: job, b: new THREE.Box3().setFromObject(job.target).expandByScalar(-0.02) }; });
        tableBoxes.forEach(function (t) { if (tableBoxes.some(function (o) { return o !== t && o.b.intersectsBox(t.b); })) t.job.nested = true; });
        // a real table in a Revit table's place: one scale for its top (it stays inside the footprint), its height to the Revit top
        function realTablePlan(bx, ra) {
          if (!ra || !ra.real) return null;
          var side = Math.abs(Math.sin(bx.yaw)) > 0.5, bw = side ? bx.dv : bx.du, bd = side ? bx.du : bx.dv;
          var ru = Math.min(bw / ra.bounds[0], bd / ra.bounds[1]), rh = bx.h / ra.bounds[2];
          if (ra.own && !ra.fitHeight) rh = ru; // the office's own piece keeps its proportions (its height follows its width); a dining table keeps the Revit table height
          if (!(ru >= (ra.minScale || 0.7) - 1e-6 && ru <= 1.4 && rh >= (ra.minScale || 0.8) - 1e-6 && rh <= 1.25)) return null;
          var rx = Math.sin(bx.yaw), rz = Math.cos(bx.yaw), rd = ra.bounds[1] * ru;
          return { key: ra.code, origin: [bx.cu - rx * rd / 2, bx.cv - rz * rd / 2], yaw: bx.yaw, hand: 1, scale: [ru, ru, rh] };
        }
        pilot.jobs.forEach(function (job) {
          var plan;
          if (job.connected) return;
          if (job.seat) { plan = seatPilotPlans(job.seat, book) || seatPilotPlans(job.seat, book, true); // the office's own piece first, else the earlier one
 pilot.tried.push({ backs: job.seat.backs.length, r: [job.seat.r.u1 - job.seat.r.u0, job.seat.r.v1 - job.seat.r.v0].map(function (v) { return +v.toFixed(2); }), top: +job.seat.top.toFixed(2), plan: plan ? plan.key : null, fit: job.seat._fit }); }
          else if (job.box) { // a table: centred on its footprint, long side along the model's width, at the height it was given
            var bx = job.box, ba = book[bx.code], side = Math.abs(Math.sin(bx.yaw)) > 0.5, bw = side ? bx.dv : bx.du, bd = side ? bx.du : bx.dv;
            // a small side table (Revit's .4/.6 tables beside seating) keeps the house's own stone disc on its
            // pedestal: the spool and the oak cube read as clutter beside the sofas (the owner, 2026-12-17)
            if (bx.code === 'NQ-TBL-004' || (bx.code === 'NQ-TBL-002' && Math.max(bw, bd) < 0.75)) return;
            var realCode = REAL_SWAP[bx.code] || bx.code; // the office's own piece first, else the real one it stands in for
            (REAL_ON ? ownAll(book, realCode).filter(function (k) { return !job.nested || book[k].nest; }).concat([realCode]) : []).some(function (rc) { return (plan = realTablePlan(bx, book[rc])); });
            var bs = ba && [bw / ba.bounds[0], bd / ba.bounds[1], bx.h / ba.bounds[2]], lib = null;
            // a table is simple to stretch: 0.55-1.6 across, 0.5-1.45 in height (nesting tables step down to 24 cm)
            if (bs && bs[0] >= 0.55 && bs[0] <= 1.6 && bs[1] >= 0.55 && bs[1] <= 1.6 && bs[2] >= 0.5 && bs[2] <= 1.45) {
              var fx = Math.sin(bx.yaw), fz = Math.cos(bx.yaw);
              lib = { key: bx.code, origin: [bx.cu - fx * bd / 2, bx.cv - fz * bd / 2], yaw: bx.yaw, hand: 1, scale: bs };
            }
            if (plan) plan.lib = lib; else plan = lib;
          }
          else if (job.chair) { // a dining chair: the model's rear edge goes to the back of the chair's place
            [ownPick(book, DINING_CHAIR), DINING_CHAIR].some(function (ck) { // the office's own chair first, else the library one
              var ca = book[ck], cs = ca && pilotScale(ca, [job.chair.w, job.chair.d, job.chair.h]);
              // a real chair keeps its own height, a touch over (the owner, 2026-12-18: chairs drawn in to Revit's
              // 48 cm places stood 63 cm high, low against the 80 cm table): its seat about 30 cm under the top
              if (ca && ca.real && ca.bounds[0] * 1.05 <= job.chair.w + 0.12) cs = [1.05, 1.05, 1.05];
              if (cs) plan = { key: ck, origin: [0, -job.chair.d / 2], yaw: 0, hand: 1, scale: cs };
              return !!cs;
            });
          }
          else plan = bedPilotPlan(job.bed, book);
          if (plan) (requested[plan.key] || (requested[plan.key] = [])).push({ job: job, plan: plan });
        });
        /* A nesting set is one family (the owner, 2026-12-17: villa 4067 had a low black square under a round oak
           top, two unrelated tables): where its tables did not all take the same piece, the "nest" pieces give
           way to the piece the others took, else to the library table. */
        var nestSets = [];
        Object.keys(requested).forEach(function (k) { requested[k].forEach(function (e) {
          if (!e.job.box || e.job.box.code === 'NQ-TBL-007') return; // nightstands pair up below
          var it = { e: e, b: new THREE.Box3().setFromObject(e.job.target).expandByScalar(0.05) }; // touching counts: the third table of a set abuts
          var hit = nestSets.filter(function (l) { return l.some(function (o) { return o.b.intersectsBox(it.b); }); });
          // three tables in a set: the middle one joins the two others (villa 4067's living and majlis)
          nestSets = nestSets.filter(function (l) { return hit.indexOf(l) < 0; });
          nestSets.push([].concat.apply([it], hit));
        }); });
        if (window.__walk) window.__walk.nestSets = nestSets.map(function (l) { return l.map(function (it) { var c = it.b.getCenter(new THREE.Vector3()); return [it.e.plan.key, it.e.job.box.code, +c.x.toFixed(2), +c.z.toFixed(2), !!it.e.plan.lib]; }); });
        nestSets.forEach(function (l) {
          if (new Set(l.map(function (it) { return it.e.plan.key; })).size < 2) return;
          var other = l.map(function (it) { return it.e.plan.key; }).find(function (k) { return !(book[k] && book[k].nest); });
          l.forEach(function (it) {
            var e = it.e; if (e.plan.key === other) return;
            var bx = e.job.box, ba = book[bx.code], sd = Math.abs(Math.sin(bx.yaw)) > 0.5, bw = sd ? bx.dv : bx.du, bd = sd ? bx.du : bx.dv;
            var np = (other && realTablePlan(bx, book[other])) || e.plan.lib || (ba && { key: bx.code, // the set's lowest step (24 cm) is below the library's stretch; it still matches its set
              origin: [bx.cu - Math.sin(bx.yaw) * bd / 2, bx.cv - Math.cos(bx.yaw) * bd / 2], yaw: bx.yaw, hand: 1, scale: [bw / ba.bounds[0], bd / ba.bounds[1], bx.h / ba.bounds[2]] });
            if (!np) return;
            requested[e.plan.key].splice(requested[e.plan.key].indexOf(e), 1); if (!requested[e.plan.key].length) delete requested[e.plan.key];
            np.lib = e.plan.lib; e.plan = np; (requested[np.key] || (requested[np.key] = [])).push(e);
          });
        });
        /* The two nightstands of a bed are one pair (the owner, 2026-12-17: a white one beside a dark one): where
           the office's own stand fits one side only, both take the library stand. */
        var standE = [], pairs = [];
        Object.keys(requested).forEach(function (k) { requested[k].forEach(function (e) {
          if (!e.job.box || e.job.box.code !== 'NQ-TBL-007') return;
          e.wp = new THREE.Vector3(e.job.box.cu, 0, e.job.box.cv).applyMatrix4(e.job.target.matrixWorld); standE.push(e);
        }); });
        standE.forEach(function (e) { // the stands of one bed: within 3.2 m on the same floor
          var g = pairs.find(function (l) { return l.some(function (o) { return Math.abs(o.wp.y - e.wp.y) < 1 && Math.hypot(o.wp.x - e.wp.x, o.wp.z - e.wp.z) < 3.2; }); });
          if (g) g.push(e); else pairs.push([e]);
        });
        pairs.forEach(function (list) {
          var keys = new Set(list.map(function (e) { return e.plan.key; }));
          if (keys.size < 2 && (!STAND_FIX || list.length !== 2 || (book[list[0].plan.key] && book[list[0].plan.key].own))) return; // two library stands may still take the own pair
          // two own stands, one per side: the first of the house's own stands both sides can take (2026-12-17)
          // a pair of two takes 55 cm below (2026-12-18), so the own stand fits a slot smaller than itself
          var wide = function (e, k) { return STAND_FIX && list.length === 2 && book[k].own && book[k].real && Math.min(e.job.box.du, e.job.box.dv) < 0.55; };
          var both = ownAll(book, 'NQ-TBL-007').find(function (k) { return list.every(function (e) { return realTablePlan(e.job.box, book[k]) || wide(e, k); }); });
          if (both) {
            list.forEach(function (e) {
              if (e.plan.key === both) return;
              var lib = e.plan.lib || (e.plan.key === 'NQ-TBL-007' ? e.plan : null), np = realTablePlan(e.job.box, book[both]) || { key: both, origin: [0, 0], yaw: e.job.box.yaw, hand: 1, scale: [1, 1, 1] }; // the 55 cm rule below places it
              requested[e.plan.key].splice(requested[e.plan.key].indexOf(e), 1); if (!requested[e.plan.key].length) delete requested[e.plan.key];
              np.lib = lib; e.plan = np; (requested[both] || (requested[both] = [])).push(e);
            });
            return;
          }
          list.forEach(function (e) {
            if (e.plan.key === 'NQ-TBL-007' || !e.plan.lib) return;
            requested[e.plan.key].splice(requested[e.plan.key].indexOf(e), 1); if (!requested[e.plan.key].length) delete requested[e.plan.key];
            e.plan = e.plan.lib; (requested[e.plan.key] || (requested[e.plan.key] = [])).push(e);
          });
        });
        /* An own stand in a small Revit slot (villa 4067: 40 x 40 cm) was drawn in to 44 cm, its drawers squeezed
           (the owner, 2026-12-18): a pair of own stands takes 55 cm, its inner edge where Revit has it, growing
           away from the bed, its back on the wall; its height follows Revit's within its own proportions. */
        (STAND_FIX ? pairs : []).forEach(function (list) { // ?standFix=0: the stands as before 2026-12-18, to compare
          if (list.length !== 2) return;
          var mid = list[0].wp.clone().add(list[1].wp).multiplyScalar(0.5);
          /* both stands face the room as the bed does (the owner, 2026-12-18: beside a window, villa 4067's
             stand took the window wall for its back and turned its side to the bed): a stand whose front runs
             along the line of the pair takes its partner's facing */
          var axis = list[1].wp.clone().sub(list[0].wp).setY(0).normalize();
          var front = list.map(function (e) { return new THREE.Vector3(Math.sin(e.job.box.yaw), 0, Math.cos(e.job.box.yaw)).transformDirection(e.job.target.matrixWorld).setY(0).normalize(); });
          list.forEach(function (e, i) {
            if (Math.abs(front[i].dot(axis)) < 0.7 || Math.abs(front[1 - i].dot(axis)) > 0.3) return;
            var inv = new THREE.Matrix4().copy(e.job.target.matrixWorld).invert(), lf = front[1 - i].clone().transformDirection(inv);
            var bx = e.job.box, yaw = Math.atan2(lf.x, lf.z), sd = Math.abs(Math.sin(yaw)) > 0.5, bd = sd ? bx.du : bx.dv;
            bx.yaw = yaw; e.plan = Object.assign({}, e.plan, { yaw: yaw, origin: [bx.cu - Math.sin(yaw) * bd / 2, bx.cv - Math.cos(yaw) * bd / 2] });
            if (window.__walk) (window.__walk.standTurn = window.__walk.standTurn || []).push([+e.wp.x.toFixed(2), +e.wp.z.toFixed(2)]);
          });
          list.forEach(function (e) {
            var ra = book[e.plan.key]; if (!ra || !ra.own || !ra.real) return;
            var bx = e.job.box, side = Math.abs(Math.sin(bx.yaw)) > 0.5, bw = side ? bx.dv : bx.du, bd = side ? bx.du : bx.dv;
            if (bw >= 0.55) return;
            var ml = e.job.target.worldToLocal(mid.clone()), out = side ? Math.sign(bx.cv - ml.z) : Math.sign(bx.cu - ml.x);
            var ru = Math.min(0.55 / ra.bounds[0], 0.6 / ra.bounds[1]), rw = ra.bounds[0] * ru, rd = ra.bounds[1] * ru;
            var rh = Math.min(ru * 1.2, Math.max(ru * 0.85, bx.h / ra.bounds[2])), sh = out * (rw - bw) / 2;
            var cu = bx.cu + (side ? 0 : sh), cv = bx.cv + (side ? sh : 0), fx = Math.sin(bx.yaw), fz = Math.cos(bx.yaw);
            e.plan = Object.assign({}, e.plan, { origin: [cu - fx * bd / 2, cv - fz * bd / 2], scale: [ru, ru, rh] });
          });
        });
        var sofaCode = ownPick(book, REAL_SOFA);
        if (REAL_ON && book[sofaCode] && (!PILOT_LOD1 || book[sofaCode].lod1)) {
          var sofas = realSofaRuns(book[sofaCode], book);
          var mjCode = ownPick(book, 'majlis');
          if (book[mjCode] && book[mjCode].own && (!PILOT_LOD1 || book[mjCode].lod1)) sofas = sofas.concat(majlisSalon(book[mjCode], book)); // the majlis as a modern salon
          else if (book[sofaCode].own) sofas = sofas.concat(majlisSalon(book[sofaCode], book));
          if (book[sofaCode].own) sofas = sofas.concat(majlisSalon(book[sofaCode], book, true)); // a living room's runs at an angle take the same sofa
          sofas = sofas.concat(bedFootSofas(book)); // the bench at a bed's foot: the office's sofa
          if (sofaCode !== REAL_SOFA && book[REAL_SOFA] && (!PILOT_LOD1 || book[REAL_SOFA].lod1)) sofas = sofas.concat(realSofaRuns(book[REAL_SOFA], book)); // runs the office's sofa does not fit take the earlier one
          Object.keys(requested).forEach(function (k) { // a module of a run never takes a library piece too
            requested[k] = requested[k].filter(function (e) { return !e.job.target.userData.realSofaRun; });
            if (!requested[k].length) delete requested[k];
          });
          sofas.forEach(function (e) { (requested[e.plan.key] || (requested[e.plan.key] = [])).push(e); }); // bedroom runs: armchairs and a side table
          decorPieces(sofas, book).forEach(function (e) { (requested[e.plan.key] || (requested[e.plan.key] = [])).push(e); }); // a floor lamp and a plant beside the sofas
        }
        var tvCode = ownPick(book, REAL_TV);
        if (REAL_ON && book[tvCode]) {
          var units = realTvUnits(book[tvCode], tvCode !== REAL_TV && book[REAL_TV]);
          units.forEach(function (e) { (requested[e.plan.key] || (requested[e.plan.key] = [])).push(e); });
        }
        var keys = Object.keys(requested);
        if (!keys.length) return;
        return pilotLoader().then(function (loader) {
          var mat = pilotMaterials();
          dressFurniture(S.finish);
          return Promise.all(keys.map(function (key) {
            var asset = book[key];
            return new Promise(function (resolve, reject) {
              var modelUrl = new URL((PILOT_LOD1 && asset.lod1) || asset.file, pilotDir);
              if (asset.bytes) modelUrl.searchParams.set('v', asset.bytes);
              loader.load(modelUrl.href, resolve, undefined, reject);
            }).then(function (gltf) {
              placePilotModel(gltf, mat, asset, requested[key]);
              pilot.files[key] = asset.bytes;
            }).catch(function (e) {
              pilot.files[key] = 'fallback'; unstashSeats(key);
              console.warn('showcase furniture ' + key + ':', e);
            });
          }));
        });
      }).then(function () { fitBedsToStands(); dressStands(); floorCullReset(); mergeFurniture(true); pilot.status = 'ready'; tvScreens(); perfMark('library-ready'); if (!solids.length) colliders(); warmRays(solids); }).catch(function (e) {
        pilot.status = 'fallback';
        console.warn('showcase furniture:', e);
      }).finally(function () { pilot.jobs.length = 0; });
    }); });
  }
  function auditFurniturePilot() {
    var pilot = furniturePilot, counts = {}, bad = [], beds = [];
    pilot.loaded.forEach(function (f) {
      counts[f.code] = (counts[f.code] || 0) + 1;
      if (/^NQ-BED-|^bed$/.test(f.role)) { // each bed: Revit mattress [w, l, h], scale, and where it stands
        var w = new THREE.Vector3(); f.model.getWorldPosition(w);
        beds.push({ code: f.code, size: f.plan.size.map(function (v) { return +v.toFixed(2); }), scale: f.plan.scale.map(function (v) { return +v.toFixed(3); }), at: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)] });
      }
      var p = f.plan, m = f.model;
      if (m.parent !== f.target || !m.visible || m.position.x !== p.origin[0] || m.position.z !== p.origin[1] ||
          m.position.y !== 0 || m.rotation.y !== p.yaw || m.scale.x !== p.hand * p.scale[0]) bad.push(f.code);
    });
    // a bed frame never runs into the nightstand beside it (the plan box shrunk 1 cm for touching faces)
    var stands = pilot.loaded.filter(function (f) { return f.role === 'NQ-TBL-007'; }).map(function (f) { return new THREE.Box3().setFromObject(f.model).expandByScalar(-0.01); });
    var bedClash = [];
    pilot.loaded.forEach(function (f) {
      if (!/^NQ-BED-/.test(f.role)) return;
      var b = new THREE.Box3().setFromObject(f.model);
      stands.forEach(function (s) { if (s.intersectsBox(b)) { var i = s.clone().intersect(b).getSize(new THREE.Vector3()); bedClash.push(+Math.min(i.x, i.z).toFixed(3)); } });
    });
    return { status: pilotDisabled ? 'disabled' : pilot.status, models: counts, files: pilot.files, bad: bad, beds: beds, bedClash: bedClash };
  }

  /* ---------- doors ----------
     Every hinged door gets a real frame (jamb lining through the wall and casing on both
     faces), three hinges on the hinge side and lever handles on both faces of each leaf (they
     turn with it). Leaves and frames share one wood, chosen in the finishes panel. The opening
     is read from the leaves themselves (closed at load) and the wall thickness by casting from
     inside the jamb to both wall faces. */
  var DOOR_WOODS = [
    { id: 'white', ar: 'أبيض لاكيه', en: 'White lacquer', grain: false },
    { id: 'oak', ar: 'بلوط عسلي', en: 'Honey oak', grain: true }
  ];
  var doorMat = null, doorDetail = new THREE.Group();
  scene.add(doorDetail);
  function doorWoodMat() {
    if (!doorMat) {
      // matte (0.62, env 0.5): at a corridor's grazing angle a 0.42 satin leaf mirrored the pale walls and read light yellow beside its brown casing (the owner, 2026-12-18)
      doorMat = new THREE.MeshStandardMaterial({ color: HONEY_OAK.color, roughness: 0.62, flatShading: true, envMapIntensity: 0.5,
        side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true });
      doorMat.userData.triBump = RELIEF.woodV[0]; // the grain catches the light like the furniture's
      triplanar(doorMat, procFor('woodV'), HONEY_OAK.scale, 2.0, ROUGHNESS_VARIATION.woodV); // a long straight grain along the leaf
    }
    return doorMat;
  }
  function applyDoorWood() {
    var w = DOOR_WOODS.filter(function (x) { return x.id === S.doorWood; })[0] || DOOR_WOODS[0], m = doorWoodMat();
    var useMat = w.grain ? m : doorPlain();
    [meshGroups.door, meshGroups.leaf, doorDetail].forEach(function (g) {
      if (g) g.traverse(function (o) { if (o.isMesh && (o.material === m || o.material === doorPlainMat)) o.material = useMat; });
    });
    [].forEach.call($('doorWoods').children, function (b) { b.classList.toggle('on', b.dataset.id === w.id); });
  }
  var doorPlainMat = null;
  function doorPlain() {
    if (!doorPlainMat) doorPlainMat = new THREE.MeshStandardMaterial({ color: '#F2EFE9', roughness: 0.3, flatShading: true,
      side: THREE.FrontSide, clippingPlanes: [cutPlane], clipShadows: true });
    return doorPlainMat;
  }
  function renderDoorWood() {
    var box = $('doorWoods'); if (!box) return;
    $('kDoor').textContent = T('doorWood'); box.innerHTML = '';
    DOOR_WOODS.forEach(function (w) {
      var b = document.createElement('button'), sw = document.createElement('span'), i = document.createElement('i');
      b.className = 'fin'; b.dataset.id = w.id; sw.className = 'sw'; i.style.background = w.color; sw.appendChild(i);
      b.appendChild(sw); b.appendChild(document.createTextNode(S.lang === 'ar' ? w.ar : w.en));
      b.onclick = function () { S.doorWood = w.id; applyDoorWood(); };
      box.appendChild(b);
    });
    applyDoorWood();
  }
  /* Staircase and bare structure, after a study of the whole palette:
     - Treads, risers and the stone cladding along the flights (Revit "...stair..." material and
       any stone material that lies in the staircase volume) become polished Calacatta, the same
       marble family as the dining tables and vanities.
     - The railing (any other material that lies only in that volume) splits in two: its top band
       is the handrail, in walnut like the coffee tables; the balusters below are satin bronze,
       which ties in with the brushed brass of the bathrooms and lamps.
     - Bare concrete as modelled (the soffit under the flights, beams, slab edges) is plastered
       off-white: a finished villa shows no grey structure.
     "As modelled" puts the Revit materials back. */
  var stairSwaps = [], stairZones = [];
  function dressStairs() {
    var arch = meshGroups.arch; if (!arch) return;
    arch.updateMatrixWorld(true);
    var meshes = []; arch.traverse(function (o) { if (o.isMesh && o.userData.bk && !o.userData.revitImage && o.material !== glassMat && o.material.side !== THREE.BackSide) meshes.push(o); }); // a Revit image stays (revitImageMaterial)
    var v = new THREE.Vector3(), zone = new THREE.Box3();
    function each(o, fn) { var p = o.geometry.attributes.position; for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); fn(v, i); } }
    meshes.forEach(function (o) { var l = lookOf(o.userData.bk); if (l && /stair/i.test(l.name || '')) each(o, function (q) { zone.expandByPoint(q); }); });
    var hasStair = !zone.isEmpty(); if (hasStair) zone.expandByScalar(0.35);
    var mats = {};
    function mat(k) {
      if (mats[k]) return mats[k];
      if (k === 'walnut') return (mats[k] = woodMaterial(false));
      // stairs: a warm taupe marble, honed, clearly darker than the hall floor (#EAE6DF): treads take
      // the full overhead light, so the tone has to be deep to read darker at all
      var P = { marble: { kind: 'calacatta', color: new THREE.Color('#DAD3C7'), rough: 0.3, metal: 0, tex: 'calacatta', scale: 1.3 },
        bronze: { kind: 'bronze', color: new THREE.Color('#3A2A1D'), rough: 0.42, metal: 1, tex: null, scale: 1 }, // oil-rubbed bronze (was #8E6F48, as light as the brass)
        plaster: { kind: 'plaster', color: new THREE.Color('#ECE8E2'), rough: 0.92, metal: 0, tex: null, scale: 1.6 } }[k];
      mats[k] = makeMaterial(P, k === 'bronze');
      if (k === 'plaster') triplanar(mats[k], procFor('plaster'), 1.6, 1.6, 0, false, true);
      if (k === 'marble') mats[k].envMapIntensity = 0.18; // honed treads (safer underfoot): a polished one mirrors the bright hall and reads as white
      return mats[k];
    }
    if (!hasStair) stairByShape(meshes); // no material named "stair" (villa 116: MARBLE-01): find the flights by their treads
    meshes.forEach(function (o) {
      var l = lookOf(o.userData.bk), name = (l && l.name) || '', kind = nameKind(l);
      if (/concrete|beton/i.test(name)) { swap(o, mat('plaster')); return; }
      if (!hasStair) return;
      var n = 0, inside = 0; each(o, function (q) { n++; if (zone.containsPoint(q)) inside++; });
      if (!n || inside / n < 0.6) return;
      if (/stair/i.test(name) || kind === 'stone') { swap(o, mat('marble')); return; }
      if (inside / n < 0.9 || o.userData.bk.opacity < 1) return;
      railing(o);
    });
    function swap(o, m) { var rec = { o: o, orig: o.material, m: m }; stairSwaps.push(rec); }
    /* Flights found by their shape: up-facing faces between two floors, on a 25 cm grid, that join
       neighbour to neighbour in steps of at most 25 cm and climb at least a metre over six or more
       heights. Each flight's box (from its lowest tread to a railing's height over the top one)
       takes the triangles of the shared Revit meshes that lie in it: stone and floor finishes as
       the stair marble, the rest (opaque, not wall or glass) as the railing. */
    function stairByShape(list) {
      var floors = D.levels.map(function (L) { return L.elevation + (L._slabTop || 0); }).sort(function (a, b) { return a - b; });
      function between(y) { for (var i = 0; i < floors.length; i++) if (Math.abs(y - floors[i]) < 0.07) return false; return y > floors[0] && y < floors[floors.length - 1]; }
      var G = 0.25, cells = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
      list.forEach(function (o) {
        var pa = o.geometry.attributes.position, ix = o.geometry.index; if (!ix) return;
        for (var t = 0; t < ix.count; t += 3) {
          a.fromBufferAttribute(pa, ix.getX(t)).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pa, ix.getX(t + 1)).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(pa, ix.getX(t + 2)).applyMatrix4(o.matrixWorld);
          nn.subVectors(b, a).cross(c.clone().sub(a)); var ar = nn.length() / 2; if (ar < 0.01) continue; nn.normalize();
          if (nn.y < 0.97 || !between(a.y)) continue;
          // every grid cell whose centre the face covers (and the one under its centroid)
          var band = 0; while (band + 1 < floors.length && a.y > floors[band + 1]) band++; // one flight per storey: a flight above another stays apart
          var put = function (k) { k += ',' + band; var h = cells.get(k); if (h == null || a.y < h) cells.set(k, a.y); };
          put(Math.floor((a.x + b.x + c.x) / 3 / G) + ',' + Math.floor((a.z + b.z + c.z) / 3 / G));
          var i0 = Math.floor(Math.min(a.x, b.x, c.x) / G), i1 = Math.floor(Math.max(a.x, b.x, c.x) / G), j0 = Math.floor(Math.min(a.z, b.z, c.z) / G), j1 = Math.floor(Math.max(a.z, b.z, c.z) / G);
          if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue; // a slab, not a tread
          for (var ci = i0; ci <= i1; ci++) for (var cj = j0; cj <= j1; cj++) {
            var px = (ci + 0.5) * G, pz = (cj + 0.5) * G;
            var d1 = (px - b.x) * (a.z - b.z) - (a.x - b.x) * (pz - b.z), d2 = (px - c.x) * (b.z - c.z) - (b.x - c.x) * (pz - c.z), d3 = (px - a.x) * (c.z - a.z) - (c.x - a.x) * (pz - a.z);
            if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) put(ci + ',' + cj);
          }
        }
      });
      var seen = new Set();
      cells.forEach(function (h0, k0) {
        if (seen.has(k0)) return;
        var comp = [k0], hs = {}; seen.add(k0);
        for (var q = 0; q < comp.length; q++) {
          var ij = comp[q].split(',').map(Number), h = cells.get(comp[q]); hs[h.toFixed(2)] = 1;
          for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) {
            var k = (ij[0] + di) + ',' + (ij[1] + dj) + ',' + ij[2], hk = cells.get(k);
            if (hk != null && !seen.has(k) && Math.abs(hk - h) <= 0.25) { seen.add(k); comp.push(k); }
          }
        }
        var H = Object.keys(hs).map(Number).sort(function (x, y) { return x - y; });
        if (H.length < 6 || H[H.length - 1] - H[0] < 1.0) return;
        var steps = 0; for (var i = 1; i < H.length; i++) if (H[i] - H[i - 1] > 0.1 && H[i] - H[i - 1] < 0.23) steps++;
        if (steps < 5) return;
        // a broad flat at one height (more than a landing, ~3.5 m²) is a ledge or slab the flood ran onto
        var byH = {}; comp.forEach(function (k) { var h = cells.get(k).toFixed(2); byH[h] = (byH[h] || 0) + 1; });
        comp = comp.filter(function (k) { return byH[cells.get(k).toFixed(2)] <= 56; });
        var box = new THREE.Box3();
        comp.forEach(function (k) { var ij = k.split(',').map(Number); box.expandByPoint(new THREE.Vector3(ij[0] * G, H[0] - 0.3, ij[1] * G)); box.expandByPoint(new THREE.Vector3((ij[0] + 1) * G, H[H.length - 1] + 1.2, (ij[1] + 1) * G)); });
        box.min.x -= 0.12; box.min.z -= 0.12; box.max.x += 0.12; box.max.z += 0.12;
        stairZones.push(box); box.dbg = { H: H, cells: comp.length, by: comp.reduce(function (m, k) { var h = cells.get(k).toFixed(2); m[h] = (m[h] || 0) + 1; return m; }, {}) };
      });
      if (!stairZones.length) return;
      /* the short flights outside the staircase (a platform's two steps, steps up to a window, the
         entrance steps) in the same stone take the stair's darker marble too, as the flight by the
         lift (user, 2026-12-20): a riser up to 50 cm, or a tread up to 60 cm deep off the floor
         level, within a metre under and 1.3 m over a floor; floors and broad landings keep theirs */
      function shortFlight(a, b, c, fn) {
        var y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y);
        if (!floors.some(function (e) { return y0 >= e - 1.0 && y1 <= e + 1.3; })) return false;
        if (Math.abs(fn.y) > 0.9) {
          if (floors.some(function (e) { return Math.abs(y0 - e) < 0.03; })) return false;
          return Math.min(Math.max(a.x, b.x, c.x) - Math.min(a.x, b.x, c.x), Math.max(a.z, b.z, c.z) - Math.min(a.z, b.z, c.z)) <= 0.6;
        }
        return Math.abs(fn.y) < 0.3 && y1 - y0 <= 0.5;
      }
      list.forEach(function (o) {
        var bk = o.userData.bk, l = lookOf(bk), name = (l && l.name) || '', kind = nameKind(l);
        if (bk.opacity < 1 || /glass|brick|masonry|plaster|paint|wall|concrete|beton/i.test(name)) return;
        var pa = o.geometry.attributes.position, ix = o.geometry.index; if (!ix) return;
        var inI = [], outI = [], under = [], lowI = [], ctr = new THREE.Vector3(), fn = new THREE.Vector3();
        var stony = kind === 'stone' || /marble|stone|granite/i.test(name);
        for (var t = 0; t < ix.count; t += 3) {
          a.fromBufferAttribute(pa, ix.getX(t)).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pa, ix.getX(t + 1)).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(pa, ix.getX(t + 2)).applyMatrix4(o.matrixWorld);
          ctr.copy(a).add(b).add(c).divideScalar(3);
          var inZ = stairZones.some(function (z) { return z.containsPoint(ctr); });
          fn.subVectors(b, a).cross(c.clone().sub(a)).normalize();
          (!inZ ? (stony && shortFlight(a, b, c, fn) ? lowI : outI) : fn.y < -0.5 ? under : inI).push(ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)); // the soffit under a flight: plaster
        }
        if (lowI.length) part(lowI, mat('marble'));
        if (!inI.length && !under.length && !lowI.length) return;
        function part(I, m) {
          var g = new THREE.BufferGeometry(); g.setAttribute('position', pa); if (o.geometry.attributes.normal) g.setAttribute('normal', o.geometry.attributes.normal); g.setIndex(I);
          var pm = new THREE.Mesh(g, m); pm.castShadow = pm.receiveShadow = true; pm.visible = false; pm.userData.bk = bk; o.parent.add(pm); stairSwaps.push({ o: o, part: pm }); return pm;
        }
        if (outI.length) part(outI, o.material);
        if (under.length) part(under, mat('plaster'));
        if (!inI.length) return;
        if (kind === 'stone' || /marble|stone|granite|tile|floor|porcel|ceramic/i.test(name)) { part(inI, mat('marble')); return; }
        var tmp = part(inI, o.material); stairSwaps.pop(); o.parent.remove(tmp); // the railing, split into rail and balusters
        tmp.matrixWorld.copy(o.matrixWorld); tmp.parent = o.parent; railing(tmp, o);
      });
    }
    // Railing parts: triangles joined through shared corners (1 mm) form pieces; a piece much
    // taller than it is wide is a baluster (bronze), the long pieces are rails (walnut).
    function railing(o, owner) {
      owner = owner || o;
      var g = o.geometry, p = g.attributes.position, idx = g.index; if (!idx) return;
      var xs = new Float32Array(p.count), ys = new Float32Array(p.count), zs = new Float32Array(p.count);
      each(o, function (q, i) { xs[i] = q.x; ys[i] = q.y; zs[i] = q.z; });
      var par = new Int32Array(p.count), key = new Map();
      for (var i = 0; i < p.count; i++) {
        var k = Math.round(xs[i] * 1000) + ',' + Math.round(ys[i] * 1000) + ',' + Math.round(zs[i] * 1000);
        par[i] = key.has(k) ? key.get(k) : i; if (!key.has(k)) key.set(k, i);
      }
      function root(i) { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }
      var ix = idx.array, t;
      for (t = 0; t < ix.length; t += 3) { var r0 = root(ix[t]), r1 = root(ix[t + 1]), r2 = root(ix[t + 2]); par[r1] = r0; par[root(r2)] = r0; }
      var box = new Map();
      for (i = 0; i < p.count; i++) {
        var r = root(i), b = box.get(r) || [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        b[0] = Math.min(b[0], xs[i]); b[1] = Math.min(b[1], ys[i]); b[2] = Math.min(b[2], zs[i]); b[3] = Math.max(b[3], xs[i]); b[4] = Math.max(b[4], ys[i]); b[5] = Math.max(b[5], zs[i]);
        box.set(r, b);
      }
      var hand = [], bal = [], body = [], areaOf = new Map();
      if (owner !== o) for (t = 0; t < ix.length; t += 3) { // a flight found by shape: its stringers and soffit come in the same mesh
        var A = new THREE.Vector3(xs[ix[t]], ys[ix[t]], zs[ix[t]]), B = new THREE.Vector3(xs[ix[t + 1]], ys[ix[t + 1]], zs[ix[t + 1]]), C = new THREE.Vector3(xs[ix[t + 2]], ys[ix[t + 2]], zs[ix[t + 2]]);
        var rt = root(ix[t]); areaOf.set(rt, (areaOf.get(rt) || 0) + B.sub(A).cross(C.sub(A)).length() / 2);
      }
      for (t = 0; t < ix.length; t += 3) {
        var bb = box.get(root(ix[t])), wide = Math.max(bb[3] - bb[0], bb[5] - bb[2]), tall = bb[4] - bb[1];
        var diag = Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]) || 1;
        if (owner !== o && (areaOf.get(root(ix[t])) || 0) / diag > 0.45) body.push(ix[t], ix[t + 1], ix[t + 2]); // broad: not a rail
        else (tall > 0.3 && tall > wide * 3 ? bal : hand).push(ix[t], ix[t + 1], ix[t + 2]);
      }
      if (body.length) {
        var bg = new THREE.BufferGeometry(); bg.setAttribute('position', p); if (g.attributes.normal) bg.setAttribute('normal', g.attributes.normal); bg.setIndex(body);
        var bm = new THREE.Mesh(bg, mat('plaster')); bm.castShadow = bm.receiveShadow = true; bm.visible = false; owner.parent.add(bm); stairSwaps.push({ o: owner, part: bm });
        if (!hand.length && !bal.length) return;
        g.setIndex(hand.concat(bal));
      }
      if (!hand.length || !bal.length) {
        if (owner === o) { swap(o, mat('bronze')); return; }
        o.material = mat('bronze'); o.visible = false; owner.parent.add(o); stairSwaps.push({ o: owner, part: o }); return;
      }
      [[hand, 'walnut'], [bal, 'bronze']].forEach(function (part) {
        var pg = new THREE.BufferGeometry(); pg.setAttribute('position', p); if (g.attributes.normal) pg.setAttribute('normal', g.attributes.normal);
        pg.setIndex(part[0]); if (!g.attributes.normal) pg.computeVertexNormals();
        var pm = new THREE.Mesh(pg, mat(part[1])); pm.castShadow = pm.receiveShadow = true; pm.visible = false; owner.parent.add(pm);
        stairSwaps.push({ o: owner, part: pm });
      });
    }
    setStairs(S.finish !== 'revit');
  }
  function setStairs(on) { // on: the dressed finish; off: the Revit materials
    stairSwaps.forEach(function (r) {
      if (r.part) { r.part.visible = on; r.o.visible = !on; } // the railing as two parts, or whole
      else r.o.material = on ? r.m : r.orig;
    });
    dirtyShadow();
  }
  function dressDoors() {
    if (!leafPivots.length) return;
    var metal = M().metal, wood = doorWoodMat(), up = new THREE.Vector3(0, 1, 0);
    var backs = []; ARCH.forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o) { if (o.isMesh && o.material.side === THREE.BackSide) backs.push(o); }); });
    var rc = new THREE.Raycaster(), byDoor = {};
    leafPivots.forEach(function (lf) {
      var box = new THREE.Box3().setFromObject(lf.inner); if (box.isEmpty()) return;
      var H = P(lf.x, lf.y), c = box.getCenter(new THREE.Vector3()), u = new THREE.Vector3(c.x - H.x, 0, c.z - H.z);
      var half = u.length(); if (half < 0.15) return; u.normalize();
      // The leaf's centre sits half a thickness off the hinge line, so hinge-to-centre is a few
      // degrees off the wall: the frame came out skewed, half buried in the wall and half floating.
      // The leaf's own long horizontal axis (principal axis of its vertices) is the wall's direction.
      var sxx = 0, sxz = 0, szz = 0, mx = 0, mz = 0, nv = 0, vv = new THREE.Vector3();
      lf.inner.updateMatrixWorld(true);
      lf.inner.traverse(function (o) { if (!o.isMesh) return; var p = o.geometry.attributes.position; for (var i = 0; i < p.count; i++) { vv.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); mx += vv.x; mz += vv.z; sxx += vv.x * vv.x; sxz += vv.x * vv.z; szz += vv.z * vv.z; nv++; } });
      if (nv > 3) {
        mx /= nv; mz /= nv; sxx = sxx / nv - mx * mx; sxz = sxz / nv - mx * mz; szz = szz / nv - mz * mz;
        var ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), pa = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
        if (pa.dot(u) < 0) pa.negate();
        if (pa.dot(u) > 0.97) { half = Math.abs((c.x - H.x) * pa.x + (c.z - H.z) * pa.z); u.copy(pa); }
      }
      var n = new THREE.Vector3().crossVectors(u, up), size = box.getSize(new THREE.Vector3());
      var thick = Math.max(0.03, Math.min(0.07, Math.abs(size.x * n.x) + Math.abs(size.z * n.z)));
      // the leaf's real edges along u (the hinge axis can sit a few cm inside the frame rebate)
      var t0 = Infinity, t1 = -Infinity;
      [box.min.x, box.max.x].forEach(function (x) { [box.min.z, box.max.z].forEach(function (z) { var t = (x - H.x) * u.x + (z - H.z) * u.z; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }); });
      lf.geom = { H: H, u: u, n: n, W: half * 2, base: box.min.y, h: size.y, thick: thick, mid: c, t0: Math.max(t0, -0.05), t1: t1 };
      (byDoor[lf.door] = byDoor[lf.door] || []).push(lf);
      // lever handles on both faces near the leaf's free edge, turning with the leaf
      var hx = H.clone().addScaledVector(u, half * 2 - 0.08);
      [-1, 1].forEach(function (side) {
        var at = hx.clone().addScaledVector(n, side * (thick / 2 + 0.012)); at.y = box.min.y + 1.0;
        var rose = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 24), metal);
        rose.position.copy(at); rose.quaternion.setFromUnitVectors(up, n);
        var lever = new THREE.Mesh(rboxGeo(0.13, 0.018, 0.018, 0.008), metal);
        lever.position.copy(at).addScaledVector(n, side * 0.03).addScaledVector(u, -0.055);
        lever.rotation.y = Math.atan2(-u.z, u.x);
        [rose, lever].forEach(function (m) { m.castShadow = true; lf.inner.updateMatrixWorld(true); m.applyMatrix4(new THREE.Matrix4().copy(lf.inner.matrixWorld).invert()); lf.inner.add(m); });
      });
    });
    Object.keys(byDoor).forEach(function (d) {
      var leaves = byDoor[d], g0 = leaves[0].geom, u = g0.u, n = g0.n;
      // the opening runs between the outermost hinge/edge points along u
      var pts = []; leaves.forEach(function (lf) { var g = lf.geom; pts.push(g.H.clone().addScaledVector(g.u, g.t0), g.H.clone().addScaledVector(g.u, g.t1)); });
      var o = pts[0], ts = pts.map(function (p) { return (p.x - o.x) * u.x + (p.z - o.z) * u.z; });
      var tA = Math.min.apply(null, ts), tB = Math.max.apply(null, ts), A = o.clone().addScaledVector(u, tA), W = tB - tA;
      if (W > 3.2) return; // a vehicle gate in the boundary wall, not a room door: no casing (it spanned the garden)
      var base = Math.min.apply(null, leaves.map(function (lf) { return lf.geom.base; })), h = Math.max.apply(null, leaves.map(function (lf) { return lf.geom.h; }));
      // wall faces: cast both ways from inside the jamb, just beyond the opening
      var probe = A.clone().addScaledVector(u, -0.05); probe.y = base + h * 0.5;
      var faces = [-1, 1].map(function (sd) {
        rc.set(probe, n.clone().multiplyScalar(sd)); rc.near = 0; rc.far = 0.6;
        var hit = rc.intersectObjects(backs, false)[0]; return hit ? hit.distance : null;
      });
      // no exit on a side: the leaf sits flush with that face of the wall
      if (faces[0] == null && faces[1] == null) faces = [0.1, 0.1];
      else faces = faces.map(function (f) { return f == null ? 0 : f; });
      var T = Math.min(0.6, faces[0] + faces[1]), mid = A.clone().addScaledVector(n, (faces[1] - faces[0]) / 2);
      // the wall opening is usually a little larger than the leaves: find its reveals
      var fronts = []; ['wall', 'ext', 'arch'].forEach(function (k) { if (meshGroups[k]) meshGroups[k].traverse(function (o2) { if (o2.isMesh && o2.material.side !== THREE.BackSide && o2.parent === meshGroups[k]) fronts.push(o2); }); });
      var ctr = mid.clone().addScaledVector(u, W / 2); ctr.y = base + h * 0.5;
      [[-1, 'a'], [1, 'b']].forEach(function (q) {
        rc.set(ctr, u.clone().multiplyScalar(q[0])); rc.near = 0; rc.far = W / 2 + 0.12;
        var hit = rc.intersectObjects(fronts, false)[0];
        if (hit && hit.distance > W / 2 - 0.02) { var extra = hit.distance - W / 2; if (q[1] === 'a') { mid.addScaledVector(u, -extra); W += extra; } else W += extra; }
      });
      rc.set(ctr, up); rc.far = 0.3; var top = rc.intersectObjects(fronts, false)[0];
      if (top && top.point.y > base + h - 0.02) h = top.point.y - base;
      function piece(gw, gh, gd, cu, y, cn) { // gw along u, gd along n
        var m = new THREE.Mesh(rboxGeo(gw, gh, gd, 0.004), wood), at = mid.clone().addScaledVector(u, cu).addScaledVector(n, cn);
        m.position.set(at.x, y, at.z); m.rotation.y = Math.atan2(-u.z, u.x); m.castShadow = m.receiveShadow = true; doorDetail.add(m);
      }
      var lin = 0.025, cas = 0.045, cd = 0.018; // 45 mm casing (was 70 mm: a heavy dark frame on the pale walls)
      // jamb and head linings sit inside the opening, covering the wall reveals
      piece(lin, h, T + 0.004, lin / 2, base + h / 2, 0); piece(lin, h, T + 0.004, W - lin / 2, base + h / 2, 0);
      piece(W, lin, T + 0.004, W / 2, base + h - lin / 2, 0);
      [-1, 1].forEach(function (sd) { // casing (architrave) on both wall faces, from the opening edge outward
        var cn = sd * (T / 2 + cd / 2);
        piece(cas, h + cas, cd, -cas / 2 + 0.004, base + (h + cas) / 2, cn);
        piece(cas, h + cas, cd, W + cas / 2 - 0.004, base + (h + cas) / 2, cn);
        piece(W + 2 * cas - 0.008, cas, cd, W / 2, base + h + cas / 2 - 0.004, cn);
      });
      // hinges on each leaf's hinge side
      leaves.forEach(function (lf) {
        var g = lf.geom;
        [0.2, g.h / 2, g.h - 0.2].forEach(function (y) {
          var k = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.1, 12), metal);
          var at = g.H.clone().addScaledVector(g.u, 0.004); k.position.set(at.x, g.base + y, at.z); k.castShadow = true; doorDetail.add(k);
        });
      });
    });
    applyDoorWood();
    mergeStatic(doorDetail, 6); // ~400 frame pieces were ~400 draw calls: one mesh per wood/metal per 6 m cell
    leafPivots.forEach(function (lf) { mergeStatic(lf.inner, 0); }); // a leaf's two roses and two levers: one mesh (it swings as one)
  }

  /* ---------- presentation tools (2026-12-05, from the GPT review of what the office lacks) ----------
     Guided tour, a share link that opens on the same view, a measuring tool, walking straight to a
     room, client notes pinned in the model, and switching between published versions at the same
     camera. Everything works on a local file (?p=) with notes kept in this browser; on an owner link
     (?v=) notes and versions go through the "showcase" edge function. */
  var Q = new URLSearchParams(location.search), LINK = (Q.get('v') || '').toLowerCase();
  var SLUG = (LINK || Q.get('p') || 'villa').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80);
  var API = (window.NITAQ_SHOWCASE_API || '').replace(/\/+$/, '');
  var CLOUD = !!(LINK && API);
  var OFFICE_WA = '971545246000';
  var presentReady = false, tool = null; // tool: null | 'measure' | 'note'
  function visible(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
  var pickRc = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function surfaceAt(e) { // the first visible, uncut surface under the pointer
    var r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pickRc.setFromCamera(ndc, camera); pickRc.near = 0; pickRc.far = 300;
    var hs = pickRc.intersectObjects(scene.children, true);
    for (var i = 0; i < hs.length; i++) {
      var o = hs[i].object, m = o.material;
      if (!o.isMesh || o.userData.presentAid || !visible(o)) continue;
      if (m && m.transparent && m.opacity < 0.35) continue; // glass and sheer curtains
      if (m && m.side === THREE.BackSide) continue;
      if (!S.walk && cutPlane.distanceToPoint(hs[i].point) < -0.01) continue; // above the section cut
      return hs[i];
    }
    return null;
  }
  function levelOfY(y) { var li = 0; D.levels.forEach(function (L, i) { if (L.elevation <= y + 0.3) li = i; }); return li; }
  function roomNameAt(p) {
    var li = levelOfY(p.y), L = D.levels[li], x = p.x + CX, y = -p.z + CY;
    var n = nameAt(L, x, y); if (n) return n;
    var best = null, bd = 36;
    (L.notes || []).forEach(function (q) { var d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; best = q; } });
    return best ? nm(best) : nm(L);
  }

  /* --- the current view as a short string, and back --- */
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function viewState() {
    if (S.walk) return ['w', S.level, r3(W.pos.x), r3(W.pos.z), r3(W.floor), r3(W.yaw), r3(W.pitch)].concat(W.lift ? [r3(W.lift)] : []).join('_'); // lift only when raised: old links stay as they were
    return ['o', S.level, r3(goal.th), r3(goal.ph), r3(goal.r), r3(goal.t.x), r3(goal.t.y), r3(goal.t.z)].join('_');
  }
  function applyView(str) {
    var a = String(str || '').split('_'), k = a.shift(), n = a.map(Number);
    if (!/^[wo]$/.test(k) || n.some(isNaN)) return false;
    var li = Math.max(0, Math.min(D.levels.length - 1, n[0] | 0));
    if (li !== S.level) { S.level = li; S.sel = null; renderUI(); }
    if (k === 'w') {
      if (!S.walk) setWalk(true);
      if (!S.walk) return false;
      applyLevel();
      W.lift = Math.max(0.4 - EYE, Math.min(40, n[6] || 0)); W.crouch = false;
      endArrival(); W.floor = n[3]; W.target = null; W.pos.set(n[1], n[3], n[2]); W.eye.set(n[1], n[3] + EYE + W.lift, n[2]);
      W.yaw = W.vy = n[4]; W.pitch = W.vp = n[5]; W.vel.set(0, 0, 0); lastRoom = null;
    } else {
      if (S.walk) setWalk(false);
      S.auto = false; goal.th = n[1]; goal.ph = n[2]; goal.r = n[3]; goal.t.set(n[4], n[5], n[6]); syncDock();
    }
    return true;
  }
  function viewUrl(view) {
    var u = new URL(location.href);
    u.searchParams.delete('debug'); u.searchParams.set('at', view || viewState());
    if (S.night) u.searchParams.set('night', '1'); else u.searchParams.delete('night');
    if (S.lang === 'en') u.searchParams.set('lang', 'en'); else u.searchParams.delete('lang');
    if (S.ceil !== (D.ceiling === 'revit' ? 'revit' : 'cove')) u.searchParams.set('ceil', S.ceil); else u.searchParams.delete('ceil'); // only when it differs from the project's own
    return u.toString();
  }
  // Opening a shared view: language and night at once, the camera when the model is in.
  if (Q.get('lang') === 'en') S.lang = 'en';
  if (Q.get('night') === '1') S.night = true;
  function whenModel(fn) {
    (function wait() { if (!MESH || (meshReady && meshGroups.arch)) fn(); else setTimeout(wait, 300); })();
  }
  if (Q.get('at')) whenModel(function () { setTimeout(function () { applyView(Q.get('at')); }, 200); });
  $('btnShare').onclick = function () {
    var url = viewUrl(), title = nm(D.project) + (BRAND ? ' · NITAQ' : '');
    if (navigator.share) navigator.share({ title: title, text: T('shareText'), url: url }).catch(function () { /* closed */ });
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { say(T('copied')); }, function () { window.open('https://wa.me/?text=' + encodeURIComponent(title + ' ' + url), '_blank', 'noopener'); });
    else window.open('https://wa.me/?text=' + encodeURIComponent(title + ' ' + url), '_blank', 'noopener');
  };

  /* --- walk straight into a room (rooms list, tour) --- */
  function walkToRoom(r, li) { walkToSpot(r._c[0], r._c[1], li); }
  function walkToSpot(px, py, li) {
    if (MESH && !meshGroups.arch) return;
    if (li != null && li !== S.level) { S.level = li; S.sel = null; renderUI(); }
    if (!S.walk) setWalk(true);
    if (!S.walk) return;
    applyLevel();
    var p = P(px, py);
    if (!placeWalker(p.x, p.z)) return;
    W.yaw = W.vy = openView(); W.pitch = W.vp = 0.05; W.vel.set(0, 0, 0); lastRoom = null;
  }

  /* --- guided tour ---
     D.tour (optional, from the export or edited by the office): [{ view: <index in D.views> |
     room: <room name>, ar, en }]. Without it: the Revit views in a visiting order (outside and
     entrance, majlis, living, dining, kitchen, bedrooms), else the main rooms themselves. */
  var TOUR_ORDER = { outside: 0, entrance: 1, majlis: 2, living: 3, dining: 4, kitchen: 5, office: 6, bedroom: 7, other: 8 };
  var TOUR_TXT = {
    ar: { majlis: 'مجلس الضيوف: أول فراغ يستقبل الزائر، بجلسة واسعة وإضاءة دافئة.', living: 'المعيشة: قلب البيت اليومي، مفتوحة على الضوء الطبيعي.',
      dining: 'الطعام: طاولة العائلة قريبة من المطبخ.', kitchen: 'المطبخ: تشغيل مريح وتخزين كافٍ.', bedroom: 'غرفة نوم: هدوء وخصوصية وخزائن مدمجة.', office: 'المكتب: ركن هادئ للعمل والقراءة.',
      entrance: 'المدخل: أول انطباع عن المشروع.', outside: 'الواجهة والموقع العام.', other: '' },
    en: { majlis: 'The majlis: the first space a guest enters, generous seating and warm light.', living: 'Living: the everyday heart of the home, open to daylight.',
      dining: 'Dining: the family table, close to the kitchen.', kitchen: 'Kitchen: easy to work in, with ample storage.', bedroom: 'Bedroom: quiet, private, with built-in wardrobes.', office: 'The study: a quiet corner to work and read.',
      entrance: 'The entrance: the villa’s first impression.', outside: 'The facade and the site.', other: '' }
  };
  function kindOf(name, type) {
    var s = (name || '') + ' ' + (type || '');
    if (/majlis|مجلس/i.test(s)) return 'majlis';
    if (/entr|foyer|مدخل/i.test(s)) return 'entrance';
    if (/dining|طعام|سفرة/i.test(s)) return 'dining';
    if (/pantry|تحضير/i.test(s)) return 'other';
    if (/kitchen|مطبخ/i.test(s)) return 'kitchen';
    if (/office|study|مكتب/i.test(s)) return 'office';
    if (/bed|master|نوم/i.test(s)) return 'bedroom';
    if (/living|family|lounge|sitting|hall|معيشة|جلوس|صالة/i.test(s)) return 'living';
    if (/outside|خارج|facade|واجهة/i.test(s)) return 'outside';
    return 'other';
  }
  function tourStops() {
    var views = D.views || [];
    function roomByName(nmx) { var hit = null; D.levels.forEach(function (L, i) { L.rooms.forEach(function (r) { if (!hit && (r.name === nmx || r.nameAr === nmx)) hit = { x: r._c[0], y: r._c[1], li: i, room: r }; }); (L.notes || []).forEach(function (n) { if (!hit && (n.name === nmx || n.nameAr === nmx)) hit = { x: n.x, y: n.y, li: i }; }); }); return hit; }
    if (D.tour && D.tour.length) return D.tour.map(function (t) {
      var v = t.view != null ? views[t.view] : null, at = !v && t.room ? roomByName(t.room) : null;
      return v ? { view: v, ar: t.ar, en: t.en, title: sceneName(v) } : at ? { x: at.x, y: at.y, li: at.li, room: at.room, ar: t.ar, en: t.en, title: t.room } : null;
    }).filter(Boolean);
    // The main spaces of every level (Revit rooms and plan labels), each seen from a Revit view
    // standing in it when there is one; the outside first. Five bedrooms make a dull tour: three.
    var cands = [], seen = {};
    D.levels.forEach(function (L, li) {
      L.rooms.forEach(function (r) {
        var k = kindOf(r.name + ' ' + (r.nameAr || '')); // the name first: a store typed "hall" is not a living room
        if (k === 'other') k = { majlis: 'majlis', living: 'living', dining: 'dining', bedroom: 'bedroom', kitchen: 'kitchen' }[r.type] || 'other';
        if (TOUR_SKIP.test(r.name + ' ' + (r.nameAr || ''))) k = 'other';
        if (k !== 'other' && k !== 'outside' && r.area >= 6) cands.push({ x: r._c[0], y: r._c[1], li: li, kind: k, title: nm(r), room: r, poly: r.poly, area: r.area });
      });
      (L.notes || []).forEach(function (n) {
        var k = kindOf(n.name + ' ' + (n.nameAr || ''));
        if (k !== 'other' && k !== 'outside' && !TOUR_SKIP.test(n.name + ' ' + (n.nameAr || ''))) cands.push({ x: n.x, y: n.y, li: li, kind: k, title: nm(n), area: 0 });
      });
    });
    var beds = 0, stops = [];
    cands.sort(function (a, b) { return a.li - b.li || TOUR_ORDER[a.kind] - TOUR_ORDER[b.kind] || b.area - a.area; }).forEach(function (c) {
      var key = c.li + '|' + c.title; if (seen[key]) return; seen[key] = 1;
      if (c.kind === 'bedroom' && !/master|ماستر|رئيس/i.test(c.title) && ++beds > 2) return;
      c.view = views.filter(function (v) { return sceneLevel(v) === c.li && (c.poly ? inPoly(v.eye[0], v.eye[1], c.poly) : Math.hypot(v.eye[0] - c.x, v.eye[1] - c.y) < 3); })[0] || null;
      stops.push(c);
    });
    var out = views.filter(function (v) { return sceneName(v) === T('outside'); })[0];
    if (out) stops.unshift({ view: out, kind: 'outside', title: T('outside') });
    return stops.slice(0, 14);
  }
  var TOUR_SKIP = /outdoor|outside|terrace|balcon|patio|pergola|garden|pool|roof|double|stor|خارج|تراس|شرف|حديقة|مسبح|سطح|مزدوج|مخزن/i;
  var tour = { stops: [], i: -1, auto: false, timer: 0 };
  function tourText(s) {
    var own = S.lang === 'ar' ? s.ar : s.en;
    if (own) return own;
    var base = TOUR_TXT[S.lang][s.kind || 'other'] || '';
    var area = s.room ? s.room.area.toFixed(1) + ' ' + T('m') : '';
    return [base, area].filter(Boolean).join(' · ');
  }
  function tourGo(i) {
    if (!tour.stops.length) return;
    tour.i = (i + tour.stops.length) % tour.stops.length;
    var s = tour.stops[tour.i];
    if (s.view) goScene(s.view); else walkToSpot(s.x, s.y, s.li);
    renderTour();
    clearTimeout(tour.timer);
    if (tour.auto) tour.timer = setTimeout(function () { if (tour.i < tour.stops.length - 1) tourGo(tour.i + 1); else { tour.auto = false; renderTour(); } }, 9000);
  }
  function tourOpen(on) {
    clearTimeout(tour.timer); tour.auto = false;
    if (on) { tour.stops = tourStops(); if (!tour.stops.length) { say(T('tourNone')); return; } setTool(null); tourGo(0); }
    else tour.i = -1;
    renderTour();
  }
  function renderTour() {
    var el = $('tour'), on = tour.i >= 0;
    el.hidden = !on; $('bTour').classList.toggle('on', on); $('app').classList.toggle('touring', on);
    if (!on) return;
    var s = tour.stops[tour.i];
    $('tourStep').textContent = (tour.i + 1) + ' / ' + tour.stops.length;
    $('tourTitle').textContent = s.title;
    $('tourText').textContent = tourText(s);
    $('tourPrev').textContent = T('prev'); $('tourNext').textContent = tour.i === tour.stops.length - 1 ? T('tourEnd') : T('next');
    $('tourPlay').textContent = tour.auto ? T('pause') : T('play');
    $('tourClose').setAttribute('aria-label', T('close'));
  }
  $('bTour').onclick = function () { tourOpen(tour.i < 0); };
  $('tourPrev').onclick = function () { tourGo(tour.i - 1); };
  $('tourNext').onclick = function () { if (tour.i === tour.stops.length - 1) tourOpen(false); else tourGo(tour.i + 1); };
  $('tourPlay').onclick = function () { tour.auto = !tour.auto; if (tour.auto) tourGo(tour.i); else { clearTimeout(tour.timer); renderTour(); } };
  $('tourClose').onclick = function () { tourOpen(false); };
  window.addEventListener('keydown', function (e) {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (tour.i >= 0 && (e.key === 'PageDown' || e.key === 'n')) { e.preventDefault(); $('tourNext').onclick(); }
    else if (tour.i >= 0 && (e.key === 'PageUp' || e.key === 'p')) { e.preventDefault(); tourGo(tour.i - 1); }
    else if (e.key === 'Escape' && tool) setTool(null);
    else if (e.key === 'Escape' && tour.i >= 0 && !S.walk) tourOpen(false);
  });

  /* --- tools: tap a surface to measure, or to pin a note --- */
  function setTool(t) {
    tool = tool === t ? null : t;
    $('bMeasure').classList.toggle('on', tool === 'measure'); $('bNote').classList.toggle('on', tool === 'note');
    $('app').classList.toggle('tooling', !!tool);
    if (tool === 'measure') { clearMeasure(); say(T('measureHint')); }
    if (tool === 'note') say(T('noteHint'));
    if (!tool) clearMeasure();
    if (pbarReady) syncPresent();
  }
  $('bMeasure').onclick = function () { setTool('measure'); };
  $('bNote').onclick = function () { setTool('note'); };
  var tapAt = null;
  canvas.addEventListener('pointerdown', function (e) { tapAt = tool ? [e.clientX, e.clientY, Date.now()] : null; }, true);
  canvas.addEventListener('pointerup', function (e) {
    if (!tool || !tapAt) return;
    var still = Math.hypot(e.clientX - tapAt[0], e.clientY - tapAt[1]) < 6 && Date.now() - tapAt[2] < 600;
    tapAt = null;
    if (!still) return;
    moved = 99; // the viewer's own tap (walk there / select a room) gives way to the tool
    var h = surfaceAt(e);
    if (!h) { say(T('farTap')); return; }
    if (tool === 'measure') measureTap(h.point.clone());
    else noteTap(h.point.clone());
  }, true);

  // Measuring: two taps, a gold line and its length (with the level and height parts).
  var mPts = [], mGroup = new THREE.Group(); scene.add(mGroup);
  var mMat = new THREE.LineBasicMaterial({ color: 0xC9A25D, depthTest: false, transparent: true });
  var mDot = new THREE.MeshBasicMaterial({ color: 0xC9A25D, depthTest: false, transparent: true });
  var mLabel = document.createElement('div'); mLabel.className = 'lbl measure'; mLabel.hidden = true;
  function clearMeasure() { mPts = []; while (mGroup.children.length) { var c = mGroup.children.pop(); if (c.geometry) c.geometry.dispose(); } mLabel.hidden = true; }
  function measureTap(p) {
    if (mPts.length >= 2) clearMeasure();
    mPts.push(p);
    var dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), mDot); dot.position.copy(p); dot.renderOrder = 10; dot.userData.presentAid = true; mGroup.add(dot);
    if (mPts.length < 2) return;
    var a = mPts[0], b = mPts[1], line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mMat);
    line.renderOrder = 10; line.userData.presentAid = true; mGroup.add(line);
    var d = a.distanceTo(b), hz = Math.hypot(a.x - b.x, a.z - b.z), vt = Math.abs(a.y - b.y), u = S.lang === 'ar' ? ' م' : ' m';
    mLabel.innerHTML = '';
    mLabel.appendChild(document.createTextNode(d.toFixed(2) + u));
    if (hz > 0.05 && vt > 0.05) { var sm = document.createElement('small'); sm.textContent = T('horiz') + ' ' + hz.toFixed(2) + ' · ' + T('vert') + ' ' + vt.toFixed(2); mLabel.appendChild(sm); }
    mLabel.hidden = false;
  }

  /* --- client notes --- */
  var notes = [], noteEls = [], pendingAt = null;
  var NKEY = 'nitaq-notes-' + SLUG;
  function localNotes() { try { return JSON.parse(localStorage.getItem(NKEY) || '[]'); } catch (e) { return []; } }
  function saveLocal() { try { localStorage.setItem(NKEY, JSON.stringify(notes)); } catch (e) { /* private mode */ } }
  function cloud(method, body) {
    var url = API + '/functions/v1/showcase?v=' + encodeURIComponent(LINK) + (method === 'GET' ? '&notes=1' : '');
    return fetch(url, { method: method, cache: 'no-store', headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {}, body: method === 'POST' ? JSON.stringify(body) : undefined })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function loadNotes() {
    notes = localNotes();
    renderNotes();
    if (CLOUD) cloud('GET').then(function (b) { if (b && b.notes) { notes = b.notes; saveLocal(); renderNotes(); } }).catch(function () { /* offline: the local copy */ });
  }
  function noteTap(p) {
    pendingAt = { at: [r3(p.x), r3(p.y), r3(p.z)], level: levelOfY(p.y), room: roomNameAt(p), view: viewState() };
    $('noteText').value = ''; $('noteWho').value = localStorage.getItem('nitaq-note-name') || '';
    $('noteRoom').textContent = pendingAt.room;
    $('noteDialog').showModal(); setTimeout(function () { $('noteText').focus(); }, 30);
  }
  $('noteCancel').onclick = function () { $('noteDialog').close(); pendingAt = null; };
  $('noteSave').onclick = function () {
    var text = $('noteText').value.trim().slice(0, 1000), who = $('noteWho').value.trim().slice(0, 80);
    if (!text || !pendingAt) { $('noteText').focus(); return; }
    try { localStorage.setItem('nitaq-note-name', who); } catch (e) { /* private mode */ }
    var n = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: text, author: who, at: pendingAt.at, level: pendingAt.level,
      room: pendingAt.room, view: pendingAt.view, version: D.version || 0, status: 'new', created_at: new Date().toISOString() };
    notes.push(n); saveLocal(); renderNotes();
    $('noteDialog').close(); pendingAt = null; setTool(null); say(T('noteSaved'));
    if (CLOUD) cloud('POST', { op: 'note', note: n }).then(function (b) { if (b && b.note) { Object.assign(n, b.note); saveLocal(); renderNotes(); } }).catch(function () { say(T('noteLocal')); });
  };
  function goNote(n) { if (!applyView(n.view)) { S.level = n.level; renderUI(); } }
  function noteLine(n, i) { return (i + 1) + '. ' + n.room + ': ' + n.text + (n.author ? ' (' + n.author + ')' : '') + '\n' + viewUrl(n.view); }
  $('noteSend').onclick = function () {
    var open = notes.filter(function (n) { return n.status !== 'done'; });
    if (!open.length) { say(T('noNotes')); return; }
    var msg = nm(D.project) + ' · ' + T('notes') + (D.version ? ' · v' + D.version : '') + '\n\n' + open.map(noteLine).join('\n\n');
    window.open('https://wa.me/' + OFFICE_WA + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  };
  function renderNotes() {
    var ul = $('notes'); if (!ul) return;
    ul.innerHTML = ''; noteEls.forEach(function (e) { e.el.remove(); }); noteEls = [];
    $('kNotes').textContent = T('notes'); $('noteSend').textContent = T(BRAND ? 'noteSend' : 'noteSendPlain'); $('noteEmpty').textContent = T('noteEmpty');
    $('noteEmpty').hidden = notes.length > 0; $('noteSend').hidden = !notes.length;
    notes.forEach(function (n, i) {
      var li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span');
      a.style.fontWeight = 400; a.textContent = (i + 1) + ' · ' + n.text; s.textContent = n.room + (n.status === 'done' ? ' · ' + T('noteDone') : n.reply ? ' · ' + T('noteReplied') : '');
      li.appendChild(a); li.appendChild(s);
      if (n.reply) { var rp = document.createElement('small'); rp.className = 'reply'; rp.textContent = T(BRAND ? 'office' : 'officePlain') + ': ' + n.reply; li.appendChild(rp); }
      li.tabIndex = 0; li.onclick = function () { goNote(n); }; li.onkeydown = function (e) { if (e.key === 'Enter') goNote(n); };
      if (!CLOUD) { var x = document.createElement('button'); x.className = 'del'; x.textContent = '×'; x.setAttribute('aria-label', T('delete')); x.onclick = function (e) { e.stopPropagation(); notes.splice(notes.indexOf(n), 1); saveLocal(); renderNotes(); }; li.appendChild(x); }
      ul.appendChild(li);
      var pin = document.createElement('div'); pin.className = 'pin' + (n.status === 'done' ? ' done' : ''); pin.textContent = i + 1; pin.title = n.text;
      $('marks').appendChild(pin); noteEls.push({ el: pin, p: new THREE.Vector3(n.at[0], n.at[1], n.at[2]), level: n.level });
    });
  }

  /* --- published versions: switch at the same camera (owner links only) --- */
  function renderVersions() {
    var box = $('verSec'), vs = D.versions || [];
    box.hidden = !(CLOUD && vs.length > 1);
    if (box.hidden) return;
    $('kVer').textContent = T('versions');
    var sel = $('verSel'); sel.innerHTML = '';
    vs.slice().sort(function (a, b) { return b.version - a.version; }).forEach(function (v) {
      var o = document.createElement('option'); o.value = v.version;
      o.textContent = 'v' + v.version + ' · ' + new Date(v.created_at).toLocaleDateString(S.lang === 'ar' ? 'ar-EG' : 'en-GB') + (v.note ? ' · ' + v.note : '');
      if (v.version === D.version) o.selected = true; sel.appendChild(o);
    });
    sel.onchange = function () { // same link, other version, same view: a before/after at one camera
      var u = new URL(viewUrl()); u.searchParams.set('ver', sel.value); location.href = u.toString();
    };
  }

  /* --- labels on screen: pins and the measurement follow the camera --- */
  $('marks').appendChild(mLabel);
  var sp = new THREE.Vector3();
  function placeAt(el, p, show) {
    if (!show) { el.style.display = 'none'; return; }
    sp.copy(p).project(camera);
    if (sp.z > 1 || sp.z < -1) { el.style.display = 'none'; return; }
    var r = canvas.getBoundingClientRect();
    el.style.display = ''; el.style.left = ((sp.x + 1) / 2 * r.width) + 'px'; el.style.top = ((1 - sp.y) / 2 * r.height) + 'px';
  }
  (function follow() {
    requestAnimationFrame(follow);
    noteEls.forEach(function (n) { placeAt(n.el, n.p, S.walk ? Math.abs(n.p.y - W.eye.y) < 4 : n.level === S.level); });
    if (!mLabel.hidden && mPts.length === 2) placeAt(mLabel, sp.addVectors(mPts[0], mPts[1]).multiplyScalar(0.5).clone(), true);
  })();

  /* --- robustness: a lost graphics context says so instead of freezing --- */
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    var n = $('loading'); n.hidden = false; n.style.backgroundImage = '';
    n.innerHTML = ''; n.appendChild(document.createTextNode(T('glLost') + ' '));
    var b = document.createElement('button'); b.className = 'chip'; b.textContent = T('reload'); b.onclick = function () { location.reload(); }; n.appendChild(b);
  });

  function presentUI() {
    if (!presentReady) return;
    $('bTour').textContent = T('tour'); $('bMeasure').textContent = T('measure'); $('bNote').textContent = T('note');
    $('noteTitle').textContent = T('noteNew'); $('noteText').placeholder = T('notePh'); $('noteWho').placeholder = T('noteWho');
    $('noteSave').textContent = T('save'); $('noteCancel').textContent = T('cancel');
    // rooms: in walk mode a tap walks into the room; lists answer the keyboard too
    D.levels[S.level].rooms.forEach(function (r) {
      var li = r._li; if (!li) return;
      li.tabIndex = 0; li.onkeydown = function (e) { if (e.key === 'Enter') li.onclick(); };
      li.onclick = function () { if (S.walk) walkToRoom(r, S.level); else select(r, true); };
    });
    [].forEach.call($('scenes').children, function (li) { li.tabIndex = 0; li.onkeydown = function (e) { if (e.key === 'Enter') li.onclick(); }; });
    renderTour(); renderNotes(); renderVersions(); renderPresent();
  }

  /* ---------- presentation layer (the owner, 2026-12-18: "the UI and the moves" of a villa-site reel) ----------
     A floor bar on top (exterior, then each floor), the spaces of the floor as cards along the bottom, and a
     gliding flight into a space at eye level. Free walk stays one tap away; every older tool sits behind "Tools",
     the details panel behind "Details" (both remembered on the device). ?present=0 brings the old screen back. */
  var PRESENT = !/[?&]present=0(&|$)/.test(location.search), pbarReady = false, pAt = null;
  var P_SKIP = /\b(?:lift|elevator|shaft|duct|store|storage|roof|double\s*h(?:e)?ight|void|doub?l?e\s*h(?:e)?igh?t|sikka|road|ff\s*rf|g\+\d\s*villa)\b|^\s*st\.?(?:\s|$)|مصعد|مخزن|سطح|مزدوج|شفت/i;
  var P_ICON = {
    bedroom: '<path d="M3 18v-7h18v7M3 14h18M6 11V8h5v3"/>', living: '<path d="M4 17v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5M4 17h16M6 10V8h12v2"/>',
    majlis: '<path d="M4 17v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5M4 17h16M6 10V8h12v2"/>', dining: '<path d="M4 10h16M7 10v8M17 10v8M9 6h6"/>',
    kitchen: '<path d="M5 11h14v7H5zM8 11V7M12 11V6M16 11V7"/>', office: '<path d="M4 10h16M6 10v8M18 10v8M9 6h6v4"/>',
    entrance: '<path d="M7 20V4h10v16M14 12h.01"/>', wet: '<path d="M12 4c3 4 5 6.5 5 9a5 5 0 0 1-10 0c0-2.5 2-5 5-9z"/>',
    other: '<rect x="5" y="5" width="14" height="14" rx="2"/>'
  };
  // the cards show the living spaces only: no bathrooms or dressing rooms (the owner, 2026-12-18)
  var P_SERVICE = /\b(?:bath(?:room)?|toilet|w\.?c|powder|wash(?:room)?|dress(?:ing)?|closet|wardrobe|walk[\s-]*in)\b|حمام|دورة\s*مياه|مغسلة|ملابس|خزانة/i;
  function presentSpaces(li) {
    var L = D.levels[li], out = [];
    L.rooms.forEach(function (r) {
      var nm0 = (r.name || '') + ' ' + (r.nameAr || '');
      if (P_SKIP.test(nm0) || P_SERVICE.test(nm0) || r.type === 'wet') return;
      var k = kindOf(r.name, r.type);
      out.push({ name: nm(r), area: r.area, x: r._c[0], y: r._c[1], k: k, room: r });
    });
    (L.notes || []).forEach(function (n) {
      if (P_SKIP.test((n.name || '') + ' ' + (n.nameAr || '')) || P_SERVICE.test((n.name || '') + ' ' + (n.nameAr || ''))) return;
      out.push({ name: nm(n), area: 0, x: n.x, y: n.y, k: kindOf(n.name, '') });
    });
    var ord = function (k) { return k === 'wet' ? 20 : k === 'other' ? 15 : TOUR_ORDER[k] != null ? TOUR_ORDER[k] : 10; };
    return out.sort(function (a, b) { return ord(a.k) - ord(b.k) || b.area - a.area; });
  }
  function presentFade(fn) { // a short veil while the floor changes under the camera
    var el = $('pfade'); if (calm || !el) { fn(); return; }
    el.classList.add('on');
    setTimeout(function () { fn(); requestAnimationFrame(function () { el.classList.remove('on'); }); }, 200);
  }
  function presentExterior() {
    pAt = 'ext';
    presentFade(function () {
      if (S.walk) setWalk(false);
      if (tourShown()) closeTour();
      // the whole house with every floor and its roof, three-quarter on from the gate side, slowly turning
      S.sel = null; S.full = true; S.level = D.levels.length - 1; pAt = 'ext'; // leaving the walk just above reset it
      $('app').classList.add('p-ext');
      applyLevel(); renderUI();
      $('bDoll').classList.add('on'); $('bPlan').classList.remove('on');
      var g = D.levels.findIndex(function (l) { return l.elevation >= -0.5; }), gy = g >= 0 ? D.levels[g].elevation : 0;
      home(1.08); goal.r = HOME.r * 0.92; goal.t.y = gy + 3;
      if (outsideGround) { var a = arrival(), hb = houseBox(), c = hb.getCenter(new THREE.Vector3()); if (isFinite(a.p.x)) goal.th = Math.atan2(a.p.x - c.x, a.p.z - c.z) + 0.45; }
      S.auto = false; syncDock(); paint(); // no turning on its own (the owner, 2026-12-18)
    });
  }
  function presentFloor(li) {
    pAt = li; $('app').classList.remove('p-ext');
    presentFade(function () {
      if (S.walk) setWalk(false);
      if (tourShown()) closeTour();
      S.full = false; S.level = li; S.sel = null; applyLevel(); renderUI(); mode(true);
    });
  }
  var pRight = new THREE.Vector3(), pDir = new THREE.Vector3(), pOrg = new THREE.Vector3(), pRay = new THREE.Raycaster();
  function lowThings() { var l = []; scene.traverseVisible(function (o) { if (o.isMesh && o.type !== 'Reflector' && o.material && !o.material.transparent && o !== outsideGround) l.push(o); }); return l; }
  function footCrowd(x, z, y, yaw, list) { // how much of the foot of the picture something close by fills (21 rays, 1.4 m)
    var n = 0, d = new THREE.Vector3(), from = new THREE.Vector3(x, y, z);
    for (var a = -0.45; a < 0.5; a += 0.15) for (var down = 0.25; down < 0.8; down += 0.22) {
      pRay.set(from, d.set(Math.sin(yaw + a), -down, -Math.cos(yaw + a)).normalize()); pRay.near = 0; pRay.far = 1.4;
      if (pRay.intersectObjects(list, false).length) n++;
    }
    return n;
  }
  /* Where an estate photographer would stand: in the corner of the space by its door, looking across to the far
     corner (two walls and the whole floor in view), never with a wardrobe or a wall right in front of the lens. */
  function presentShot(sp, li) {
    var r = sp.room, poly = r && r.poly; if (!poly || poly.length < 3) return null;
    var L = D.levels[li], x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    poly.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ins = Math.min(0.6, (x1 - x0) / 4, (y1 - y0) / 4);
    var doors = []; ((D.mesh && D.mesh.doors) || []).forEach(function (d) { (Array.isArray(d[0]) ? d : [d]).forEach(function (q) { if (q[0] > x0 - 0.4 && q[0] < x1 + 0.4 && q[1] > y0 - 0.4 && q[1] < y1 + 0.4) doors.push(q); }); });
    var corners = [[x0 + ins, y0 + ins], [x1 - ins, y0 + ins], [x0 + ins, y1 - ins], [x1 - ins, y1 - ins]].filter(function (q) { return inPoly(q[0], q[1], poly); });
    var near = function (q) { return doors.length ? Math.min.apply(null, doors.map(function (d) { return Math.hypot(d[0] - q[0], d[1] - q[1]); })) : 0; };
    // near the door, but clear of its leaf: doors swing open as the visitor comes close (116: a leaf filled the view)
    var rank = function (q) { var d = near(q); return doors.length && d < 1.1 ? 100 - d : d; };
    corners.sort(function (a, b) { return rank(a) - rank(b); });
    var second = null, lowHits = [], hits = []; // everything that can stand in front of the lens: walls, furniture, door leaves (116: an open leaf 40 cm ahead)
    lowHits = lowThings();
    scene.traverseVisible(function (o) { if (o.isMesh && !o.isInstancedMesh && o.type !== 'Reflector' && !(o.material && o.material.transparent) && o !== outsideGround) hits.push(o); });
    var fy = L.elevation + (L._slabTop || 0) + 1.45;
    for (var i = 0; i < corners.length; i++) {
      var q = corners[i], e = P(q[0], q[1]), c = P(cx, cy), far = P(x0 + x1 - q[0], y0 + y1 - q[1]);
      var dir = new THREE.Vector3(far.x - e.x, 0, far.z - e.z), len = dir.length(); dir.normalize();
      var ok = [0, 0.3, -0.3].every(function (da) { // straight on and a little to each side
        var dd = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), da);
        pRay.set(new THREE.Vector3(e.x, fy, e.z), dd); pRay.near = 0; pRay.far = len;
        var h = pRay.intersectObjects(hits, false)[0];
        return !(h && h.distance < Math.min(1.2, len * 0.45));
      });
      if (!ok) continue; // a door leaf, a wardrobe or a wall right ahead
      var shot = { x: e.x, z: e.z, yaw: Math.atan2(c.x - e.x, -(c.z - e.z)) };
      // nor a plant or a side table filling the foot of the picture (4067's majlis, 2026-12-24): the next corner, if one is clear
      var full = footCrowd(e.x, e.z, fy, shot.yaw, lowHits);
      if (!full) return shot;
      if (!second || full < second.full) { shot.full = full; second = shot; }
    }
    return second;
  }
  function presentFly(sp, li) { // from wherever the camera is, a gliding arc down to the space at eye level
    if (MESH && !meshGroups.arch) return;
    var from = { p: camera.position.clone(), q: camera.quaternion.clone() };
    if (tourShown()) closeTour();
    S.full = false; pAt = li; $('app').classList.remove('p-ext');
    walkToSpot(sp.x, sp.y, li);
    if (!S.walk) return;
    var shot = presentShot(sp, li), yaw = W.yaw;
    if (shot && placeWalker(shot.x, shot.z)) yaw = shot.yaw;
    else { // no plan outline: stand back against the wall behind, looking down the longest free line (glass does not stop it: 4 m at most)
      pDir.set(Math.sin(yaw), 0, -Math.cos(yaw)).negate();
      var back = Math.min(blockedAt(pOrg.set(W.pos.x, W.floor + CHEST, W.pos.z), pDir, 4), 4), step = Math.min(back - 0.5, 1.8);
      if (step > 0.3) { var x0 = W.pos.x, z0 = W.pos.z; if (!placeWalker(x0 + pDir.x * step, z0 + pDir.z * step)) placeWalker(x0, z0); }
      // a plant or a table right at the lens: a step aside or a turn, whichever leaves the picture clear
      var things = lowThings(), hx = W.pos.x, hz = W.pos.z, best = { n: footCrowd(hx, hz, W.eye.y, yaw, things), x: hx, z: hz, yaw: yaw };
      [0.6, -0.6, 1.1, -1.1].forEach(function (side) {
        if (!best.n) return;
        var tx = hx - pDir.z * side, tz = hz + pDir.x * side;
        if (blockedAt(pOrg.set(hx, W.floor + CHEST, hz), pRight.set(-pDir.z * Math.sign(side), 0, pDir.x * Math.sign(side)), 1.5) < Math.abs(side) + 0.35 || !placeWalker(tx, tz)) return;
        [0, 0.26, -0.26].forEach(function (t) { var n = footCrowd(W.pos.x, W.pos.z, W.eye.y, yaw + t, things); if (n < best.n) best = { n: n, x: W.pos.x, z: W.pos.z, yaw: yaw + t }; });
      });
      placeWalker(best.x, best.z); yaw = best.yaw;
    }
    W.yaw = W.vy = yaw; W.pitch = W.vp = 0.09; // the furniture and floor, less ceiling (the lens shifts, walls stay upright)
    W.vel.set(0, 0, 0); W.keys = {}; W.target = null;
    if (sp.room) S.sel = sp.room;
    var o = new THREE.Object3D(); o.rotation.set(shiftOf(W.vp) - W.vp, -W.vy, 0, 'YXZ');
    var to = W.eye.clone(), mid = from.p.clone().lerp(to, 0.55); mid.y = Math.max(to.y + 2.5, (from.p.y + to.y) * 0.55);
    if (!calm) fly = { t: 0, dur: 2.6, from: from, to: { p: to, q: o.quaternion.clone() }, mid: mid };
    syncPresent();
  }
  function tourShown() { return !$('tour').hidden; } // not tourOpen: a second function of that name silently replaced the one that starts the tour
  function closeTour() { var x = $('tourClose'); if (x) x.click(); }
  function renderPresent() {
    if (!PRESENT) return;
    var bar = $('pbar'), cards = $('pcards'); if (!bar || !cards) return;
    $('app').classList.add('present');
    bar.innerHTML = '';
    var seg = document.createElement('div'); seg.className = 'pseg'; seg.setAttribute('role', 'tablist');
    function tab(label, on, fn, key) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ptab'; b.textContent = label; b.dataset.k = key;
      b.setAttribute('role', 'tab'); b.onclick = fn; seg.appendChild(b); return b;
    }
    if (MESH) tab(T('pExt'), false, presentExterior, 'ext');
    D.levels.forEach(function (l, i) { if (l.rooms.length || (l.notes || []).length) tab(nm(l), false, function () { presentFloor(i); }, String(i)); });
    bar.appendChild(seg);
    // the tool in use, with one tap to leave it (the tools themselves are in the menu)
    var tl = document.createElement('button'); tl.type = 'button'; tl.className = 'pchip on'; tl.id = 'pTool'; tl.hidden = true;
    tl.onclick = function () { setTool(tool); };
    bar.appendChild(tl);
    var book = $('hdBook'); book.hidden = false; book.textContent = T('pBook'); book.href = $('cta').href;
    $('btnMenu').hidden = false; $('btnMenu').querySelector('span').textContent = T('menu');
    $('btnMenu').onclick = function () { menuOpen($('pmenu').hidden); };
    if (!$('pmenu').hidden) renderMenu();

    $('pWalk').onclick = function () { $('bWalk').onclick(); syncPresent(); };
    var strip = $('pstrip'); strip.innerHTML = ''; strip.setAttribute('aria-label', T('pRooms'));
    var cl = pAt === 'ext' ? Math.max(0, D.levels.findIndex(function (l) { return l.elevation >= -0.5; })) : S.level;
    presentSpaces(cl).forEach(function (sp) {
      var c = document.createElement('button'); c.type = 'button'; c.className = 'pcard'; c.dataset.k = sp.k;
      c.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (P_ICON[sp.k] || P_ICON.other) + '</svg><span><b></b><small></small></span>';
      c.querySelector('b').textContent = sp.name;
      c.querySelector('small').textContent = sp.area ? sp.area.toFixed(1) + ' ' + T('m') : nm(D.levels[cl]);
      c.onclick = function () { presentFly(sp, cl); };
      if (sp.room) sp.room._pc = c;
      strip.appendChild(c);
    });
    pbarReady = true; syncPresent();
  }
  /* One menu for everything that is not a floor, a room or the walk (user, 2026-12-23: "smarter, simpler,
     shorter"). Each row presses the button that already does the job, so there is one place for the logic. */
  function menuGroups() {
    var inWalk = S.walk, phone = MOB.matches;
    var show = [{ b: 'bFurn', sw: 1 }, { b: 'bGarden', sw: 1 }, { b: 'bPalms', sw: 1 }, { b: 'bWalls', sw: 1 }, { t: T('two'), on: S.two, sw: 1, fn: function () { setTwo(!S.two); } }];
    var tools = [{ b: 'bTour', t: T('tourG') }, { b: 'bMeasure' }, { b: 'bNote' }, { b: 'bPlan', off: 'bDoll' }, { b: 'bReset', t: T('resetV') }];
    var save = [{ b: 'btnPhoto' }, { b: 'btnVideo' }, { b: 'btnCameraRoute' }];
    var more = [
      { t: T('pInfo'), on: $('app').classList.contains(phone ? 'sheet' : 'side-open'), fn: toggleInfo },
      { t: T('walkSet'), hide: !inWalk, on: $('app').classList.contains('set-open'), fn: function () { $('fSet').onclick(); } },
      { b: 'fFull', t: T('fullS') }, { b: 'btnLang', t: T('langName') }];
    return (introOn ? [] : [[T('mShow'), show], [T('mTools'), tools]]).concat([[T('mSave'), save], [T('mMore'), introOn ? more.slice(2) : more]]);
  }
  function toggleInfo() {
    if (MOB.matches) { $('fInfo').onclick(); return; }
    var on = $('app').classList.toggle('side-open');
    try { localStorage.setItem('nitaq.side', on ? '1' : '0'); } catch (e) { /* private mode */ }
    resize();
  }
  function renderMenu() {
    var box = $('pmenu'), held = [].indexOf.call(box.querySelectorAll('button'), document.activeElement); box.innerHTML = '';
    box.setAttribute('aria-label', T('menu'));
    menuGroups().forEach(function (g) {
      var sec = document.createElement('div'), h = document.createElement('div'), list = document.createElement('div');
      sec.className = 'pm-sec'; h.className = 'pm-k'; h.textContent = g[0]; list.className = 'pm-list';
      g[1].forEach(function (it) {
        var src = it.b ? $(it.b) : null; if (it.hide || (src && src.hidden)) return;
        var b = document.createElement('button'), on = src ? src.classList.contains('on') : !!it.on;
        b.type = 'button'; b.className = 'pm-i' + (it.sw ? ' sw-row' : '') + (on ? ' on' : '');
        b.textContent = it.t || src.textContent; b.disabled = !!(src && src.disabled);
        if (it.sw) { b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', on); b.appendChild(document.createElement('i')); }
        b.onclick = function () {
          if (!it.sw) menuOpen(false);
          if (it.fn) it.fn(); else (it.off && on ? $(it.off) : src).click();
          if (it.sw) renderMenu(); // a switch keeps the menu open: the change is seen beside it
        };
        list.appendChild(b);
      });
      if (list.children.length) { sec.appendChild(h); sec.appendChild(list); box.appendChild(sec); }
    });
    if (held >= 0 && box.querySelectorAll('button')[held]) box.querySelectorAll('button')[held].focus();
  }
  function menuOpen(on, back) {
    var box = $('pmenu'), btn = $('btnMenu'); if (box.hidden === !on) return;
    box.hidden = !on; btn.setAttribute('aria-expanded', String(on)); btn.classList.toggle('on', on);
    if (!on) { btn.blur(); if (back && !S.walk) btn.focus(); return; } // walking: the keys go back to the walk
    W.keys = {}; renderMenu(); // the arrows are the menu's now
    var r = btn.getBoundingClientRect(), w = box.offsetWidth, top = Math.round(document.querySelector('header').getBoundingClientRect().bottom + 8);
    var x = document.documentElement.dir === 'rtl' ? r.left : r.right - w;
    box.style.left = Math.round(Math.max(10, Math.min(innerWidth - w - 10, x))) + 'px';
    box.style.top = top + 'px'; box.style.maxHeight = 'calc(100dvh - ' + (top + 10) + 'px)';
  }
  document.addEventListener('pointerdown', function (e) {
    if (!$('pmenu').hidden && !e.target.closest('#pmenu,#btnMenu')) menuOpen(false);
  }, true);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('pmenu').hidden) { e.preventDefault(); e.stopImmediatePropagation(); menuOpen(false, true); }
  }, true);
  window.addEventListener('resize', function () { menuOpen(false); });
  function syncPresent() {
    if (!PRESENT) return;
    if ((S.walk || !S.full) && pAt === 'ext') { pAt = S.level; $('app').classList.remove('p-ext'); } // left the outside by another way
    var key = !S.walk && pAt === 'ext' ? 'ext' : String(S.level);
    [].forEach.call(document.querySelectorAll('#pbar .ptab'), function (b) { var on = b.dataset.k === key; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    var w = $('pWalk'); if (w) { w.textContent = S.walk ? T('pWalkOff') : T('pWalk'); w.classList.toggle('on', S.walk); }
    var tl = $('pTool'); if (tl) { tl.hidden = !tool; if (tool) { tl.textContent = T(tool) + '  ×'; tl.setAttribute('aria-label', T(tool) + ': ' + T('close')); } }
    D.levels[S.level].rooms.forEach(function (r) { if (r._pc) r._pc.classList.toggle('on', r === S.sel); });
  }
  if (PRESENT) {
    try { if (localStorage.getItem('nitaq.side') === '1') $('app').classList.add('side-open'); } catch (e) { /* private mode */ }
  }
  presentReady = true;
  try { if (localStorage.getItem('nitaq.two') === '0') S.two = false; } catch (e) { /* private mode */ }
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { S.bob = false; S.auto = false; }
  loadNotes();

  if (MESH) loadMesh();

  home(); cam.t.copy(goal.t);
  applyLevel(); applyNight(); renderUI(); resize(); frame();
})();
