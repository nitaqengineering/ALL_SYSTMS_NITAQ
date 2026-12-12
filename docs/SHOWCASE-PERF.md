# Showcase performance baseline — 2026-12-12

Measurements use the visible in-app desktop browser and the local Node preview on port 4177. Each of the first three saved camera positions is sampled over 120 rendered frames with GPU synchronization. Calls and triangles include post-processing and any shadow redraws in the sampled render. The material count is the number of distinct materials on the visible scene graph. First interactive is elapsed time from navigation, including startup and dependencies.

| Villa | View | Draw calls | Triangles | Materials | Median (ms) | P95 (ms) | First interactive (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| 116 | 1 | 428 | 470,490 | 519 | 9.0 | 11.7 | 6,303 |
| 116 | 2 | 618 | 618,716 | 519 | 9.5 | 12.6 | 6,303 |
| 116 | 3 | 366 | 410,394 | 518 | 7.4 | 9.1 | 6,303 |
| 4006 | 1 | 476 | 991,566 | 204 | 6.3 | 7.6 | 10,796 |
| 4006 | 2 | 726 | 1,510,191 | 204 | 12.7 | 17.5 | 10,796 |
| 4006 | 3 | 2,054 | 2,134,867 | 204 | 18.1 | 23.5 | 10,796 |
| 4067 | 1 | 1,666 | 1,458,570 | 181 | 11.1 | 15.4 | 8,746 |
| 4067 | 2 | 218 | 665,016 | 181 | 4.6 | 6.4 | 8,746 |
| 4067 | 3 | 1,652 | 1,394,790 | 182 | 10.5 | 12.1 | 8,746 |

| Budget | Phone | Desktop |
|---|---:|---:|
| Draw calls per frame, all passes | 400 | 1,200 |
| Visible triangles | 600,000 | 2,000,000 |
| Lights evaluated per pixel | 3 | 6 |
| Median walk frame | 22 ms | 10 ms |
| First interactive view | 4 s on 4G | 2 s |
| New programs when changing day/dusk/scheme | 0 | 0 |

Chrome emulation at 375×812 with 4× CPU slowdown is pending. A real-phone run is reserved for the owner. The live overlay is available in walk mode with `?debug&perf`.

## 2026-12-12 — المرحلة 1

المحاولة الأولى قللت تخصيص الذاكرة في حلقة الرسم؛ المحاولة الثانية شالت كمان السبوتات المطفية من حساب الإضاءة نهارًا. في 116 المدى نزل من 7.4–9.5 إلى 6.9–8.7 ms. في 4006 زاوية المعيشة ارتفعت من 18.1 إلى 24.2 ms مع تبدل حمل الرسم، فمعيار الأداء ما اتحققش واترجعت التعديلات. نتائج المحاولتين محفوظة برّه الريبو.
