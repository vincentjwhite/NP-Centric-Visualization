// src/components/Footer.js
import React from 'react';

export default function Footer() {
    return (
        <footer className="site-footer">
            <div className="site-footer-inner">
                <p className="footer-affiliation">
                    The Luesch Lab · University of Florida · College of Pharmacy · Department of Medicinal Chemistry
                </p>
                <p className="footer-legal">
                    Copyright (c) 2026 Vincent J. White and Hendrik Luesch · Released under the{' '}
                    <a
                        href="https://github.com/vincentjwhite/NP-Centric-Visualization/blob/main/LICENSE"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        MIT License
                    </a>
                </p>
            </div>
        </footer>
    );
}