import { Link } from 'react-router-dom'
import { Placeholder } from '../components/ui'

export function NotFoundPage() {
  return (
    <Placeholder title="Page not found">
      <Link to="/" className="text-accent underline">Go to Today</Link>
    </Placeholder>
  )
}
