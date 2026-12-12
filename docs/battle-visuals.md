# 荆襄战场美术与验收

实战与生涯回放共用地表、光照、名将、火墙和营旗。新素材使用内置 `image_gen` 生成，按生成尺寸转为 JPEG。两张图各加载一次，在部队图集解码时并行读取。运行时不依赖图像生成服务。

| 素材 | 文件 | 说明 |
| --- | --- | --- |
| 地表 | [jingxiang-ground.jpg](../public/art/battle3d/jingxiang-ground.jpg) | 1774 × 887，贴图覆盖约 60 × 30 米，中路与世界坐标 z = 0 对齐。 |
| 天际 | [jingxiang-dusk.jpg](../public/art/battle3d/jingxiang-dusk.jpg) | 2172 × 724，右侧夕照配合场景方向光。 |

## 实机验证

运行 `npm run dev` 后，在另一终端运行 `PLAYTEST_URL=http://127.0.0.1:5173 npm run playtest:visuals`。脚本使用独立的浏览器上下文，分别跑宛城演练、刘备携赵云出征襄阳，以及破营回放和重播。设置 `PLAYTEST_RECORD=1` 可以附加原始画面和游戏混音。截图与报告默认保存在 `artifacts/playtests/battle-visuals/`。

- 进度达到 70 后，受压一侧的营火升高。达到 90 后，对应的三路进度条显示告急。99 仍可被阻击。
- 换旗只由战斗的夺旗裁决触发。时限判胜、弃守、普通追击和生擒均不会触发换旗。
- 新回放在采样中保存三路进度与双方阵营名称。旧片段缺少这两项时沿用蜀魏默认旗号，仍可按已记录的夺旗事件换旗。
- 全场俯视保留所有指挥目标。近景跟拍只在观看历史片段时使用。

## 地表最终生成提示词

```text
Use case: photorealistic-natural
Asset type: high-resolution diffuse ground texture for an original Three Kingdoms real-time strategy game. Wide 2:1, 2560x1280 if possible.
Primary request: single strictly vertical top-down orthographic aerial scan of a 60 by 30 metre expanse of EMPTY northern Chinese grassland with one broad, heavily worn and dusty Han-era road running approximately straight LEFT TO RIGHT through the exact horizontal center from edge to edge. Road occupies only 13% of picture height. Absolutely no perspective, horizon, sky or scenery above the ground. Uninterrupted, flat terrain material across the whole frame.
The road has soft ragged edges, several faint, uneven, old cart ruts, many overlapping hoofprints and gritty ochre grey-brown packed earth. Either side, irregular meadows of low sun-dried straw grass mixed with mossy olive and sage grass, broken by large patches of dusty, trampled bare sandy loam, in an organic, delicate mottled pattern. Slightly richer green in upper third, golden green and hay in bottom third. Sparse fine gravel, tiny pebbles. Art direction of a beautifully art-directed historical epic with realistic fine textures and natural colors, mid tones, restrained detail, clear separation between grasses and dust. Even bright ambient daylight with no cast shadows. Texture for a 3D ground mesh that receives its own shadows.
Avoid completely: trees, bushes, standing objects, cliffs, boulders, buildings, camps, figures, horses, metal, fire, smoke, water, paths crossing the road, borders, text, UI, symbols, grid, vignette.
```

## 天际最终生成提示词

```text
Use case: historical-scene
Asset type: very wide panoramic environment sky matte behind a real-time 3D strategy game. Landscape 3:1 aspect, width 2688 height 896.
A breathtaking, photoreal historical film still of distant rolling green and ochre mountain ranges in the Jingxiang region of ancient China on a mellow late summer evening. A dramatic diagonal of golden sunbeams through thin clouds and atmospheric haze in the valley. Low silhouettes of pine covered hills on the left tapering towards a luminous valley in the center, several ridges receding in layers into golden mist, warm pale gold sun low toward the far right with just a few delicate edges of silver cloud. A tiny ancient walled city on a secluded distant left ridge and a few very thin wisps of smoke as subtle details. Wide and quiet, a sense of enormous distance. Sky occupies the upper third, layered misty blue-grey distant mountains the middle third, soft warm olive small foothills and early autumn forest covering the bottom third. Rich tonal contrast and fine detail like a large-budget Chinese historical epic. No foreground object, no people, no close buildings, no graphics, no lettering, no watermark, no black bars, no illustration border.
```
