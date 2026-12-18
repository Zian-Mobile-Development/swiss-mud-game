import { GameShell } from '@/components/GameShell'
import { Account } from '@/components/Account'

function App() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {location.search === '?prototype' ? <GameShell /> : <Account />}
    </div>
  )
}

export default App
