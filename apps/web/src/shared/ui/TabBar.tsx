import { useLocation, useNavigate } from 'react-router-dom';
import Icon, { type IconName } from './Icon';

type Tab = { path: string; label: string; icon: IconName };

const TABS: Tab[] = [
  { path: '/', label: '首页', icon: 'users' },
  { path: '/history', label: '战绩', icon: 'chart' },
  { path: '/me', label: '我的', icon: 'gear' },
];

export default function TabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const visible = TABS.some((tab) => tab.path === location.pathname);

  return (
    <nav className={`tabbar${visible ? ' show' : ''}`} aria-hidden={!visible}>
      {TABS.map((tab) => {
        const active = tab.path === location.pathname;
        return (
          <button
            key={tab.path}
            type="button"
            className={active ? 'on' : ''}
            onClick={() => navigate(tab.path)}
          >
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
