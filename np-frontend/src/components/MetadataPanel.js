// src/components/MetadataPanel.js
import React, { useState, useEffect } from 'react';
import './MetadataPanel.css';
import { downloadSimilarityReport } from '../api/api';

export default function MetadataPanel({
    compound,
    onClose,
    onNeighborHover,
    onNeighborOut,
    onSelectNeighbor
}) {
    // 1. HOOKS
    const [imageUrls, setImageUrls] = useState([]);
    const [currentImgIndex, setCurrentImgIndex] = useState(0);
    const [isGenerating, setIsGenerating] = useState(false);
    const [neighborCount, setNeighborCount] = useState(50);

    const clampK = (val) => {
        const parsed = parseInt(val, 10);
        if (Number.isNaN(parsed)) return 50;
        return Math.min(100, Math.max(10, parsed));
    };

    const handleGenerateReport = async () => {
        const k = clampK(neighborCount);
        setNeighborCount(k);
        setIsGenerating(true);
        try {
            await downloadSimilarityReport(compound['NP Centric ID'], k);
        } catch (error) {
            console.error("Failed to generate report:", error);
            alert("Error generating the similarity report. Please try again.");
        } finally {
            setIsGenerating(false);
        }
    };
 

    useEffect(() => {
        if (!compound) {
            setImageUrls([]);
            return;
        }

        const smiles = compound['Standard Isomeric SMILES'];
        const coconutId = compound['COCONUT ID'];
        const cid = compound['PubChem ID'];
        const inchiKey = compound['Fixed-H InChI Key'];
        
        const urlsToTry = [];
        
        // 1. CDK Depict
        if (smiles) {
            urlsToTry.push(`https://www.simolecule.com/cdkdepict/depict/bow/svg?smi=${encodeURIComponent(smiles)}&margin=1`);
        }
        
        // 2. COCONUT ID
        if (coconutId) {
            const firstCoconutId = String(coconutId).split('|')[0].trim();
            urlsToTry.push(`https://coconut.naturalproducts.net/api/renderer/${firstCoconutId}`);
        }

        // 3. PubChem CID
        if (cid) {
            const firstCid = String(cid).split('|')[0].replace(/CID\s*/i, '').trim();
            urlsToTry.push(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${firstCid}/PNG`);
        }
        
        // 4. PubChem InChIKey
        if (inchiKey) {
            urlsToTry.push(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchikey/${inchiKey}/PNG`);
        }
        
        setImageUrls(urlsToTry);
        setCurrentImgIndex(0);
    }, [compound]);

    const handleImageError = () => {
        if (currentImgIndex < imageUrls.length - 1) {
            setCurrentImgIndex((prev) => prev + 1);
        }
    };

    const currentImgSrc = imageUrls.length > 0 && currentImgIndex < imageUrls.length
        ? imageUrls[currentImgIndex]
        : null;

    // Standard static detail row
    const DetailRow = ({ label, value, forceBreak = false }) => {
        const displayValue = (value !== null && value !== undefined && value !== '') ? value : '—';
        return (
            <div className="detail-row">
                <span className="detail-label">{label}</span>
                <span 
                    className="detail-value"
                    style={{
                        wordBreak: forceBreak ? 'break-all' : 'normal',
                        overflowWrap: 'break-word'
                    }}
                >
                    {displayValue}
                </span>
            </div>
        );
    };

    // linkable detail row for database IDs
    const IdLinkRow = ({ label, value, getUrl, forceBreak = false }) => {
        if (!value) return <DetailRow label={label} value={value} />;
        
        const ids = String(value).split(/[|,]/).map(id => id.trim()).filter(id => id);
        
        return (
            <div className="detail-row">
                <span className="detail-label">{label}</span>
                <span 
                    className="detail-value"
                    style={{ 
                        wordBreak: forceBreak ? 'break-all' : 'normal',
                        overflowWrap: 'break-word'
                    }}
                >
                    {ids.map((id, index) => {
                        const url = getUrl(id);
                        return (
                            <React.Fragment key={index}>
                                <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ color: '#66b3ff', textDecoration: 'none' }}
                                    onMouseEnter={(e) => e.target.style.textDecoration = 'underline'}
                                    onMouseLeave={(e) => e.target.style.textDecoration = 'none'}
                                >
                                    {id}
                                </a>
                                {index < ids.length - 1 && <span style={{ color: '#888', margin: '0 4px' }}>|</span>}
                            </React.Fragment>
                        );
                    })}
                </span>
            </div>
        );
    };

    // Fallback for KNN neighbors
    let neighborsList = [];
    try {
        const rawNeighbors = compound['KNN_neighbors'] || compound['knn_neighbors'];
        const rawDistances = compound['KNN_distances'] || compound['knn_distances'];
        let parsedNeighbors = [];
        let parsedDistances = [];
        if (rawNeighbors && typeof rawNeighbors === 'string') {
            parsedNeighbors = rawNeighbors.split(';').map(s => s.trim()).filter(s => s !== '');
        }
        if (rawDistances && typeof rawDistances === 'string') {
            parsedDistances = rawDistances.split(';').map(Number);
        }
        neighborsList = parsedNeighbors.map((id, index) => ({
            id: id,
            displayId: id.substring(0, 20) + '...',
            distance: parsedDistances[index]
        }));
    } catch (e) {
        console.error("Failed to parse KNN arrays from database:", e);
    }

    return (
        <div className="metadata-panel">
            <div className="panel-header">
                <h3>{compound['NP Centric ID'] || 'Unknown NP ID'}</h3>
                <button onClick={onClose} className="close-button">×</button>
            </div>
            <div className="panel-content">
        
                {/* 1. 2D STRUCTURE RENDER */}
                <div className="section-container structure-section">
                    {currentImgSrc ? (
                        <img
                            src={currentImgSrc}
                            alt="2D Chemical Structure"
                            className="structure-image"
                            onError={handleImageError}
                        />
                    ) : (
                        <div className="no-structure">No structure available</div>
                    )}
                </div>
                
                <div className="divider" />
                
                {/* 2. KNN CHART & METRICS */}
                <div className="section-container knn-section">
                    <h4 className="section-title">KNN Neighbors</h4>
                    {neighborsList.length > 0 ? (
                        <ul className="knn-list">
                            {neighborsList.map((neighbor, idx) => (
                                <li
                                    key={idx}
                                    className="knn-list-item"
                                    style={{ cursor: "pointer" }}
                                    onClick={() => onSelectNeighbor && onSelectNeighbor(neighbor.id)}
                                    onMouseEnter={() => onNeighborHover && onNeighborHover(neighbor.id)}
                                    onMouseLeave={() => onNeighborOut && onNeighborOut()}
                                    title={neighbor.id}
                                >
                                    <span>{neighbor.id}</span>
                                    <span>Dist: {neighbor.distance?.toFixed(3)}</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="detail-value">—</div>
                    )}
                    <div className="report-k-row">
                        <label htmlFor="known-report-k">Report Neighbors (10–100)</label>
                        <input
                            id="known-report-k"
                            type="number"
                            min="10"
                            max="100"
                            value={neighborCount}
                            disabled={isGenerating}
                            onChange={(e) => setNeighborCount(e.target.value)}
                            onBlur={() => setNeighborCount(clampK(neighborCount))}
                            className="report-k-input"
                        />
                    </div>
                    <button
                        className="generate-report-btn"
                        style={{ marginTop: "8px" }}
                        onClick={handleGenerateReport}
                        disabled={isGenerating}
                    >
                        {isGenerating
                            ? (clampK(neighborCount) > 50 ? "Scanning Global Matrix..." : "Generating Similarity Report...")
                            : `Global Top-${clampK(neighborCount)} Similarity Report`}
                    </button>
                        
                    <h5 className="subsection-title" style={{marginTop: "20px"}}>Cluster Metrics</h5>
                    <DetailRow label="Worst Edge Error" value={compound['worst_edge_error']} />
                    <DetailRow label="Cluster Stress" value={compound['cluster_stress']} />
                    <DetailRow label="Cluster RMSD" value={compound['cluster_rmsd']} />
                    <DetailRow label="Edges Within 5%" value={compound['cluster_edges_within_5pct']} />
                    <DetailRow label="Edges Within 10%" value={compound['cluster_edges_within_10pct']} />
                    <DetailRow label="Edges Within 20%" value={compound['cluster_edges_within_20pct']} />
                    <DetailRow label="Edges Over 20%" value={compound['cluster_edges_over_20pct']} />
                </div>
                
                <div className="divider" />
                
                {/* 3. PHYSIOCHEMICAL DATA */}
                <div className="section-container">
                    <h4 className="section-title">Physicochemical Data</h4>
                    <DetailRow label="Molecular Formula" value={compound['Molecular Formula']} />
                    <DetailRow label="Molecular Weight" value={compound['Molecular Weight'] ? parseFloat(compound['Molecular Weight']).toFixed(2) : null} />
                    <DetailRow label="Total Atom Count" value={compound['Total Atom Count']} />
                    <DetailRow label="Heavy Atom Count" value={compound['Heavy Atom Count']} />
                    <DetailRow label="Rotatable Bond Count" value={compound['Rotatable Bond Count']} />
                    <DetailRow label="Chiral Center Count" value={compound['Chiral Center Count']} />
                    <DetailRow label="Aromatic Ring Count" value={compound['Aromatic Ring Count']} />
                    <DetailRow label="H-Bond Acceptors" value={compound['Hydrogen Bond Acceptors']} />
                    <DetailRow label="H-Bond Donors" value={compound['Hydrogen Bond Donors']} />
                    <DetailRow label="Fraction Sp3 C" value={compound['Fraction sp3 C']} />
                    <DetailRow label="AlogP" value={compound['AlogP']} />
                    <DetailRow label="QED Likeness" value={compound['QED Likeness']} />
                    <DetailRow label="Ro5 Violations" value={compound['Ro5 Violations']} />
                    <DetailRow label="TPSA" value={compound['Topological Polar Surface Area']} />
                    <DetailRow label="Formal Charge" value={compound['Formal Charge']} />
                    <DetailRow label="Stereochemistry Flag" value={compound['Stereochemistry Flag']} />
                    <DetailRow label="Murcko Scaffold" value={compound['Murcko Scaffold']} />
                </div>
                
                <div className="divider" />
                
                {/* 4. CHEMICAL CLASS */}
                <div className="section-container">
                    <h4 className="section-title">Chemical Classification</h4>
                    <DetailRow label="Chemical Class" value={compound['Chemical Class']} />
                    <DetailRow label="Chemical Subclass" value={compound['Chemical Subclass']} />
                    <DetailRow label="Chemical Superclass" value={compound['Chemical Super Class']} />
                    <DetailRow label="Direct Parent" value={compound['Direct Parent Classification']} />
                    <DetailRow label="NP Pathway" value={compound['NP Pathway']} />
                    <DetailRow label="NP Superclass" value={compound['NP Super Class']} />
                    <DetailRow label="NP Class" value={compound['NP Class']} />
                    <DetailRow label="Organism(s)" value={compound['Organism(s)']} />
                </div>
                
                <div className="divider" />
                
                {/* 5. IDENTIFIERS */}
                <div className="section-container">
                    <h4 className="section-title">Identifiers</h4>
                    <DetailRow label="Standard Isomeric SMILES" value={compound['Standard Isomeric SMILES']} forceBreak={true} />
                    <DetailRow label="Standard InChI" value={compound['Standard InChI']} forceBreak={true} />
                    <DetailRow label="Standard InChI Key" value={compound['Standard InChI Key']} forceBreak={true} />
                    <DetailRow label="Fixed-H InChI" value={compound['Fixed-H InChI']} forceBreak={true} />
                    <DetailRow label="Fixed-H InChI Key" value={compound['Fixed-H InChI Key']} forceBreak={true} />
                    
                    <DetailRow label="Name" value={compound['Name']} />

                    <IdLinkRow
                        label="COCONUT ID"
                        value={compound['COCONUT ID']}
                        getUrl={(id) => `https://coconut.naturalproducts.net/compounds/${id}`}
                    />
                    <IdLinkRow
                        label="ChEMBL ID"
                        value={compound['ChEMBL ID']}
                        getUrl={(id) => `https://www.ebi.ac.uk/chembl/explore/compound/${id}`}
                    />
                    <IdLinkRow
                        label="PubChem ID"
                        value={compound['PubChem ID']}
                        getUrl={(id) => {
                            const cleanCid = id.replace(/CID\s*/i, '');
                            return `https://pubchem.ncbi.nlm.nih.gov/compound/${cleanCid}`;
                        }}
                    />
                    <IdLinkRow
                        label="DOI(s)"
                        value={compound['DOI(s)']}
                        getUrl={(id) => {
                            const cleanDoi = id.replace(/^(https?:\/\/doi\.org\/|doi:)/i, '');
                            return `https://doi.org/${cleanDoi}`;
                        }}
                        forceBreak={true}
                    />
                </div>
            </div>
        </div>
    );
}