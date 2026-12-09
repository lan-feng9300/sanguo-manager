export const battleLandscape = '/art/battle/jingxiang-field.jpg'

const sprite = (file: string, width: number, height: number, x: number, y: number) => ({
  url: '/art/battle/' + file + '.png',
  width,
  height,
  x,
  y,
})

export const heroArt = {
  赵云: {
    height: 584,
    frames: [
      sprite('zhao-yun-ready', 544, 587, 257, 584),
      sprite('zhao-yun-crouch', 608, 459, 277, 458),
      sprite('zhao-yun-thrust', 686, 406, 297, 388),
      sprite('zhao-yun-land', 545, 482, 276, 487),
    ],
  },
  张飞: {
    height: 528,
    frames: [
      sprite('zhang-fei-ready', 501, 535, 225, 528),
      sprite('zhang-fei-sweep', 780, 507, 301, 500),
    ],
  },
  诸葛亮: {
    height: 638,
    frames: [
      sprite('zhuge-liang-ready', 378, 639, 195, 638),
      sprite('zhuge-liang-cast', 789, 638, 304, 640),
    ],
  },
  黄忠: {
    height: 600,
    frames: [
      sprite('huang-zhong-ready', 558, 593, 275, 590),
      sprite('huang-zhong-raise', 546, 605, 292, 600),
      sprite('huang-zhong-draw', 545, 617, 284, 615),
      sprite('huang-zhong-release', 554, 617, 313, 615),
    ],
  },
  魏军骑将: {
    height: 602,
    frames: [
      sprite('wei-rider-ready', 458, 602, 214, 602),
      sprite('wei-rider-charge', 741, 476, 348, 477),
    ],
  },
  魏军弓将: {
    height: 598,
    frames: [
      sprite('wei-archer-ready', 472, 604, 219, 598),
      sprite('wei-archer-hit', 536, 563, 312, 560),
    ],
  },
}

export type HeroArt = (typeof heroArt)[keyof typeof heroArt]

// Socket on the release frame, measured from the planted feet in sheet pixels.
export const bowSocket = { x: 208, y: 444 }
