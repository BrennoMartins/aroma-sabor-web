import {
  Archive,
  LayoutDashboard,
  Package,
  Receipt,
  ScanLine,
} from 'lucide-react'
import { Logo } from '../../components/Logo/Logo'
import { SidebarItem } from './SidebarItem'
import styles from './Sidebar.module.css'

const navigationItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/caixa', label: 'Caixa', icon: ScanLine },
  { to: '/products', label: 'Produtos', icon: Package },
  { to: '/inventory', label: 'Estoque', icon: Archive },
  { to: '/sales', label: 'Vendas', icon: Receipt },
] as const

type SidebarProps = {
  isOpen: boolean
  isDesktop: boolean
  onClose: () => void
}

export function Sidebar({ isOpen, isDesktop, onClose }: SidebarProps) {
  const asideClasses = [styles.sidebar, isOpen ? styles.sidebarOpen : '', isDesktop ? styles.sidebarDesktop : '']
    .filter(Boolean)
    .join(' ')

  return (
    <aside className={asideClasses} aria-label="Barra lateral principal">
      <div className={styles.brand}>
        <Logo src="/icons/logo-aroma-sabor.jpeg" alt="Logo oficial Aroma Sabor" size={56} className={styles.logo} />

        <div className={styles.brandText}>
          <strong className={styles.brandTitle}>Aroma Sabor OS</strong>
          <span className={styles.brandSubtitle}>Sistema PDV</span>
        </div>
      </div>

      <nav className={styles.navigation} aria-label="Principal">
        {navigationItems.map(({ to, label, icon }) => (
          <SidebarItem key={to} to={to} label={label} icon={icon} onNavigate={onClose} />
        ))}
      </nav>

      <a href="#main-content" className={styles.skipLink}>
        Ir para o conteudo
      </a>
    </aside>
  )
}