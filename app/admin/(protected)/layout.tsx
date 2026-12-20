import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import AdminNav from '@/components/admin/AdminNav'
import { ADMIN_THEME_SCRIPT } from '@/lib/adminTheme'
import './admin-dark.css'

export const metadata = { robots: { index: false, follow: false } }

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) redirect('/admin/sign-in')

  return (
    // data-admin-theme is set before paint by the inline script, then kept current by AdminThemeToggle.
    <div className="admin-root min-h-screen flex bg-slate-50" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: ADMIN_THEME_SCRIPT }} />
      <AdminNav />
      <main className="admin-main flex-1 overflow-auto pt-14 md:pt-0">{children}</main>
    </div>
  )
}
