// src/pages/HomePage.js
import React from 'react';
import { Link } from 'react-router-dom';
import Footer from '../components/Footer';

export default function HomePage() {
    return (
        <div className="page-wrapper">
            {/* HERO SECTION */}
            <section className="hero-section">
                <div className="page-container hero-inner">
                    <h1 className="hero-title">
                        Exploration of Natural Products Made Easy
                    </h1>
                    <p className="hero-subtitle">
                        The NPCentric visualization maps 826,545 curated natural product and
                        natural product-like compounds into an interactive, multi-resolution 3D 
                        landscape. Combining context rich annotation, user defined global queries, and 
                        automated similarity report generation, the world of natural products is now
                        available at your fingertips.
                    </p>

                    <div className="hero-cta-wrap">
                        <Link to="/explore" className="btn-primary-cta">
                            Launch NPCentric Visualization
                        </Link>
                    </div>
                </div>
            </section>

            {/* CORE CAPABILITIES */}
            <section className="features-section">
                <div className="page-container">
                    <div className="section-heading-block">
                        <h2>Built for Natural Product Drug Discovery & Development</h2>
                        <p>
                            From global chemical space to local analysis of stereoisomers,
                            NPCentric offers comprehensive exploration and analysis of 
                            natural product chemical space. 
                        </p>
                    </div>

                    <div className="features-grid">
                        <article className="feature-card">
                            <div className="feature-tag">Similarity & Comparison</div>
                            <h3>User-Defined Structure &amp; Fragment Searches</h3>
                            <p>
                                Query any user-defined compound or frgment via SMILES or InChI.
                                Novel molecules are standardized on the fly, scored against the full
                                NPCentric database, and projected directly into an annotated
                                Similarity Space. Simultaneously, information rich similarity reports
                                can be generated for easy summary of user-defined input and their
                                resulting network of similar compounds.
                            </p>
                        </article>

                        <article className="feature-card">
                            <div className="feature-tag">Provenance & Annotation</div>
                            <h3>Cross-Database Traceability & Communication</h3>
                            <p>
                                Chemical compounds are not isolated to one database, neither should 
                                you be! Every input entry retains connectivty to corresponding external
                                data entries, including datbase links and DOIs. NPCentric puts all publicly
                                available data for a given compound only clicks away.
                            </p>
                        </article>

                        <article className="feature-card">
                            <div className="feature-tag">Accessible Output</div>
                            <h3>Exports at Every Analytical Level of Resolution</h3>
                            <p>
                                Export structured CSV datasets for the entire NPCentric database, 
                                active multi-parameter searchs, individual structural clusters, or custom
                                similarity hits at the press of a button. Exports from NPCentric contain
                                all available data including physicochemical properties, chemical 
                                classification, global location, KNN Data, and placement fidelity metrics.
                                Essentially, if we have access to it, you should too!
                            </p>
                        </article>
                    </div>
                </div>
            </section>

            <Footer />
        </div>
    );
}