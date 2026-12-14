import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { touchLastSeen } from '@/lib/presence'

// POST /api/presence — marks the signed-in user as online, for pages without the header's notification check
export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) return new Response(null, { status: 401 })
  await touchLastSeen(session.user.email)
  return new Response(null, { status: 204 })
}
