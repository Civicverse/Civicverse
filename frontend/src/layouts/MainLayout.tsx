import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { CIVICVERSE_LOGO } from '../assets/logo';

interface MainLayoutProps {
  children: React.ReactNode;
}

const primaryLinks: { label: string; path: string }[] = [
  { label: 'Vault', path: '/vault' },
  { label: 'Avatar Studio', path: '/wardrobe' },
  { label: 'Gathering Grounds', path: '/foyer' },
  { label: 'CivicWatch', path: '/civicwatch' },
  { label: 'Governance', path: '/governance' },
  { label: 'Treasury', path: '/treasury' },
  { label: 'Mining Pool', path: '/mining-pool' },
];

export function MainLayout({ children }: MainLayoutProps) {
  const location = useLocation();
  const isVaultPage = location.pathname === '/' || location.pathname === '/vault';
  const isFoyerPage = location.pathname === '/foyer';

  return (
    <div className="min-h-screen bg-gradient-dark text-white">
      {!isVaultPage && !isFoyerPage && (
        <header className="cv-site-header">
          <div className="cv-site-header__top">
            <NavLink to="/vault" className="cv-site-header__brand" aria-label="Civicverse home">
              <img src={CIVICVERSE_LOGO} alt="" className="cv-site-header__logo" />
              <span className="cv-site-header__brand-copy">
                <span className="cv-site-header__brand-name">CIVICVERSE</span>
                <span className="cv-site-header__tagline">Sovereign civic network</span>
              </span>
            </NavLink>
            <div className="cv-site-header__status">
              <span className="cv-site-header__status-dot" aria-hidden="true" />
              <span className="cv-site-header__status-label">LOCAL-FIRST · COMMUNITY-OWNED</span>
            </div>
          </div>
          <nav className="cv-site-nav" aria-label="Civicverse sections">
            {primaryLinks.map(link => (
              <NavLink
                key={link.path}
                to={link.path}
                end={link.path === '/vault'}
                className={({ isActive }) => `cv-site-nav__link${isActive ? ' is-active' : ''}`}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </header>
      )}
      <div className="w-full">
        {children}
      </div>
    </div>
  );
}
