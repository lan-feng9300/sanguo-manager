import { createRoot } from 'react-dom/client'

const root = createRoot(document.getElementById('root')!)
const query = new URLSearchParams(window.location.search)
const show = query.get('show')

if (show === 'battlev3') {
  Promise.all([import('./ui/Battle3DShowcase'), import('./core/campaign')]).then(
    ([{ Battle3DShowcase }, { createStandaloneBattle }]) => root.render(<Battle3DShowcase createBattle={createStandaloneBattle} />),
  )
} else {
  Promise.all([import('./ui/App'), import('./ui/style.css')]).then(
    ([{ App }]) => root.render(<App rehearsal={show === 'battle3d'} rehearsalCamp={query.get('camp') === '1'} />),
  )
}
