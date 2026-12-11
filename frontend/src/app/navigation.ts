import {
  House,
  Map,
  ClipboardCheck,
  Users,
  Route,
  CreditCard,
  Info,
} from 'lucide-react'

export const navigation = [
  { path: '/', label: 'Beranda', icon: House },
  { path: '/informasi', label: 'Informasi', icon: Map },
  { path: '/persiapan', label: 'Persiapan', icon: ClipboardCheck },
  { path: '/keluarga', label: 'Keluarga', icon: Users },
  { path: '/simulasi', label: 'Simulasi', icon: Route },
  { path: '/kartu-darurat', label: 'Kartu Darurat', icon: CreditCard },
  { path: '/tentang', label: 'Tentang', icon: Info },
]
