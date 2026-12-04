import { useEffect, useState } from 'react'
import { parseRoute } from './lib/router.js'
import HallPage from './components/HallPage.jsx'
import ARPage from './components/ARPage.jsx'
import AdminPage from './components/AdminPage.jsx'

export default function App() {
  const [route, setRoute] = useState(() => parseRoute())

  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  if (route.name === 'ar') return <ARPage key={route.caseId} caseId={route.caseId} />
  if (route.name === 'admin') return <AdminPage />
  return <HallPage />
}
