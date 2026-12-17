// src/pages/AboutPage.js
import React from 'react';
import { Link } from 'react-router-dom';
import Footer from '../components/Footer';

export default function AboutPage() {
    return (
        <div className="page-wrapper">
            <div className="page-container about-container">
                {/* PAGE HEADER */}
                <header className="about-header">
                    <h1>About NPCentric</h1>
                    <p className="about-lead">
                        Developed in The Luesch Lab at the University of Florida College of Pharmacy,
                        NPCentricDB is a publicly available, intuitive and user-friendly visualization
                        of natural product and natural product-like chemical space designed to preserve 
                        local structural fidelity and global spatial context.
                    </p>
                </header>

                {/* 1. CITATION (NEAR TOP) */}
                <section className="about-card citation-card">
                    <div className="card-header-row">
                        <h2>Citation</h2>
                        <span className="status-pill">Manuscript in Preparation</span>
                    </div>
                    <p className="card-intro">
                        If you use NPCentricDB, its data, similarity reports,
                        or related tools in your research, please cite:
                    </p>
                    <blockquote className="citation-block">
                        White, V. J.; Luesch, H. <em>NPCentric: A Structure-Driven 3D Visualization of 
                        Natural Product-Like Chemical Space.</em> <strong>Journal of Natural Products</strong> (manuscript
                        in preparation, 2026). Available at:{' '}
                        <a
                            href="https://www.npcentric-db.com"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            https://www.npcentric-db.com
                        </a>
                    </blockquote>
                </section>

                {/* 2. HOW TO USE & NAVIGATION CONTROLS */}
                <section className="about-card">
                    <h2>How to Navigate the NPCentric Visualization</h2>
                    <p className="card-intro">
                        NPCentric switches automatically between free-flight navigation in global
                        settings and orbital inspection for cluster and compound focused views.
                        As such, navigation is set to be similar to basic PC games. If you are 
                        unfamiliar with these controls, please review the information below.
                    </p>

                    <div className="controls-grid">
                        <div className="controls-box">
                            <h3>Global Space Navigation (Fly Mode)</h3>
                            <ul className="controls-list">
                                <li>
                                    <span className="keys">
                                        <kbd>W</kbd> <kbd>S</kbd>
                                    </span>
                                    <span>Move position forward / backward</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>A</kbd> <kbd>D</kbd>
                                    </span>
                                    <span>Move position left / right</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>R</kbd> <kbd>F</kbd>
                                    </span>
                                    <span>Move camera vertically up / down</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Q</kbd> <kbd>E</kbd>
                                    </span>
                                    <span>Roll camera counterclockwise / clockwise</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Left-Click</kbd>
                                    </span>
                                    <span>Drag to aim camera</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Click Mesh / Point</kbd>
                                    </span>
                                    <span>Enter cluster / compound view</span>
                                </li>
                            </ul>
                        </div>

                        <div className="controls-box">
                            <h3>Cluster &amp; Compound View (Orbit Mode)</h3>
                            <ul className="controls-list">
                                <li>
                                    <span className="keys">
                                        <kbd>Left-Click</kbd>
                                    </span>
                                    <span>Orbit around the active cluster or selected compound</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Scroll</kbd>
                                    </span>
                                    <span>Zoom in / out within the cluster or compound view</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Right-Click</kbd>
                                    </span>
                                    <span>Pan camera laterally</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Click Compound</kbd>
                                    </span>
                                    <span>Open compound metadata panel</span>
                                </li>
                                <li>
                                    <span className="keys">
                                        <kbd>Hover / Click KNN</kbd>
                                    </span>
                                    <span>(Compound view only) Highlight or jump directly to nearest structural neighbors</span>
                                </li>
                            </ul>
                        </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '24px' }}>
                        <Link to="/explore" className="btn-secondary-link">
                            Launch NPCentric Visualization
                        </Link>
                    </div>
                </section>

                {/* 4. OPEN-SOURCE REPOSITORIES & ECOSYSTEM */}
                <section className="about-card">
                    <h2>GitHub Repositories &amp; Companion Tools</h2>
                    <p className="card-intro">
                        All data curation pipelines, 3D visualization source code, and companion
                        tools are publicly available on github under the MIT License:
                    </p>

                    <div className="repo-grid">
                        <a
                            href="https://github.com/vincentjwhite/NP-Centric-Visualization"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="repo-card"
                        >
                            <div className="repo-name">NP-Centric-Visualization</div>
                            <p>
                                Python and React/Three.js files used for the structure, function, and deployment of the 
                                NP Centric visualization. this repository is meant to document the inner workings of the 
                                NP Centric visualization engine as opposed to serving as an adoptable visual method. Like 
                                the NP Centric data prep repository, it may be modified to fit data as needed.
                            </p>
                            <span className="repo-url">github.com/vincentjwhite/NP-Centric-Visualization</span>
                        </a>

                        <a
                            href="https://github.com/vincentjwhite/NP-Centric-Data-Prep"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="repo-card"
                        >
                            <div className="repo-name">NP-Centric-Data-Prep</div>
                            <p>
                                Standalone .ipynb notebooks and .sql files to compute coordinates, density, and cluster 
                                surfaces from CURgATOR output files for the final NP Centric visualization. This repository 
                                is intended to document the data prep workflow rather than serve as an adoptable pipeline, 
                                although it may be modified to fit another dataset if needed.
                            </p>
                            <span className="repo-url">github.com/vincentjwhite/NP-Centric-Data-Prep </span>
                        </a>

                    </div>

                    <div className="companion-bar">
                        <span>
                            Looking to curate your own chemical library? Try our data curation platform:{' '}
                            <a
                                href="https://www.curgator.com"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                www.curgator.com 
                            </a>
                        </span>
                    </div>
                </section>
            </div>

            <Footer />
        </div>
    );
}