import { createRoot } from 'react-dom/client'

const root = createRoot(document.getElementById('root')!)
const rehearsal = new URLSearchParams(window.location.search).get('show') === 'battle3d'
Promise.all([import('./ui/App'), import('./ui/style.css')]).then(
  ([{ App }]) => root.render(<App rehearsal={rehearsal} />),
)
