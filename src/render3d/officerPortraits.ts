import { heroArt } from '../render/heroArt'

const portraits: Record<string, string> = {
  'zhao-yun': '/art/zhao-yun.jpg',
  'zhang-fei': '/art/zhang-fei.jpg',
  'cao-cao': '/art/cao-cao.jpg',
  'huang-zhong': heroArt.黄忠.frames[0].url,
  'xiahou-yuan': heroArt.魏军弓将.frames[0].url,
  'guan-yu': '/art/battle3d/guan-yu.jpg',
  'ma-chao': '/art/battle3d/ma-chao.jpg',
  'zhang-liao': '/art/battle3d/zhang-liao.jpg',
  liang: '/art/zhuge-liang.jpg',
}

export function officerPortrait(id: string) {
  return portraits[id] ?? (id.startsWith('capt-') ? portraits[id.slice(5)] : undefined)
}
