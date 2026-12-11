import { createRoot } from 'react-dom/client'

const root = createRoot(document.getElementById('root')!)
const query = new URLSearchParams(window.location.search)
const rehearsal = query.get('show') === 'battle3d'
Promise.all([import('./ui/App'), import('./ui/style.css')]).then(
  ([{ App }]) => root.render(<App rehearsal={rehearsal} rehearsalCamp={query.get('camp') === '1'} />),
)
