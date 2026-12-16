import { Link, NavLink } from 'react-router-dom';
import { useTheme } from '../theme.jsx';
import { Sun, Moon, Database } from './Icons.jsx';

export default function TopNav({ children }) {
  const { theme, toggle } = useTheme();
  return (
    <header className="topnav">
      <Link to="/" className="brand">
        <span className="brand-logo">
          <Database size={16} />
        </span>
        Luyện SQL
      </Link>
      <nav>
        <NavLink to="/" end>
          Bài tập
        </NavLink>
        <NavLink to="/admin">Soạn đề</NavLink>
      </nav>
      <div className="topnav-right">
        {children}
        <button className="icon-btn" onClick={toggle} aria-label="Đổi giao diện sáng/tối" title="Đổi giao diện sáng/tối">
          {theme === 'light' ? <Sun /> : <Moon />}
        </button>
      </div>
    </header>
  );
}
