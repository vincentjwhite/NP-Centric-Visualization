// src/App.js
import React from 'react';
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation } from 'react-router-dom';
import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import ExplorePage from './pages/ExplorePage';
import './pages/Pages.css';

function AppLayout() {
    const location = useLocation();
    const isExplore = location.pathname.startsWith('/explore');

    const navClass = ({ isActive }) => (isActive ? 'nav-link active' : 'nav-link');

    return (
        <div className={`app-shell ${isExplore ? 'theme-dark' : 'theme-light'}`}>
            <header className={`top-navbar ${isExplore ? 'navbar-dark' : 'navbar-light'}`}>
                {!isExplore && (
                    <Link to="/" className="nav-brand" aria-label="NPCentric Home">
                        <img
                            src="/logo.png"
                            alt="NPCentric"
                            className="nav-logo"
                        />
                    </Link>
                )}
            
                <nav className="nav-links">
                    <NavLink to="/" end className={navClass}>
                        Home
                    </NavLink>
                    <NavLink to="/about" className={navClass}>
                        About
                    </NavLink>
                    <NavLink to="/explore" className={navClass}>
                        Explore
                    </NavLink>
                </nav>
            </header>

            <main className={isExplore ? 'main-explore' : 'main-content'}>
                <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/explore" element={<ExplorePage />} />
                </Routes>
            </main>
        </div>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <AppLayout />
        </BrowserRouter>
    );
}